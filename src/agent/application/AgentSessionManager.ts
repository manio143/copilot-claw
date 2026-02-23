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
import { ITool } from '../../tools/domain/interfaces/ITool.js';
import { JSONSchema } from '../../tools/domain/types/JSONSchema.js';
import { ToolResult } from '../../tools/domain/value-objects/ToolResult.js';
import { PluginId } from '../../plugins/domain/value-objects/PluginId.js';
import { ICopilotClient, SessionConfig, Message, AssistantResponse, ToolCall } from '../domain/interfaces/ICopilotClient.js';
import { SessionId } from '../domain/value-objects/SessionId.js';
import { ConversationHistory } from '../domain/value-objects/ConversationHistory.js';
import { SessionTranscript } from '../domain/value-objects/SessionTranscript.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { IEventBus, DomainEvent } from '../../core/interfaces/IEventBus.js';
import { Result } from '../../core/types/Result.js';
import { DomainError } from '../../core/errors/DomainError.js';
import { SessionError } from '../../core/errors/SessionError.js';
import { ToolExecutionError } from '../../core/errors/ToolExecutionError.js';
import { IMessageBroker } from '../../communication/domain/IMessageBroker.js';

/**
 * Maximum number of tool call iterations to prevent infinite loops
 */
const MAX_TOOL_CALL_ITERATIONS = 5;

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
  private asyncResponseCallbacks: Array<(response: string, source?: string) => void> = [];
  private processingLock = false;
  private hasRealtimeTranscript = false; // True when SDK callback handles transcript
  private messageQueue: Array<{ content: string; source?: string; resolve: (r: Result<string, Error>) => void }> = [];
  private pendingBrokerMessages: Array<import('../../communication/domain/Message.js').Message> = [];
  
  // Session state (ported from BasicAgentSession)
  private sessionId: SessionId;
  private copilotSessionId: string | null = null;
  private history: ConversationHistory;
  private transcript: SessionTranscript;

  constructor(
    private readonly copilotClient: ICopilotClient,
    private readonly pluginOrchestrator: IPluginOrchestrator,
    private readonly mcpManager: IMCPManager,
    private readonly toolRegistry: IToolRegistry,
    private readonly systemPromptBuilder: ISystemPromptBuilder,
    private readonly toolExecutor: IToolExecutor,
    private readonly logger: ILogger,
    private readonly tracer: ITracer,
    private readonly eventBus: IEventBus,
    private messageBroker?: IMessageBroker
  ) {
    this.sessionId = SessionId.create();
    this.history = ConversationHistory.empty();
    this.transcript = SessionTranscript.empty();
    this.logger.debug('AgentSessionManager constructed');
    // Subscribe to plugin reload events
    this.setupEventHandlers();
    // Self-register with MessageBroker if available at construction time
    this.setupMessageBrokerSubscription();
  }

  /**
   * Set (or replace) the MessageBroker and subscribe for incoming messages.
   * Called by composition when the communication layer is registered after
   * the session manager.
   */
  setMessageBroker(broker: IMessageBroker): void {
    this.messageBroker = broker;
    this.setupMessageBrokerSubscription();
    this.logger.info('MessageBroker subscription set up for main agent');
  }

  /**
   * Setup event handlers for plugin lifecycle
   */
  /**
   * Subscribe to MessageBroker as 'main' agent.
   * Any message sent to 'main' (sub-agent completions, external events, etc.)
   * will be injected into this session as a new agent turn.
   */
  private setupMessageBrokerSubscription(): void {
    if (!this.messageBroker) return;

    this.messageBroker.subscribe('main', (message) => {
      this.logger.info('MessageBroker message received', {
        from: message.from,
        type: message.type,
        processingLock: this.processingLock,
      });
      if (this.processingLock) {
        // Agent is busy (in tool loop) — queue for delivery after tools return
        this.pendingBrokerMessages.push(message);
        this.logger.debug('MessageBroker message queued (agent busy)', {
          from: message.from,
          type: message.type,
          queueSize: this.pendingBrokerMessages.length,
        });
      } else {
        // Agent is idle — wake it up with injected message
        const source = message.from || 'unknown';
        const label = message.type === 'completion' ? '✅' : message.type === 'notification' ? '🔔' : '📨';
        const content = `${label} ${message.content}`;

        this.injectMessage(content, source).catch((err) => {
          this.logger.warn('Failed to inject message from MessageBroker', {
            source,
            type: message.type,
            error: (err as Error).message,
          });
        });
      }
    });

    this.logger.debug('Subscribed to MessageBroker as main agent');
  }

  /**
   * Drain pending broker messages (called after tool execution in the tool loop).
   */
  private drainPendingMessages(): Array<import('../../communication/domain/Message.js').Message> {
    if (this.pendingBrokerMessages.length === 0) return [];
    const messages = [...this.pendingBrokerMessages];
    this.pendingBrokerMessages = [];
    return messages;
  }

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

        // 3. Count plugin tools (registration is handled by PluginOrchestrator
        //    during discoverAndLoadAll via PluginToolFactory + toolRegistry)
        let pluginToolCount = 0;
        for (const plugin of plugins) {
          if (plugin.tools && Array.isArray(plugin.tools)) {
            pluginToolCount += plugin.tools.length;
          }
        }

        span.setAttribute('tools.plugin.count', pluginToolCount);
        this.logger.info('Plugin tools registered by PluginOrchestrator', { count: pluginToolCount });

        // 4. Register tools from MCP servers
        span.addEvent('tools.registering_mcp');
        this.logger.debug('Registering tools from MCP servers...');

        let mcpToolCount = 0;

        const toolsResult = await this.mcpManager.discoverTools();
        if (toolsResult.isSuccess()) {
          const mcpTools = toolsResult.getValue();
          for (const mcpTool of mcpTools) {
            // Create a proper ITool-compatible MCP tool wrapper
            const mcpPluginId = PluginId.create(`mcp:${mcpTool.serverId}`);
            const mcpToolInstance: ITool = {
              name: `mcp:${mcpTool.serverId}.${mcpTool.name}`,
              description: mcpTool.description,
              schema: (mcpTool.schema && typeof mcpTool.schema === 'object' && 'type' in mcpTool.schema && 'properties' in mcpTool.schema)
                ? mcpTool.schema as unknown as JSONSchema
                : { type: 'object' as const, properties: {} },
              pluginId: mcpPluginId,
              execute: async (args: unknown): Promise<Result<ToolResult, Error>> => {
                try {
                  const conn = this.mcpManager.getConnection(mcpTool.serverId);
                  if (conn.isNone()) {
                    return Result.fail(new Error(`MCP server ${mcpTool.serverId} not connected`));
                  }
                  const execResult = await conn.unwrap().callTool(mcpTool.name, args as Record<string, unknown>);
                  if (execResult.isFailure()) {
                    return Result.fail(execResult.getError());
                  }
                  return Result.ok(ToolResult.success(execResult.getValue()));
                } catch (error) {
                  return Result.fail(error as Error);
                }
              },
            };

            const registerResult = await this.toolRegistry.register(mcpToolInstance);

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
   * 
   * Creates underlying Copilot SDK session with built system prompt.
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

        this.logger.info('Starting agent session', {
          sessionId: this.sessionId.toString(),
          model: this.config!.model,
        });

        // Create SDK session configuration with built system prompt
        const sessionConfig: SessionConfig = {
          model: this.config!.model,
          temperature: this.config!.temperature,
          maxTokens: this.config!.maxTokens,
          messageTimeout: 180000, // Default 3 minutes (AgentSessionConfig doesn't have this field)
          systemPrompt: this.config!.systemPrompt, // Built during initialize()
        };

        // Create Copilot SDK session
        const result = await this.copilotClient.createSession(sessionConfig);

        if (result.isFailure()) {
          this.logger.error('Failed to create Copilot session', result.getError(), {
            sessionId: this.sessionId.toString(),
          });
          span.setStatus('error', result.getError().message);
          return Result.fail(result.getError());
        }

        // Store Copilot session ID and mark as running
        this.copilotSessionId = result.getValue();
        this.running = true;

        // Register real-time transcript callback with CopilotClient.
        // The SDK handles the tool loop internally via sendAndWait(), so
        // our sendMessageWithToolLoop never sees intermediate events.
        // This callback captures them as they happen.
        if (typeof (this.copilotClient as any).registerTranscriptCallback === 'function') {
          (this.copilotClient as any).registerTranscriptCallback(
            this.copilotSessionId,
            (event: import('../domain/value-objects/SessionTranscript.js').TranscriptEntry) => {
              this.transcript = this.transcript.append(event);
              this.logger.debug('Transcript event captured via SDK callback', {
                type: event.type,
                transcriptLength: this.transcript.length,
              });
            }
          );
          this.logger.info('Real-time transcript callback registered', {
            copilotSessionId: this.copilotSessionId,
          });
          this.hasRealtimeTranscript = true;
        }

        // Publish started event
        await this.eventBus.publish<{ model: string }>({
          eventName: 'agent.started',
          occurredAt: new Date(),
          payload: {
            model: this.config!.model,
          },
        });

        span.setAttribute('copilotSessionId', this.copilotSessionId);
        span.addEvent('agent.started');
        span.setStatus('ok');

        this.logger.info('Agent session started successfully', {
          sessionId: this.sessionId.toString(),
          copilotSessionId: this.copilotSessionId,
        });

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

        // 3. Close Copilot SDK session
        span.addEvent('shutdown.closing_copilot_session');
        if (this.copilotSessionId) {
          try {
            const closeResult = await this.copilotClient.closeSession(this.copilotSessionId);
            if (closeResult.isFailure()) {
              const error = closeResult.getError();
              this.logger.warn('Failed to close Copilot session', { error: error.message });
              errors.push(new Error(error.message));
            } else {
              this.logger.debug('Copilot session closed', { copilotSessionId: this.copilotSessionId });
            }
            this.copilotSessionId = null;
          } catch (error: any) {
            this.logger.warn('Error closing Copilot session', error);
            errors.push(error);
          }
        }

        // 4. Disable hot-reload (stop file watching)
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

        // 5. Disconnect MCP servers (close connections)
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

        // 6. Clear agent state
        span.addEvent('shutdown.clearing_state');
        this.initialized = false;
        this.config = undefined;

        // 7. Emit stopped event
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

  getSessionId(): string | null {
    return this.copilotSessionId;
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

        if (!this.copilotSessionId) {
          const error = new Error('No Copilot session ID (internal error)');
          this.logger.error('Missing Copilot session ID', error);
          span.setStatus('error', error.message);
          return Result.fail(error);
        }

        this.logger.debug('Sending message', {
          messageLength: message.length,
          copilotSessionId: this.copilotSessionId,
        });

        // Create user message
        const userMessage: Message = {
          role: 'user',
          content: message,
        };

        // Add to history
        this.history = this.history.append(userMessage);

        // Add to transcript
        this.transcript = this.transcript.append({
          type: 'user_message',
          content: message,
          timestamp: new Date().toISOString()
        });

        // Send with tool call loop handling
        this.processingLock = true;
        try {
          const finalResponse = await this.sendMessageWithToolLoop(userMessage, span);

          if (finalResponse.isFailure()) {
            return Result.fail(finalResponse.getError());
          }

          span.setAttribute('response.length', finalResponse.getValue().content.length);
          span.setStatus('ok');

          this.logger.debug('Message sent successfully', {
            messageLength: message.length,
            responseLength: finalResponse.getValue().content.length,
          });

          return Result.ok(finalResponse.getValue().content);
        } finally {
          this.processingLock = false;

          // Process queued injections
          if (this.messageQueue.length > 0) {
            const next = this.messageQueue.shift()!;
            this.processInjection(next.content, next.source).then(next.resolve);
          }
        }
      } catch (error: any) {
        this.logger.error('Failed to send message', error);
        span.setStatus('error', error.message);
        return Result.fail(error);
      }
    });
  }

  /**
   * Inject a system message and trigger an agent turn.
   * 
   * If the session is currently processing another message, the injection
   * is queued and will be processed after the current turn completes.
   */
  async injectMessage(content: string, source?: string): Promise<Result<string, Error>> {
    if (!this.running) {
      return Result.fail(new Error('Agent session not running'));
    }

    // If currently processing, queue the injection
    if (this.processingLock) {
      return new Promise<Result<string, Error>>((resolve) => {
        this.messageQueue.push({ content, source, resolve });
        this.logger.debug('Injection queued (session busy)', { source, queueSize: this.messageQueue.length });
      });
    }

    return this.processInjection(content, source);
  }

  /**
   * Register a callback for async responses from injected messages.
   */
  onAsyncResponse(callback: (response: string, source?: string) => void): void {
    this.asyncResponseCallbacks.push(callback);
  }

  /**
   * Process an injected message (internal)
   */
  private async processInjection(content: string, source?: string): Promise<Result<string, Error>> {
    this.processingLock = true;

    try {
      const label = source ? `[Sub-agent ${source}]` : '[System]';
      const injectedContent = `${label} ${content}`;

      this.logger.info('Processing injected message', { source, contentLength: content.length });

      // Create as user message (models respond to user messages, not system)
      const injectedMessage: Message = {
        role: 'user',
        content: injectedContent,
      };

      this.history = this.history.append(injectedMessage);

      const result = await this.sendMessageWithToolLoop(
        injectedMessage,
        { setAttribute: () => {}, setStatus: () => {} } as any // lightweight span
      );

      if (result.isFailure()) {
        return Result.fail(result.getError());
      }

      const responseText = result.getValue().content;

      // Notify async response callbacks
      for (const cb of this.asyncResponseCallbacks) {
        try {
          cb(responseText, source);
        } catch (err) {
          this.logger.warn('Async response callback error', { error: (err as Error).message });
        }
      }

      return Result.ok(responseText);
    } finally {
      this.processingLock = false;

      // Process queued injections
      if (this.messageQueue.length > 0) {
        const next = this.messageQueue.shift()!;
        this.processInjection(next.content, next.source).then(next.resolve);
      }
    }
  }

  /**
   * Send message with tool call loop handling
   * 
   * Handles the iterative tool calling process until the model
   * returns a response without tool calls.
   */
  private async sendMessageWithToolLoop(
    initialMessage: Message,
    parentSpan: any
  ): Promise<Result<AssistantResponse, Error>> {
    let currentMessage = initialMessage;
    let iterationCount = 0;

    while (iterationCount < MAX_TOOL_CALL_ITERATIONS) {
      iterationCount++;
      parentSpan.setAttribute('toolCallIteration', iterationCount);

      this.logger.debug('Tool call iteration', {
        iteration: iterationCount,
        sessionId: this.sessionId.toString(),
      });

      // Send message to Copilot
      const result = await this.copilotClient.sendMessage(
        this.copilotSessionId!,
        currentMessage
      );

      if (result.isFailure()) {
        this.logger.error('Failed to send message to Copilot', result.getError(), {
          sessionId: this.sessionId.toString(),
          iteration: iterationCount,
        });
        parentSpan.setStatus('error', result.getError().message);
        return Result.fail(result.getError());
      }

      const response = result.getValue();

      // Add assistant response to history
      const assistantMessage: Message = {
        role: 'assistant',
        content: response.content,
      };
      this.history = this.history.append(assistantMessage);

      // Add to transcript (skip if real-time callback handles it)
      if (!this.hasRealtimeTranscript) {
        const toolCalls = response.toolCalls?.map(tc => ({
          toolCallId: tc.id,
          name: tc.name,
          arguments: tc.parameters
        }));
        this.transcript = this.transcript.append({
          type: 'assistant_message',
          content: response.content,
          toolCalls,
          timestamp: new Date().toISOString()
        });

        // Capture reasoning/thinking in transcript if present
        if (response.reasoning) {
          this.transcript = this.transcript.append({
            type: 'assistant_reasoning',
            content: response.reasoning,
            timestamp: new Date().toISOString()
          });
        }
      }

      this.logger.debug('Received response', {
        sessionId: this.sessionId.toString(),
        finishReason: response.finishReason,
        responseLength: response.content.length,
        hasToolCalls: !!response.toolCalls && response.toolCalls.length > 0,
        historyLength: this.history.length,
      });

      // Check if response contains tool calls
      if (!response.toolCalls || response.toolCalls.length === 0) {
        // No tool calls — check for pending messages before returning
        const finalPending = this.drainPendingMessages();
        if (finalPending.length > 0) {
          // Messages arrived during the SDK call — feed them in and continue the loop
          const pendingContent = finalPending
            .map(msg => {
              const label = msg.type === 'completion' ? '✅' : '📨';
              return `--- Incoming message from ${msg.from} ---\n${label} ${msg.content}`;
            })
            .join('\n\n');

          this.logger.info('Pending messages arrived during final response, continuing loop', {
            count: finalPending.length,
          });

          const pendingMessage: Message = {
            role: 'system',
            content: pendingContent,
          };
          this.history = this.history.append(pendingMessage);

          // Add to transcript
          this.transcript = this.transcript.append({
            type: 'system_message',
            content: pendingContent,
            timestamp: new Date().toISOString()
          });

          currentMessage = pendingMessage;
          continue; // Re-enter the loop so the model can process these
        }

        // Truly done — no tool calls, no pending messages
        parentSpan.setAttribute('totalIterations', iterationCount);
        parentSpan.setAttribute('finishReason', response.finishReason);
        parentSpan.setAttribute('historyLength', this.history.length);
        return Result.ok(response);
      }

      // Tool calls present - invoke tools
      const toolResultsResult = await this.invokeTools(response.toolCalls);

      if (toolResultsResult.isFailure()) {
        return Result.fail(toolResultsResult.getError());
      }

      const toolResults = toolResultsResult.getValue();

      // After tools execute, check for pending messages from MessageBroker
      // (e.g., sub-agent completions that arrived during tool execution)
      const pendingMessages = this.drainPendingMessages();
      let toolResultContent = this.formatToolResultsAsMessage(toolResults);
      if (pendingMessages.length > 0) {
        const pendingSection = pendingMessages
          .map(msg => {
            const label = msg.type === 'completion' ? '✅' : '📨';
            return `\n\n--- Incoming message from ${msg.from} ---\n${label} ${msg.content}`;
          })
          .join('');
        toolResultContent += pendingSection;
        this.logger.info('Appended pending messages to tool results', {
          count: pendingMessages.length,
          sources: pendingMessages.map(m => m.from),
        });
      }

      // Create message with tool results (+ any pending messages) to send back
      const toolResultsMessage: Message = {
        role: 'system',
        content: toolResultContent,
      };

      // Add tool results to history
      this.history = this.history.append(toolResultsMessage);

      // Add to transcript
      this.transcript = this.transcript.append({
        type: 'system_message',
        content: toolResultContent,
        timestamp: new Date().toISOString()
      });

      // Continue loop with tool results as the next message
      currentMessage = toolResultsMessage;
    }

    // Loop limit exceeded
    const error = new Error(
      `Tool call loop limit exceeded (max ${MAX_TOOL_CALL_ITERATIONS} iterations)`
    );
    this.logger.error('Tool call loop limit exceeded', error, {
      sessionId: this.sessionId.toString(),
      iterations: iterationCount,
    });
    parentSpan.setAttribute('loopLimitExceeded', true);
    parentSpan.setStatus('error', error.message);
    return Result.fail(error);
  }

  /**
   * Invoke all tools from tool calls
   */
  private async invokeTools(
    toolCalls: ToolCall[]
  ): Promise<Result<Array<{ toolCall: ToolCall; result: string; success: boolean }>, Error>> {
    const results: Array<{ toolCall: ToolCall; result: string; success: boolean }> = [];

    for (const toolCall of toolCalls) {
      this.logger.debug('Invoking tool', {
        toolName: toolCall.name,
        toolCallId: toolCall.id,
        sessionId: this.sessionId.toString(),
      });

      // Add tool_start to transcript (skip if real-time callback handles it)
      if (!this.hasRealtimeTranscript) {
        this.transcript = this.transcript.append({
          type: 'tool_start',
          toolCallId: toolCall.id,
          toolName: toolCall.name,
          arguments: toolCall.parameters,
          timestamp: new Date().toISOString()
        });
      }

      const invokeResult = await this.toolExecutor.execute(
        toolCall.name,
        toolCall.parameters
      );

      if (invokeResult.isFailure()) {
        // Tool invocation failed - record error but continue with other tools
        const errorMessage = `Tool '${toolCall.name}' failed: ${invokeResult.getError().message}`;
        this.logger.warn('Tool invocation failed', {
          toolName: toolCall.name,
          error: invokeResult.getError().message,
        });

        // Add failed tool_complete to transcript (skip if real-time callback handles it)
        if (!this.hasRealtimeTranscript) {
          this.transcript = this.transcript.append({
            type: 'tool_complete',
            toolCallId: toolCall.id,
            success: false,
            result: errorMessage,
            timestamp: new Date().toISOString()
          });
        }

        results.push({
          toolCall,
          result: errorMessage,
          success: false,
        });
        continue;
      }

      // Tool succeeded - format result
      const toolResult = invokeResult.getValue();
      const successMessage = typeof toolResult === 'string' 
        ? toolResult 
        : JSON.stringify(toolResult);
      
      // Add successful tool_complete to transcript (skip if real-time callback handles it)
      if (!this.hasRealtimeTranscript) {
        this.transcript = this.transcript.append({
          type: 'tool_complete',
          toolCallId: toolCall.id,
          success: true,
          result: successMessage,
          timestamp: new Date().toISOString()
        });
      }

      results.push({
        toolCall,
        result: successMessage,
        success: true,
      });
      
      this.logger.info('Tool invoked successfully', {
        toolName: toolCall.name,
        toolCallId: toolCall.id,
      });
    }

    return Result.ok(results);
  }

  /**
   * Format tool results as a message to send back to the model
   */
  private formatToolResultsAsMessage(
    results: Array<{ toolCall: ToolCall; result: string; success: boolean }>
  ): string {
    // Format results as a structured message
    const formattedResults = results.map((r) => {
      const status = r.success ? '✓' : '✗';
      return `${status} Tool '${r.toolCall.name}' (id: ${r.toolCall.id}): ${r.result}`;
    });

    return `Tool execution results:\n${formattedResults.join('\n')}`;
  }

  /**
   * Get conversation history
   */
  async getHistory(): Promise<Result<Message[], Error>> {
    return this.tracer.span('AgentSessionManager.getHistory', async (span) => {
      span.setAttribute('sessionId', this.sessionId.toString());
      span.setAttribute('historyLength', this.history.length);

      const messages = this.history.toMessages();

      this.logger.debug('Retrieved conversation history', {
        sessionId: this.sessionId.toString(),
        messageCount: messages.length,
      });

      span.setStatus('ok');
      return Result.ok(messages);
    });
  }

  /**
   * Get session transcript (rich session events)
   */
  getTranscript(): SessionTranscript {
    return this.transcript;
  }
}
