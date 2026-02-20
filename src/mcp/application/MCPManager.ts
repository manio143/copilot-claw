import { Result } from '../../core/types/Result';
import { Option } from '../../core/types/Option';
import { DomainError } from '../../core/errors/DomainError';
import { MCPConnectionError, MCPServerNotFoundError, MCPDiscoveryError } from '../domain/errors/MCPError';
import { IMCPManager } from '../domain/IMCPManager';
import { IMCPServerConnection } from '../domain/IMCPServerConnection';
import { IMCPToolRegistry } from '../domain/IMCPToolRegistry';
import { MCPServer } from '../domain/MCPServer';
import { MCPTool } from '../domain/MCPTool';
import { MCPServerConnection } from './MCPServerConnection';
import { ConfigLoader } from '../../core/config/ConfigLoader';
import { IProcessManager } from '../../core/interfaces/IProcessManager';
import { ILogger } from '../../core/interfaces/ILogger';
import { ITracer } from '../../core/interfaces/ITracer';
import { IEventBus } from '../../core/interfaces/IEventBus';

export class MCPManager implements IMCPManager {
  private connections: Map<string, IMCPServerConnection> = new Map();
  private servers: MCPServer[] = [];
  
  constructor(
    private readonly configLoader: ConfigLoader,
    private readonly processManager: IProcessManager,
    private readonly toolRegistry: IMCPToolRegistry,
    private readonly logger: ILogger,
    private readonly tracer: ITracer,
    private readonly eventBus: IEventBus
  ) {}
  
  async initialize(): Promise<Result<void, DomainError>> {
    return await this.tracer.span('MCPManager.initialize', async (span) => {
      try {
        // Load config
        const configResult = await this.configLoader.load();
        if (configResult.isFailure()) {
          return Result.fail(configResult.getError());
        }
        
        const config = configResult.getValue();
        
        // Check if MCP config exists
        if (!config.mcp || !config.mcp.servers) {
          this.logger.info('No MCP servers configured');
          return Result.ok(undefined);
        }
        
        // Create server entities
        for (const [id, serverConfig] of Object.entries(config.mcp.servers)) {
          // Determine transport type from config
          const transport = serverConfig.url ? 'http' : 'stdio';
          
          const server = MCPServer.create({
            id,
            name: id, // Use server ID as name
            transport,
            config: serverConfig
          });
          
          this.servers.push(server);
          
          // Create connection
          const connection = new MCPServerConnection(
            server,
            this.processManager,
            this.logger,
            this.tracer
          );
          
          this.connections.set(id, connection);
        }
        
        this.logger.info(`Initialized ${this.servers.length} MCP server configurations`, {
          serverCount: this.servers.length,
          serverIds: this.servers.map(s => s.id)
        });
        
        span.setAttribute('mcp.servers.count', this.servers.length);
        span.setStatus('ok');
        
        return Result.ok(undefined);
        
      } catch (error: any) {
        span.setStatus('error', error.message);
        
        return Result.fail(
          new MCPConnectionError(
            `Failed to initialize MCP manager: ${error.message}`
          )
        );
      }
    });
  }
  
  async connectAll(): Promise<Result<void, DomainError>> {
    return await this.tracer.span('MCPManager.connectAll', async (span) => {
      try {
        span.setAttribute('mcp.servers.count', this.connections.size);
        
        // Connect all servers (parallel)
        const results = await Promise.allSettled(
          Array.from(this.connections.values()).map(conn => conn.connect())
        );
        
        // Count successes and failures
        let connected = 0;
        let failed = 0;
        
        for (const result of results) {
          if (result.status === 'fulfilled' && result.value.isSuccess()) {
            connected++;
          } else {
            failed++;
          }
        }
        
        this.logger.info(`MCP server connection results: ${connected} connected, ${failed} failed`, {
          connected,
          failed,
          total: this.connections.size
        });
        
        span.setAttribute('mcp.servers.connected', connected);
        span.setAttribute('mcp.servers.failed', failed);
        
        // Discover tools from connected servers
        await this.discoverTools();
        
        span.setStatus('ok');
        return Result.ok(undefined);
        
      } catch (error: any) {
        span.setStatus('error', error.message);
        
        return Result.fail(
          new MCPConnectionError(
            `Failed to connect all servers: ${error.message}`
          )
        );
      }
    });
  }
  
  async disconnect(serverId: string): Promise<Result<void, DomainError>> {
    return await this.tracer.span('MCPManager.disconnect', async (span) => {
      span.setAttribute('mcp.server.id', serverId);
      
      const connection = this.connections.get(serverId);
      if (!connection) {
        return Result.fail(
          new MCPServerNotFoundError(serverId)
        );
      }
      
      const result = await connection.disconnect();
      
      // Unregister tools from this server
      this.toolRegistry.unregister(serverId);
      
      span.setStatus('ok');
      return result;
    });
  }
  
  async disconnectAll(): Promise<Result<void, DomainError>> {
    return await this.tracer.span('MCPManager.disconnectAll', async (span) => {
      try {
        await Promise.all(
          Array.from(this.connections.values()).map(conn => conn.disconnect())
        );
        
        // Clear tool registry
        this.toolRegistry.clear();
        
        this.logger.info('Disconnected all MCP servers');
        
        span.setStatus('ok');
        return Result.ok(undefined);
        
      } catch (error: any) {
        span.setStatus('error', error.message);
        
        return Result.fail(
          new MCPConnectionError(
            `Failed to disconnect all servers: ${error.message}`
          )
        );
      }
    });
  }
  
  getConnection(serverId: string): Option<IMCPServerConnection> {
    const connection = this.connections.get(serverId);
    return connection ? Option.some(connection) : Option.none();
  }
  
  getAllConnections(): IMCPServerConnection[] {
    return Array.from(this.connections.values());
  }
  
  async discoverTools(): Promise<Result<MCPTool[], DomainError>> {
    return await this.tracer.span('MCPManager.discoverTools', async (span) => {
      try {
        const allTools: MCPTool[] = [];
        
        // Add event for discovery start
        span.addEvent('mcp.discovery.started', {
          'server.count': this.connections.size
        });
        
        for (const connection of this.connections.values()) {
          if (!connection.isConnected()) {
            continue;
          }
          
          const toolsResult = await connection.listTools();
          if (toolsResult.isSuccess()) {
            const tools = toolsResult.getValue();
            allTools.push(...tools);
            
            // Add event for each server's tools discovered
            span.addEvent('mcp.server.tools.discovered', {
              'server.id': connection.serverId,
              'tools.count': tools.length
            });
            
            // Register in tool registry
            this.toolRegistry.register(tools);
          } else {
            this.logger.warn(`Failed to discover tools from ${connection.serverId}`, {
              serverId: connection.serverId,
              error: toolsResult.getError().message
            });
          }
        }
        
        this.logger.info(`Discovered ${allTools.length} tools from MCP servers`, {
          toolCount: allTools.length
        });
        
        // Publish event
        await this.eventBus.publish({
          eventName: 'mcp.tools.discovered',
          occurredAt: new Date(),
          payload: { count: allTools.length }
        });
        
        // Add event for discovery completion
        span.addEvent('mcp.discovery.completed', {
          'tools.total': allTools.length
        });
        
        span.setAttribute('mcp.tools.count', allTools.length);
        span.setStatus('ok');
        
        return Result.ok(allTools);
        
      } catch (error: any) {
        span.setStatus('error', error.message);
        
        return Result.fail(
          new MCPDiscoveryError(
            `Failed to discover tools: ${error.message}`
          )
        );
      }
    });
  }
}
