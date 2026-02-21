/**
 * AgentSessionManager - Orchestrates agent session lifecycle
 * 
 * Integrates all Phase 1 components:
 * - Plugin discovery and loading
 * - MCP server connections
 * - Tool registry (plugin + MCP tools)
 * - Tracing instrumentation
 * - Event coordination
 * 
 * @example
 * ```typescript
 * const manager = new AgentSessionManager(
 *   pluginOrchestrator,
 *   mcpManager,
 *   toolRegistry,
 *   logger,
 *   tracer,
 *   eventBus
 * );
 * 
 * await manager.initialize({ model: 'gpt-4' });
 * await manager.start();
 * const response = await manager.sendMessage('Hello');
 * await manager.stop();
 * ```
 */

import {
  IAgentSessionManager,
  AgentSessionConfig,
} from '../domain/interfaces/IAgentSessionManager.js';
import { ISystemPromptBuilder } from '../domain/interfaces/ISystemPromptBuilder.js';
import { IToolExecutor } from '../domain/interfaces/IToolExecutor.js';
import { IPluginOrchestrator } from '../../plugins/domain/IPluginOrchestrator.js';
import { IMCPManager } from '../../mcp/domain/IMCPManager.js';
import { IToolRegistry } from '../../tools/domain/interfaces/IToolRegistry.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { IEventBus, DomainEvent } from '../../core/interfaces/IEventBus.js';
import { Result } from '../../core/types/Result.js';
import { DomainError } from '../../core/errors/DomainError.js';
import { SessionError } from '../../core/errors/SessionError.js';
import { ToolExecutionError } from '../../core/errors/ToolExecutionError.js';

/**
 * Agent session manager implementation
 * 
 * Orchestrates initialization, startup, and shutdown of agent session
 * with all Phase 1 components.
 */
export class AgentSessionManager implements IAgentSessionManager {
  private running = false;
  private initialized = false;
  private config?: AgentSessionConfig;
  private eventSubscriptions: Array<() => void> = []; // Track subscriptions for cleanup

  constructor(
    private readonly pluginOrchestrator: IPluginOrchestrator,
    private readonly mcpManager: IMCPManager,
    private readonly toolRegistry: IToolRegistry,
    private readonly systemPromptBuilder: ISystemPromptBuilder,
    private readonly toolExecutor: IToolExecutor,
    private readonly logger: ILogger,
    private readonly tracer: ITracer,
    private readonly eventBus: IEventBus
  ) {
    this.logger.debug('AgentSessionManager constructed');
    // Subscribe to plugin reload events
    this.setupEventHandlers();
  }

  /**
   * Setup event handlers for plugin lifecycle
   */
  private setupEventHandlers(): void {
    // Handle plugin reload
    const reloadHandler = (event: DomainEvent<any>) => {
      this.handlePluginReloaded(event.payload as { pluginId: string; pluginName: string });
    };
    this.eventBus.subscribe('plugin.reloaded', reloadHandler);
    this.eventSubscriptions.push(() => this.eventBus.unsubscribe('plugin.reloaded', reloadHandler));

    // Handle plugin loaded (for initial discovery)
    const loadedHandler = (event: DomainEvent<any>) => {
      this.handlePluginLoaded(event.payload as { pluginId: string; pluginName: string });
    };
    this.eventBus.subscribe('plugin.loaded', loadedHandler);
    this.eventSubscriptions.push(() => this.eventBus.unsubscribe('plugin.loaded', loadedHandler));

    // Handle plugin unloaded
    const unloadedHandler = (event: DomainEvent<any>) => {
      this.handlePluginUnloaded(event.payload as { pluginId: string; pluginName: string });
    };
    this.eventBus.subscribe('plugin.unloaded', unloadedHandler);
    this.eventSubscriptions.push(() => this.eventBus.unsubscribe('plugin.unloaded', unloadedHandler));
  }

  /**
   * Handle plugin reloaded event
   */
  private handlePluginReloaded(payload: { pluginId: string; pluginName: string }): void {
    // Use void return type for event handlers - don't await tracer.span
    void this.tracer.span('AgentSessionManager.handlePluginReloaded', async (span) => {
      try {
        span.setAttribute('plugin.id', payload.pluginId);
        span.setAttribute('plugin.name', payload.pluginName);

        this.logger.info('Plugin reloaded, updating system prompt', {
          pluginId: payload.pluginId,
          pluginName: payload.pluginName,
        });

        // Rebuild system prompt with updated plugin
        span.addEvent('system_prompt.rebuilding');
        const newSystemPrompt = await this.systemPromptBuilder.buildSystemPrompt();

        if (this.config) {
          this.config.systemPrompt = newSystemPrompt;
          span.setAttribute('system_prompt.length', newSystemPrompt.length);

          this.logger.info('System prompt updated', { length: newSystemPrompt.length });
        }

        // Tools are automatically re-registered by PluginOrchestrator + ToolRegistry

        span.addEvent('plugin.reload_handled', {
          'plugin.id': payload.pluginId,
        });

        span.setStatus('ok');
      } catch (error: any) {
        this.logger.error('Failed to handle plugin reload', error);
        span.setStatus('error', error.message);
      }
    });
  }

  /**
   * Handle plugin loaded event
   */
  private handlePluginLoaded(payload: { pluginId: string; pluginName: string }): void {
    this.logger.debug('Plugin loaded', {
      pluginId: payload.pluginId,
      pluginName: payload.pluginName,
    });
  }

  /**
   * Handle plugin unloaded event
   */
  private handlePluginUnloaded(payload: { pluginId: string; pluginName: string }): void {
    this.logger.debug('Plugin unloaded', {
      pluginId: payload.pluginId,
      pluginName: payload.pluginName,
    });
  }

  /**
   * Initialize agent session with all Phase 1 components
   * 
   * Orchestrates:
   * 1. Plugin discovery and loading
   * 2. MCP server initialization
   * 3. Tool registration (plugins + MCP)
   * 4. System prompt aggregation
   */
  async initialize(config: AgentSessionConfig): Promise<Result<void, Error>> {
    return await this.tracer.span('AgentSessionManager.initialize', async (span) => {
      try {
        if (this.initialized) {
          const error = new Error('Agent session already initialized');
          this.logger.warn('Attempted to initialize already-initialized session');
          span.setStatus('error', error.message);
          return Result.fail(error);
        }

        this.config = config;

        span.setAttribute('agent.model', config.model);
        span.setAttribute('agent.tracing.enabled', config.enableTracing ?? false);

        this.logger.info('Initializing agent session', {
          model: config.model,
          tracing: config.enableTracing,
        });

        // Publish initializing event
        await this.eventBus.publish<{ model: string }>({
          eventName: 'agent.initializing',
          occurredAt: new Date(),
          payload: {
            model: config.model,
          },
        });

        // 1. Discover and load all plugins
        span.addEvent('plugins.discovering');
        this.logger.debug('Discovering and loading plugins...');

        const pluginsResult = await this.pluginOrchestrator.discoverAndLoadAll();
        if (pluginsResult.isFailure()) {
          this.logger.error('Plugin discovery failed', pluginsResult.getError());
          await this.eventBus.publish<{ reason: string; error: string }>({
            eventName: 'agent.init_failed',
            occurredAt: new Date(),
            payload: {
              reason: 'plugin_discovery_failed',
              error: pluginsResult.getError().message,
            },
          });
          span.setStatus('error', pluginsResult.getError().message);
          return Result.fail(pluginsResult.getError());
        }

        const plugins = pluginsResult.getValue();
        span.setAttribute('plugins.count', plugins.length);
        span.addEvent('plugins.loaded', { count: plugins.length });

        this.logger.info('Plugins discovered and loaded', {
          count: plugins.length,
          plugins: plugins.map((p) => p.id.toString()),
        });

        // 2. Initialize MCP servers
        span.addEvent('mcp.initializing');
        this.logger.debug('Initializing MCP servers...');

        const mcpResult = await this.mcpManager.initialize();
        if (mcpResult.isFailure()) {
          this.logger.warn('MCP initialization failed (non-fatal)', {
            error: mcpResult.getError().message,
          });
          // Non-fatal: continue without MCP
          span.addEvent('mcp.initialization_failed', {
            error: mcpResult.getError().message,
          });
        } else {
          const connections = this.mcpManager.getAllConnections();
          span.setAttribute('mcp.servers.count', connections.length);
          span.addEvent('mcp.initialized', { count: connections.length });

          this.logger.info('MCP servers initialized', {
            count: connections.length,
          });
        }

        // 3. Register tools from plugins
        span.addEvent('tools.registering_plugins');
        this.logger.debug('Registering tools from plugins...');

        let pluginToolCount = 0;
        for (const plugin of plugins) {
          // Check if plugin has tools
          const toolsField = (plugin as any).tools;
          if (toolsField && Array.isArray(toolsField)) {
            for (const tool of toolsField) {
              const registerResult = await this.toolRegistry.register({
                name: tool.name,
                description: tool.description || '',
                parameters: tool.parameters || [],
                pluginId: plugin.id,
                execute: tool.execute || (async () => ({})),
              } as any);

              if (registerResult.isSuccess()) {
                pluginToolCount++;
              } else {
                this.logger.warn('Failed to register plugin tool', {
                  pluginId: plugin.id.toString(),
                  toolName: tool.name,
                  error: registerResult.getError().message,
                });
              }
            }
          }
        }

        span.setAttribute('tools.plugin.count', pluginToolCount);
        this.logger.info('Plugin tools registered', { count: pluginToolCount });

        // 4. Register tools from MCP servers
        span.addEvent('tools.registering_mcp');
        this.logger.debug('Registering tools from MCP servers...');

        let mcpToolCount = 0;

        const toolsResult = await this.mcpManager.discoverTools();
        if (toolsResult.isSuccess()) {
          const mcpTools = toolsResult.getValue();
          for (const mcpTool of mcpTools) {
            // Register MCP tool with namespaced name
            const namespacedName = `mcp:${mcpTool.serverId}.${mcpTool.name}`;

            const registerResult = await this.toolRegistry.register({
              name: namespacedName,
              description: mcpTool.description,
              parameters: [], // MCP tool parameters handled separately
              pluginId: { toString: () => `mcp:${mcpTool.serverId}` } as any,
              execute: async (args: any) => {
                // Execute via MCP connection
                const conn = this.mcpManager.getConnection(mcpTool.serverId);
                if (conn.isNone()) {
                  throw new Error(`MCP server ${mcpTool.serverId} not connected`);
                }
                const execResult = await conn.unwrap().callTool(mcpTool.name, args);
                if (execResult.isFailure()) {
                  throw execResult.getError();
                }
                return execResult.getValue();
              },
            } as any);

            if (registerResult.isSuccess()) {
              mcpToolCount++;
            } else {
              this.logger.warn('Failed to register MCP tool', {
                serverId: mcpTool.serverId,
                toolName: mcpTool.name,
                error: registerResult.getError().message,
              });
            }
          }
        }

        span.setAttribute('tools.mcp.count', mcpToolCount);
        this.logger.info('MCP tools registered', { count: mcpToolCount });

        // 5. Enable hot-reload if configured
        const enableHotReload = config.enableHotReload ?? true; // Default: enabled

        if (enableHotReload) {
          span.addEvent('hot_reload.enabling');

          const hotReloadResult = await this.pluginOrchestrator.enableHotReload();

          if (hotReloadResult.isSuccess()) {
            this.logger.info('Hot-reload enabled');
            span.setAttribute('hot_reload.enabled', true);
          } else {
            this.logger.warn('Failed to enable hot-reload', {
              error: hotReloadResult.getError().message
            });
            span.setAttribute('hot_reload.enabled', false);
            // Non-fatal: continue without hot-reload
          }
        } else {
          span.setAttribute('hot_reload.enabled', false);
          this.logger.info('Hot-reload disabled by configuration');
        }

        // 6. Build system prompt
        span.addEvent('system_prompt.building');
        const systemPrompt = await this.systemPromptBuilder.buildSystemPrompt();

        // Update config with system prompt (use provided one if exists, otherwise use built one)
        if (!this.config!.systemPrompt) {
          this.config!.systemPrompt = systemPrompt;
        }

        span.setAttribute('system_prompt.length', systemPrompt.length);
        this.logger.info('System prompt built', { length: systemPrompt.length });
        this.logger.debug('System prompt content:', { systemPrompt });

        // 7. Mark as initialized
        this.initialized = true;

        const mcpConnections = this.mcpManager.getAllConnections();
        
        span.addEvent('initialization.complete', {
          'plugins.count': plugins.length,
          'mcp.servers.count': mcpConnections.length,
          'tools.total': pluginToolCount + mcpToolCount,
        });

        // Publish initialized event
        await this.eventBus.publish<{
          plugins: number;
          mcpServers: number;
          tools: number;
        }>({
          eventName: 'agent.initialized',
          occurredAt: new Date(),
          payload: {
            plugins: plugins.length,
            mcpServers: mcpConnections.length,
            tools: pluginToolCount + mcpToolCount,
          },
        });

        span.setStatus('ok');

        this.logger.info('Agent session initialized successfully', {
          plugins: plugins.length,
          mcpServers: mcpConnections.length,
          pluginTools: pluginToolCount,
          mcpTools: mcpToolCount,
          totalTools: pluginToolCount + mcpToolCount,
        });

        return Result.ok(undefined);
      } catch (error: any) {
        this.logger.error('Agent session initialization failed', error);

        await this.eventBus.publish<{ reason: string; error: string }>({
          eventName: 'agent.init_failed',
          occurredAt: new Date(),
          payload: {
            reason: 'unexpected_error',
            error: error.message,
          },
        });

        span.setStatus('error', error.message);
        return Result.fail(error);
      }
    });
  }

  /**
   * Start agent session (begin accepting requests)
   */
  async start(): Promise<Result<void, Error>> {
    return await this.tracer.span('AgentSessionManager.start', async (span) => {
      try {
        if (this.running) {
          span.addEvent('already_running');
          this.logger.warn('Agent session already running');
          return Result.ok(undefined);
        }

        if (!this.initialized) {
          const error = new Error('Agent session not initialized. Call initialize() first.');
          span.setStatus('error', error.message);
          this.logger.error('Attempted to start uninitialized session', error);
          return Result.fail(error);
        }

        this.logger.info('Starting agent session');

        this.running = true;

        // TODO: Start underlying Copilot SDK agent session
        // This depends on how Copilot SDK is integrated
        // For now, just mark as running

        // Publish started event
        await this.eventBus.publish<{ model: string }>({
          eventName: 'agent.started',
          occurredAt: new Date(),
          payload: {
            model: this.config!.model,
          },
        });

        span.addEvent('agent.started');
        span.setStatus('ok');

        this.logger.info('Agent session started successfully');

        return Result.ok(undefined);
      } catch (error: any) {
        this.running = false;
        this.logger.error('Failed to start agent session', error);
        span.setStatus('error', error.message);
        return Result.fail(error);
      }
    });
  }

  /**
   * Execute a tool
   * 
   * @param toolName - Tool name
   * @param args - Tool arguments
   * @returns Tool execution result
   */
  async executeTool(
    toolName: string,
    args: Record<string, unknown>
  ): Promise<Result<unknown, DomainError>> {
    return await this.tracer.span('AgentSessionManager.executeTool', async (span) => {
      try {
        span.setAttribute('tool.name', toolName);
        
        if (!this.running) {
          const error = new SessionError(
            'unknown',
            'Cannot execute tool: agent session not running'
          );
          span.setStatus('error', error.message);
          return Result.fail(error);
        }
        
        const result = await this.toolExecutor.execute(toolName, args);
        
        if (result.isSuccess()) {
          const executionResult = result.getValue();
          span.setAttribute('tool.success', executionResult.success);
          span.setAttribute('tool.duration_ms', executionResult.durationMs);
          
          return Result.ok(executionResult.output);
        } else {
          return Result.fail(result.getError());
        }
        
      } catch (error: any) {
        span.setStatus('error', error.message);
        
        return Result.fail(
          new ToolExecutionError(
            toolName,
            args,
            error.message,
            error
          )
        );
      }
    });
  }

  /**
   * Get available tools
   */
  async getAvailableTools(): Promise<string[]> {
    return await this.toolExecutor.getAvailableTools();
  }

  /**
   * Stop agent session gracefully
   */
  async stop(): Promise<Result<void, Error>> {
    return await this.tracer.span('AgentSessionManager.stop', async (span) => {
      try {
        if (!this.running) {
          span.addEvent('not_running');
          this.logger.debug('Agent session already stopped');
          return Result.ok(undefined);
        }

        this.logger.info('Stopping agent session gracefully');
        span.addEvent('shutdown.started');

        // Track shutdown errors (non-fatal)
        const errors: Error[] = [];

        // 1. Mark as stopping (prevent new operations)
        this.running = false;
        span.addEvent('shutdown.marked_stopped');

        // 2. Unsubscribe from events (prevent new event handling)
        span.addEvent('shutdown.unsubscribing_events');
        try {
          for (const unsubscribe of this.eventSubscriptions) {
            unsubscribe();
          }
          this.eventSubscriptions = [];
          this.logger.debug('Event subscriptions cleaned up');
        } catch (error: any) {
          this.logger.warn('Failed to unsubscribe from events', error);
          errors.push(error);
        }

        // 3. Disable hot-reload (stop file watching)
        span.addEvent('shutdown.disabling_hot_reload');
        if (this.pluginOrchestrator.isHotReloadEnabled()) {
          try {
            const result = await this.pluginOrchestrator.disableHotReload();
            if (result.isFailure()) {
              const error = result.getError();
              this.logger.warn('Failed to disable hot-reload', { error: error.message });
              errors.push(new Error(error.message));
            } else {
              this.logger.debug('Hot-reload disabled');
            }
          } catch (error: any) {
            this.logger.warn('Error disabling hot-reload', error);
            errors.push(error);
          }
        }

        // 4. Disconnect MCP servers (close connections)
        span.addEvent('shutdown.disconnecting_mcp');
        try {
          const result = await this.mcpManager.disconnectAll();
          if (result.isFailure()) {
            const error = result.getError();
            this.logger.warn('Failed to disconnect MCP servers', { error: error.message });
            errors.push(new Error(error.message));
          } else {
            this.logger.debug('MCP servers disconnected');
          }
        } catch (error: any) {
          this.logger.warn('Error disconnecting MCP servers', error);
          errors.push(error);
        }

        // 5. Clear agent state
        span.addEvent('shutdown.clearing_state');
        this.initialized = false;
        this.config = undefined;

        // 6. Emit stopped event
        span.addEvent('shutdown.emitting_event');
        try {
          await this.eventBus.publish<{ errors: number }>({
            eventName: 'agent.stopped',
            occurredAt: new Date(),
            payload: {
              errors: errors.length,
            },
          });
        } catch (error: any) {
          this.logger.warn('Failed to emit stopped event', error);
          // Non-fatal, continue
        }

        span.setAttribute('shutdown.errors', errors.length);
        span.addEvent('shutdown.complete', {
          'shutdown.errors': errors.length,
        });

        if (errors.length > 0) {
          this.logger.warn('Agent session stopped with errors', {
            errorCount: errors.length,
          });
          span.setStatus('ok'); // Non-fatal errors
        } else {
          this.logger.info('Agent session stopped successfully');
          span.setStatus('ok');
        }

        return Result.ok(undefined);

      } catch (error: any) {
        this.logger.error('Critical error during shutdown', error);
        span.setStatus('error', error.message);

        // Mark as stopped even on error (prevent hanging state)
        this.running = false;

        return Result.fail(error);
      }
    });
  }

  /**
   * Check if agent session is running
   */
  isRunning(): boolean {
    return this.running;
  }

  /**
   * Send a message to the agent
   */
  async sendMessage(message: string): Promise<Result<string, Error>> {
    return await this.tracer.span('AgentSessionManager.sendMessage', async (span) => {
      try {
        span.setAttribute('message.length', message.length);

        if (!this.running) {
          const error = new Error('Agent session not running');
          span.setStatus('error', error.message);
          this.logger.warn('Attempted to send message to non-running session');
          return Result.fail(error);
        }

        // TODO: Send message to Copilot SDK agent
        // For now, return placeholder
        const response = `Echo: ${message}`;

        span.setAttribute('response.length', response.length);
        span.setStatus('ok');

        this.logger.debug('Message sent', {
          messageLength: message.length,
          responseLength: response.length,
        });

        return Result.ok(response);
      } catch (error: any) {
        this.logger.error('Failed to send message', error);
        span.setStatus('error', error.message);
        return Result.fail(error);
      }
    });
  }
}
