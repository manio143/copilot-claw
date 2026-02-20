import { Result } from '../../core/types/Result';
import { Option } from '../../core/types/Option';
import { DomainError } from '../../core/errors/DomainError';
import { IMCPToolRegistry } from '../domain/IMCPToolRegistry';
import { MCPTool } from '../domain/MCPTool';
import { ILogger } from '../../core/interfaces/ILogger';

export class MCPToolRegistry implements IMCPToolRegistry {
  private tools: Map<string, MCPTool> = new Map();
  
  constructor(private readonly logger: ILogger) {}
  
  register(tools: MCPTool[]): Result<void, DomainError> {
    for (const tool of tools) {
      this.tools.set(tool.namespacedName, tool);
      this.logger.debug(`Registered MCP tool: ${tool.namespacedName}`, {
        serverId: tool.serverId,
        toolName: tool.name
      });
    }
    
    this.logger.info(`Registered ${tools.length} MCP tools`, {
      totalTools: this.tools.size
    });
    
    return Result.ok(undefined);
  }
  
  unregister(serverId: string): Result<void, DomainError> {
    const toRemove: string[] = [];
    
    for (const [namespacedName, tool] of this.tools.entries()) {
      if (tool.serverId === serverId) {
        toRemove.push(namespacedName);
      }
    }
    
    for (const namespacedName of toRemove) {
      this.tools.delete(namespacedName);
      this.logger.debug(`Unregistered MCP tool: ${namespacedName}`);
    }
    
    this.logger.info(`Unregistered ${toRemove.length} tools from server ${serverId}`, {
      serverId,
      removedCount: toRemove.length
    });
    
    return Result.ok(undefined);
  }
  
  get(namespacedName: string): Option<MCPTool> {
    const tool = this.tools.get(namespacedName);
    return tool ? Option.some(tool) : Option.none();
  }
  
  getAll(): MCPTool[] {
    return Array.from(this.tools.values());
  }
  
  getByServer(serverId: string): MCPTool[] {
    return Array.from(this.tools.values()).filter(
      tool => tool.serverId === serverId
    );
  }
  
  clear(): void {
    const count = this.tools.size;
    this.tools.clear();
    this.logger.info(`Cleared ${count} MCP tools from registry`);
  }
}
