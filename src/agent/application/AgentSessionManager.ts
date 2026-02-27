/**
 * AgentSessionManager - Orchestrates agent session lifecycle
 * 
 * Integrates core components:
 * - Workspace instruction loading
 * - Tool registry (custom tools)
 * - Tracing instrumentation
 * - Event coordination
 * 
 * @example
 * ```typescript
 * const manager = new AgentSessionManager(
 *   copilotClient,
 *   toolRegistry,
 *   workspaceInstructionLoader,
 *   toolExecutor,
 *   logger,
 *   tracer,
 *   eventBus,
 *   workspaceRoot,
 *   instructionFiles,
 *   skillDirectories,
 *   excludedTools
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
import { IWorkspaceInstructionLoader } from '../domain/interfaces/IWorkspaceInstructionLoader.js';
import { IToolExecutor } from '../domain/interfaces/IToolExecutor.js';
import { IToolRegistry } from '../../tools/domain/interfaces/IToolRegistry.js';
import { ICopilotClient, SessionConfig, Message, AssistantResponse } from '../domain/interfaces/ICopilotClient.js';
import type { IPermissionGuard } from '../../tools/builtin/IPermissionGuard.js';
import type { IUserApprovalProvider } from '../../tools/builtin/IUserApprovalProvider.js';
import { SessionId } from '../domain/value-objects/SessionId.js';
import { ConversationHistory } from '../domain/value-objects/ConversationHistory.js';
import { SessionTranscript } from '../domain/value-objects/SessionTranscript.js';
import type { StreamingEvent, ToolEvent } from '../domain/events/StreamingEvents.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { IEventBus } from '../../core/interfaces/IEventBus.js';
import { Result } from '../../core/types/Result.js';
import { DomainError } from '../../core/errors/DomainError.js';
import { SessionError } from '../../core/errors/SessionError.js';
import { ToolExecutionError } from '../../core/errors/ToolExecutionError.js';
import { IMessageBroker } from '../../communication/domain/IMessageBroker.js';
import { MCPServerConfigType } from '../../core/config/AppConfig.js';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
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
  private asyncResponseCallbacks: Array<(response: string, source?: string) => void> = [];
  private streamingCallbacks: Array<(event: StreamingEvent) => void> = [];
  private toolEventCallbacks: Array<(event: ToolEvent) => void> = [];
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
    private readonly toolRegistry: IToolRegistry,
    private readonly workspaceInstructionLoader: IWorkspaceInstructionLoader,
    private readonly toolExecutor: IToolExecutor,
    private readonly logger: ILogger,
    private readonly tracer: ITracer,
    private readonly eventBus: IEventBus,
    private readonly workspaceRoot: string,
    private readonly instructionFiles: string[],
    private readonly skillDirectories: string[],
    private readonly excludedTools: string[],
    private readonly mcpServers?: Record<string, MCPServerConfigType>,
    private readonly permissionGuard?: IPermissionGuard,
    private readonly approvalProvider?: IUserApprovalProvider,
    private messageBroker?: IMessageBroker
  ) {
    this.sessionId = SessionId.create();
    this.history = ConversationHistory.empty();
    this.transcript = SessionTranscript.empty();
    this.logger.debug('AgentSessionManager constructed');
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

  /**
   * Initialize agent session with workspace instructions
   * 
   * Orchestrates:
   * 1. Workspace instruction loading
   * 2. Tool registry inspection
   * 3. System message preparation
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

        // Load workspace instructions (SOUL.md, AGENTS.md, USER.md, TOOLS.md)
        const workspaceInstructions = await this.workspaceInstructionLoader.loadInstructions(
          this.workspaceRoot,
          this.instructionFiles
        );

        const systemPrompt = config.systemPrompt
          ? [config.systemPrompt, workspaceInstructions].filter(Boolean).join('\n\n')
          : workspaceInstructions;

        if (!this.config.systemPrompt) {
          this.config.systemPrompt = systemPrompt;
        } else if (workspaceInstructions) {
          this.config.systemPrompt = [this.config.systemPrompt, workspaceInstructions]
            .filter(Boolean)
            .join('\n\n');
        }

        span.setAttribute('system_prompt.length', this.config.systemPrompt?.length ?? 0);
        this.logger.info('Workspace instructions loaded', {
          length: this.config.systemPrompt?.length ?? 0,
        });

        // Log current custom tool count
        const toolsResult = await this.toolRegistry.list();
        const customToolCount = toolsResult.isSuccess() ? toolsResult.getValue().length : 0;
        span.setAttribute('tools.custom.count', customToolCount);

        // Mark as initialized
        this.initialized = true;

        await this.eventBus.publish<{
          tools: number;
        }>({
          eventName: 'agent.initialized',
          occurredAt: new Date(),
          payload: {
            tools: customToolCount,
          },
        });

        span.setStatus('ok');

        this.logger.info('Agent session initialized successfully', {
          tools: customToolCount,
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

        const skillDirectories = [
          this.resolveWorkspaceSkillsDir(),
          ...this.skillDirectories,
        ].filter(Boolean);

        const excludedTools = Array.from(new Set(['bash', ...this.excludedTools]));

        const sessionConfig: SessionConfig = {
          model: this.config!.model,
          temperature: this.config!.temperature,
          maxTokens: this.config!.maxTokens,
          messageTimeout: this.config!.messageTimeout ?? 600000,
          systemPrompt: this.config!.systemPrompt,
          workingDirectory: this.workspaceRoot,
          skillDirectories,
          excludedTools,
          mcpServers: this.buildMcpServersConfig(),
          infiniteSessions: {
            enabled: true,
            backgroundCompactionThreshold: 0.8,
            bufferExhaustionThreshold: 0.95,
          },
          toolRegistry: this.toolRegistry,
          permissionGuard: this.permissionGuard,
          approvalProvider: this.approvalProvider,
        };

        const persistedSessionId = await this.loadPersistedSessionId();
        let result;

        if (persistedSessionId) {
          this.logger.info('Attempting to resume previous session', {
            persistedSessionId,
          });
          result = await this.copilotClient.resumeSession(persistedSessionId, sessionConfig);
          if (result.isFailure()) {
            this.logger.warn('Failed to resume previous session, creating new', {
              error: result.getError().message,
            });
          }
        }

        if (!result || result.isFailure()) {
          result = await this.copilotClient.createSession(sessionConfig);
        }

        if (result.isFailure()) {
          this.logger.error('Failed to create Copilot session', result.getError(), {
            sessionId: this.sessionId.toString(),
          });
          span.setStatus('error', result.getError().message);
          return Result.fail(result.getError());
        }

        this.copilotSessionId = result.getValue();
        this.running = true;

        await this.persistSessionId(this.copilotSessionId);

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

        if (typeof this.copilotClient.registerStreamingCallback === 'function') {
          this.copilotClient.registerStreamingCallback(
            this.copilotSessionId,
            (event: StreamingEvent | ToolEvent) => {
              if (event.type === 'tool_start' || event.type === 'tool_progress' || event.type === 'tool_complete' || event.type === 'tool_permission') {
                for (const cb of this.toolEventCallbacks) {
                  try {
                    cb(event);
                  } catch (err) {
                    this.logger.warn('Tool event callback error', {
                      error: (err as Error).message,
                    });
                  }
                }
                return;
              }

              for (const cb of this.streamingCallbacks) {
                try {
                  cb(event);
                } catch (err) {
                  this.logger.warn('Streaming event callback error', {
                    error: (err as Error).message,
                  });
                }
              }
            }
          );
        }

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
    // Handle /new command — tear down current session and start fresh
    if (message.trim().toLowerCase() === '/new') {
      return this.startFreshSession();
    }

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
          const finalResponse = await this.sendMessageToCopilot(userMessage, span);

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
   * Tear down the current Copilot session and create a brand-new one.
   * Called when the user sends /new.
   */
  private async startFreshSession(): Promise<Result<string, Error>> {
    this.logger.info('Starting fresh session (user requested /new)');

    // Close current SDK session
    if (this.copilotSessionId) {
      try {
        await this.copilotClient.closeSession(this.copilotSessionId);
      } catch (err: any) {
        this.logger.warn('Error closing old session during /new', { error: err.message });
      }
      this.copilotSessionId = null;
    }

    // Wipe the persisted session file so the old ID is never reused
    try {
      const metadataPath = this.getSessionMetadataPath();
      await fs.unlink(metadataPath);
    } catch {
      // File may not exist — that's fine
    }

    // Reset in-memory history and transcript
    this.history = ConversationHistory.empty();
    this.transcript = SessionTranscript.empty();
    this.hasRealtimeTranscript = false;

    // Build the same session config as start()
    const skillDirectories = [
      this.resolveWorkspaceSkillsDir(),
      ...this.skillDirectories,
    ].filter(Boolean);

    const excludedTools = Array.from(new Set(['bash', ...this.excludedTools]));

    const sessionConfig: SessionConfig = {
      model: this.config!.model,
      temperature: this.config!.temperature,
      maxTokens: this.config!.maxTokens,
      messageTimeout: this.config!.messageTimeout ?? 600000,
      systemPrompt: this.config!.systemPrompt,
      workingDirectory: this.workspaceRoot,
      skillDirectories,
      excludedTools,
      mcpServers: this.buildMcpServersConfig(),
      infiniteSessions: {
        enabled: true,
        backgroundCompactionThreshold: 0.8,
        bufferExhaustionThreshold: 0.95,
      },
      toolRegistry: this.toolRegistry,
      permissionGuard: this.permissionGuard,
      approvalProvider: this.approvalProvider,
    };

    const result = await this.copilotClient.createSession(sessionConfig);
    if (result.isFailure()) {
      this.logger.error('Failed to create fresh Copilot session', result.getError());
      this.running = false;
      return Result.fail(result.getError());
    }

    this.copilotSessionId = result.getValue();
    await this.persistSessionId(this.copilotSessionId);

    // Re-register transcript callback
    if (typeof (this.copilotClient as any).registerTranscriptCallback === 'function') {
      (this.copilotClient as any).registerTranscriptCallback(
        this.copilotSessionId,
        (event: import('../domain/value-objects/SessionTranscript.js').TranscriptEntry) => {
          this.transcript = this.transcript.append(event);
        }
      );
      this.hasRealtimeTranscript = true;
    }

    // Re-register streaming callback
    if (typeof this.copilotClient.registerStreamingCallback === 'function') {
      this.copilotClient.registerStreamingCallback(
        this.copilotSessionId,
        (event: StreamingEvent | ToolEvent) => {
          if (event.type === 'tool_start' || event.type === 'tool_progress' || event.type === 'tool_complete' || event.type === 'tool_permission') {
            for (const cb of this.toolEventCallbacks) { try { cb(event); } catch { /* ignore */ } }
            return;
          }
          for (const cb of this.streamingCallbacks) { try { cb(event); } catch { /* ignore */ } }
        }
      );
    }

    this.logger.info('Fresh session created successfully', { copilotSessionId: this.copilotSessionId });
    return Result.ok('✨ New session started. Previous conversation context has been cleared.');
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
   * Register a callback for streaming assistant deltas.
   */
  onStreamingEvent(callback: (event: StreamingEvent) => void): void {
    this.streamingCallbacks.push(callback);
  }

  /**
   * Register a callback for tool execution events.
   */
  onToolEvent(callback: (event: ToolEvent) => void): void {
    this.toolEventCallbacks.push(callback);
  }

  /**
   * Abort an in-flight request.
   */
  async abort(): Promise<Result<void, Error>> {
    return this.tracer.span('AgentSessionManager.abort', async (span) => {
      if (!this.copilotSessionId) {
        const error = new Error('No Copilot session ID (cannot abort)');
        span.setStatus('error', error.message);
        return Result.fail(error);
      }

      const result = await this.copilotClient.abortSession(this.copilotSessionId);
      if (result.isFailure()) {
        span.setStatus('error', result.getError().message);
        return Result.fail(result.getError());
      }

      span.setStatus('ok');
      return Result.ok(undefined);
    });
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

      const result = await this.sendMessageToCopilot(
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
   * Send a message to Copilot and handle the response.
   * 
   * The SDK handles the entire tool loop internally via sendAndWait().
   * CopilotClient.sendMessage() returns only after all tool calls are
   * resolved, so the response always has finishReason='stop'.
   * 
   * Real-time transcript events (assistant_message, tool_start, tool_complete,
   * assistant_reasoning) are captured via the transcript callback registered
   * on CopilotClient — not here.
   * 
   * This method handles:
   * 1. Sending the message to Copilot
   * 2. Appending the final response to ConversationHistory
   * 3. Draining pending messages (sub-agent completions that arrived during the turn)
   */
  private async sendMessageToCopilot(
    message: Message,
    parentSpan: any
  ): Promise<Result<AssistantResponse, Error>> {
    const result = await this.copilotClient.sendMessage(
      this.copilotSessionId!,
      message
    );

    if (result.isFailure()) {
      this.logger.error('Failed to send message to Copilot', result.getError(), {
        sessionId: this.sessionId.toString(),
      });
      parentSpan.setStatus('error', result.getError().message);
      return Result.fail(result.getError());
    }

    const response = result.getValue();

    // Add final assistant response to ConversationHistory (for SDK message loop)
    const assistantMessage: Message = {
      role: 'assistant',
      content: response.content,
    };
    this.history = this.history.append(assistantMessage);

    // Transcript is populated via real-time SDK callback (registerTranscriptCallback).
    // Fallback for MockCopilotClient in tests (no callback registered):
    if (!this.hasRealtimeTranscript) {
      this.transcript = this.transcript.append({
        type: 'assistant_message',
        content: response.content,
        timestamp: new Date().toISOString()
      });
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
      historyLength: this.history.length,
    });

    // Check for pending messages (sub-agent completions arriving during the turn)
    const pending = this.drainPendingMessages();
    if (pending.length > 0) {
      const pendingContent = pending
        .map(msg => {
          const label = msg.type === 'completion' ? '✅' : '📨';
          return `--- Incoming message from ${msg.from} ---\n${label} ${msg.content}`;
        })
        .join('\n\n');

      this.logger.info('Pending messages arrived during turn, sending follow-up', {
        count: pending.length,
      });

      const pendingMessage: Message = {
        role: 'system',
        content: pendingContent,
      };
      this.history = this.history.append(pendingMessage);
      this.transcript = this.transcript.append({
        type: 'system_message',
        content: pendingContent,
        timestamp: new Date().toISOString()
      });

      // Recursively process pending messages
      return this.sendMessageToCopilot(pendingMessage, parentSpan);
    }

    parentSpan.setAttribute('finishReason', response.finishReason);
    parentSpan.setAttribute('historyLength', this.history.length);
    return Result.ok(response);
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
  private resolveWorkspaceSkillsDir(): string {
    return path.join(this.workspaceRoot, 'skills');
  }

  private buildMcpServersConfig(): Record<string, unknown> | undefined {
    if (!this.mcpServers || Object.keys(this.mcpServers).length === 0) {
      return undefined;
    }

    const mapped: Record<string, any> = {};

    for (const [name, server] of Object.entries(this.mcpServers)) {
      const tools = server.tools && server.tools.length > 0 ? server.tools : ['*'];

      if (server.transport === 'stdio') {
        if (!server.command) {
          this.logger.warn('Skipping MCP server missing command', { name });
          continue;
        }
        mapped[name] = {
          type: 'local',
          command: server.command,
          args: server.args ?? [],
          env: server.env,
          cwd: server.cwd,
          timeout: server.timeout,
          tools,
        };
      } else {
        if (!server.url) {
          this.logger.warn('Skipping MCP server missing url', { name });
          continue;
        }
        mapped[name] = {
          type: 'http',
          url: server.url,
          headers: server.headers,
          timeout: server.timeout,
          tools,
        };
      }
    }

    return Object.keys(mapped).length > 0 ? mapped : undefined;
  }

  private getSessionMetadataPath(): string {
    return path.join(this.workspaceRoot, '.openclaw', 'session.json');
  }

  private async loadPersistedSessionId(): Promise<string | null> {
    try {
      const metadataPath = this.getSessionMetadataPath();
      const content = await fs.readFile(metadataPath, 'utf-8');
      const parsed = JSON.parse(content) as { sessionId?: string };
      return parsed.sessionId || null;
    } catch (error: any) {
      if (error.code !== 'ENOENT') {
        this.logger.debug('Failed to read session metadata', { error: error.message });
      }
      return null;
    }
  }

  private async persistSessionId(sessionId: string): Promise<void> {
    const metadataPath = this.getSessionMetadataPath();
    await fs.mkdir(path.dirname(metadataPath), { recursive: true });
    await fs.writeFile(metadataPath, JSON.stringify({ sessionId }, null, 2), 'utf-8');
  }

}
