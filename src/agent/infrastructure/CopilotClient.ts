/**
 * CopilotClient - Wrapper around @github/copilot-sdk
 * 
 * Implements ICopilotClient following the Imperative Shell pattern:
 * - Handles all I/O (SDK calls, network, etc.)
 * - Provides tracing and logging
 * - Implements retry logic with exponential backoff
 * - Converts SDK errors to domain errors
 * 
 * Note: Uses dynamic import() to load @github/copilot-sdk (ES module)
 * from CommonJS context. This is the recommended Node.js interop pattern.
 */

import {
  ICopilotClient,
  SessionConfig,
  Message,
  AssistantResponse,
  CopilotError,
  ToolCall,
} from '../domain/interfaces/ICopilotClient.js';
import { TranscriptEntry } from '../domain/value-objects/SessionTranscript.js';
import { StreamingEvent, ToolEvent } from '../domain/events/StreamingEvents.js';
import { ICopilotAuthService } from '../domain/interfaces/ICopilotAuthService.js';

/**
 * Transcript event emitted by CopilotClient during SDK operations.
 * Maps directly to TranscriptEntry for real-time transcript population.
 */
export type TranscriptEvent = TranscriptEntry;
import { Result } from '../../core/types/Result.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { IToolRegistry } from '../../tools/domain/interfaces/IToolRegistry.js';
import { IEventBus } from '../../core/interfaces/IEventBus.js';
import type { IPermissionGuard, SDKPermissionRequest } from '../../tools/builtin/IPermissionGuard.js';
import type { IUserApprovalProvider } from '../../tools/builtin/IUserApprovalProvider.js';
import { parseCommandLine } from '../../tools/builtin/commandParsing.js';

/**
 * SDK types (loaded dynamically)
 */
type SDKClient = any; // Will be properly typed after dynamic import
type SDKSession = any;

type PermissionRequestResult = {
  kind:
    | 'approved'
    | 'denied-by-rules'
    | 'denied-no-approval-rule-and-could-not-request-from-user'
    | 'denied-interactively-by-user';
  rules?: Array<{ reason: string }>;
};

/**
 * SDK Tool types
 * These match the @github/copilot-sdk Tool interface
 */
interface SDKTool<TArgs = unknown> {
  name: string;
  description?: string;
  parameters?: SDKZodSchema<TArgs> | Record<string, unknown>;
  handler: SDKToolHandler<TArgs>;
}

interface SDKZodSchema<T = unknown> {
  _output: T;
  toJSONSchema(): Record<string, unknown>;
}

type SDKToolHandler<TArgs = unknown> = (
  args: TArgs,
  invocation: SDKToolInvocation
) => Promise<unknown> | unknown;

interface SDKToolInvocation {
  sessionId: string;
  toolCallId: string;
  toolName: string;
  arguments: unknown;
}

/**
 * Retry configuration
 */
const MAX_RETRIES = 3;
const RETRY_DELAYS_MS = [1000, 2000, 4000]; // Exponential backoff: 1s, 2s, 4s

/**
 * Session metadata - stores SDK session + configuration
 */
interface SessionMetadata {
  session: SDKSession;
  config: SessionConfig;
}

/**
 * CopilotClient implementation using @github/copilot-sdk
 * SDK is loaded dynamically to handle ES module/CommonJS interop
 */
export class CopilotClient implements ICopilotClient {
  private sdkClient: SDKClient | null = null;
  private SDKClientClass: any = null;
  private sessions = new Map<string, SessionMetadata>();
  private isStarted = false;
  private isBlockedInTests = false;
  private sdkLoadPromise: Promise<void> | null = null;
  private toolsListLogged = false;

  /**
   * Per-session transcript callbacks.
   * Called from SDK event handlers and tool handlers to capture events in real-time.
   * This is needed because sendAndWait() handles the tool loop internally —
   * the caller only sees the final response, missing all intermediate events.
   */
  private transcriptCallbacks = new Map<string, (event: TranscriptEvent) => void>();
  private streamingCallbacks = new Map<string, (event: StreamingEvent | ToolEvent) => void>();

  constructor(
    private readonly logger: ILogger,
    private readonly tracer: ITracer,
    private readonly authService?: ICopilotAuthService, // Optional auth service for checking credentials
    sdkClient?: SDKClient, // Allow injection for testing
    private readonly eventBus?: IEventBus
  ) {
    // SAFETY: Mark as blocked in test mode (checked at session creation time)
    // Tests MUST use MockCopilotClient instead of real CopilotClient
    // Deferring the check to createSession allows bootstrap to succeed in E2E tests
    // that don't need the Copilot SDK (e.g., config system tests, plugin tests).
    this.isBlockedInTests = process.env.NODE_ENV === 'test' && !sdkClient && !process.env.ALLOW_REAL_SDK;

    if (sdkClient) {
      // Test mode: use provided mock
      this.sdkClient = sdkClient;
      this.SDKClientClass = sdkClient.constructor;
    }
    // Otherwise, SDK will be loaded dynamically on first use
  }

  /**
   * Register a callback to receive transcript events for a specific session.
   * Events are emitted in real-time as the SDK processes tool calls and responses.
   * 
   * This solves the timing issue where sendAndWait() handles the entire tool loop
   * internally, so the caller can't capture intermediate events.
   * 
   * @param sessionId - Copilot session ID
   * @param callback - Called with each TranscriptEntry as it occurs
   */
  registerTranscriptCallback(sessionId: string, callback: (event: TranscriptEvent) => void): void {
    this.transcriptCallbacks.set(sessionId, callback);
  }

  /**
   * Register a callback for streaming events (deltas + tool events).
   */
  registerStreamingCallback(
    sessionId: string,
    callback: (event: StreamingEvent | ToolEvent) => void
  ): void {
    this.streamingCallbacks.set(sessionId, callback);
  }

  /**
   * Emit a transcript event for a session (if a callback is registered)
   */
  private emitTranscriptEvent(sessionId: string, event: TranscriptEvent): void {
    const cb = this.transcriptCallbacks.get(sessionId);
    if (cb) {
      try {
        cb(event);
      } catch (err) {
        this.logger.warn('Transcript callback error', { 
          sessionId, 
          eventType: event.type,
          error: (err as Error).message 
        });
      }
    }
  }

  /**
   * Emit a streaming event for a session (if a callback is registered)
   */
  private emitStreamingEvent(sessionId: string, event: StreamingEvent | ToolEvent): void {
    const cb = this.streamingCallbacks.get(sessionId);
    if (cb) {
      try {
        cb(event);
      } catch (err) {
        this.logger.warn('Streaming callback error', {
          sessionId,
          eventType: event.type,
          error: (err as Error).message,
        });
      }
    }
  }

  /**
   * Dynamically load the Copilot SDK (ES module)
   * Uses dynamic import() for CommonJS/ESM interop
   * 
   * Also checks authentication status if authService is available.
   */
  private async ensureSDKLoaded(): Promise<void> {
    // If already loaded or in progress, return existing promise
    if (this.sdkClient) {
      return;
    }

    if (this.sdkLoadPromise) {
      return this.sdkLoadPromise;
    }

    // Load SDK asynchronously
    this.sdkLoadPromise = (async () => {
      try {
        // Check authentication if auth service is available
        if (this.authService) {
          const isAuthenticated = await this.authService.isAuthenticated();
          if (!isAuthenticated) {
            this.logger.warn('GitHub Copilot not authenticated');
            throw new Error(
              '❌ GitHub Copilot not authenticated.\n' +
              '   Please authenticate with: openclaw-lite login\n' +
              '   Or run: copilot login\n' +
              '   For help: openclaw-lite --help'
            );
          }
          this.logger.debug('GitHub Copilot authentication verified');
        } else {
          this.logger.debug('Auth service not available - skipping authentication check');
        }

        this.logger.debug('Loading @github/copilot-sdk (ES module)...');
        
        // Dynamic import (works from CommonJS context)
        const sdk = await import('@github/copilot-sdk');
        
        this.SDKClientClass = sdk.CopilotClient;
        this.sdkClient = new this.SDKClientClass({ 
          useStdio: true,
          useLoggedInUser: true // Use GitHub authentication from copilot login
        });
        
        this.logger.debug('Copilot SDK loaded successfully');
      } catch (error) {
        this.logger.error('Failed to load Copilot SDK', error as Error);
        
        // Check if this is an authentication error
        const errorMessage = (error as Error).message;
        if (errorMessage.includes('authenticated') || errorMessage.includes('auth')) {
          throw error; // Re-throw with our custom message
        }
        
        throw new Error(`Failed to load @github/copilot-sdk: ${errorMessage}`);
      }
    })();

    return this.sdkLoadPromise;
  }
  private async logAvailableSdkTools(): Promise<void> {
    if (this.toolsListLogged || !this.sdkClient) return;
    try {
      const toolsList = this.sdkClient.rpc?.tools?.list;
      if (!toolsList) {
        this.logger.debug('SDK tools.list not available');
        return;
      }
      const response = await toolsList({});
      const tools = response?.tools ?? response ?? [];
      const names = Array.isArray(tools) ? tools.map((t: any) => t.name ?? t.id ?? String(t)) : [];
      this.logger.info('SDK tools.list response', {
        toolCount: names.length,
        tools: names,
      });
      this.toolsListLogged = true;
    } catch (error) {
      this.logger.warn('Failed to list SDK tools', {
        error: (error as Error).message,
      });
    }
  }



  /**
   * Create a new Copilot session
   */
  async createSession(config: SessionConfig): Promise<Result<string, CopilotError>> {
    // SAFETY: Block real SDK usage in tests
    if (this.isBlockedInTests) {
      return Result.fail({
        message: '❌ BLOCKED: Real CopilotClient cannot be used in tests without ALLOW_REAL_SDK=true. Use MockCopilotClient instead.',
        code: 'SDK_BLOCKED_IN_TESTS',
      } as CopilotError);
    }

    return this.tracer.span('CopilotClient.createSession', async (span) => {
      span.setAttribute('model', config.model);
      span.setAttribute('temperature', config.temperature ?? 0.7);
      span.setAttribute('maxTokens', config.maxTokens ?? 4096);

      try {
        // Ensure SDK is loaded
        await this.ensureSDKLoaded();

        // Ensure client is started
        if (!this.isStarted) {
          await this.startWithRetry();
          this.isStarted = true;
        }

        await this.logAvailableSdkTools();

        // Build SDK tools BEFORE creating session
        // If config.tools is explicitly provided (even empty), use those instead
        const sdkTools = config.tools !== undefined
          ? config.tools
          : await this.buildSDKTools(config.toolRegistry);

        // LOG: Dump system prompt for inspection
        if (config.systemPrompt) {
          this.logger.info('Creating session with system prompt', {
            promptLength: config.systemPrompt.length,
            promptPreview: config.systemPrompt.substring(0, 200) + '...',
          });
          // Full prompt to console (won't clutter structured logs)
          console.log('\n===== SYSTEM PROMPT (OURS) =====');
          console.log(config.systemPrompt);
          console.log('===== END SYSTEM PROMPT =====\n');
        }

        // Create session with tools passed in config
        const session = await this.retryOperation(async () => {
          return await this.sdkClient!.createSession({
            model: config.model,
            systemMessage: config.systemPrompt
              ? { mode: (config.systemPromptMode ?? 'append') as any, content: config.systemPrompt }
              : undefined,
            tools: sdkTools,
            workingDirectory: config.workingDirectory,
            skillDirectories: config.skillDirectories,
            mcpServers: config.mcpServers,
            excludedTools: config.excludedTools,
            infiniteSessions: config.infiniteSessions,
            onPermissionRequest: config.permissionGuard ? this.buildPermissionHandler(config.permissionGuard, config.approvalProvider) : undefined,
          });
        });

        const sessionId = session.sessionId;
        
        // Add comprehensive event logging for debugging
        session.on((event: any) => {
          this.logger.info('SDK Event', {
            sessionId,
            eventType: event.type,
            timestamp: new Date().toISOString(),
          });
          
          // Log additional details for specific events
          if (event.type === 'assistant.message') {
            this.logger.info('SDK assistant.message details', {
              sessionId,
              contentLength: event.data?.content?.length ?? 0,
              hasContent: !!event.data?.content,
            });

            // Emit transcript event for real-time capture
            const toolCalls = event.data?.toolCalls?.map((tc: any) => ({
              toolCallId: tc.id || tc.toolCallId || '',
              name: tc.name || tc.toolName || '',
              arguments: tc.arguments || tc.parameters || {},
            }));
            this.emitTranscriptEvent(sessionId, {
              type: 'assistant_message',
              content: event.data?.content || '',
              toolCalls: toolCalls?.length > 0 ? toolCalls : undefined,
              timestamp: new Date().toISOString(),
            });

            // Publish to domain event bus for sub-agent tracking
            if (this.eventBus) {
              this.eventBus.publish({
                eventName: 'assistant.message',
                occurredAt: new Date(),
                payload: {
                  sessionId,
                  content: event.data?.content || '',
                },
              }).catch(() => {});
            }
          } else if (event.type === 'assistant.message_delta') {
            this.emitStreamingEvent(sessionId, {
              type: 'delta',
              messageId: String(event.data?.messageId ?? event.data?.id ?? 'unknown'),
              content: String(event.data?.content ?? ''),
            });
          } else if (event.type === 'assistant.reasoning_delta') {
            this.emitStreamingEvent(sessionId, {
              type: 'reasoning_delta',
              reasoningId: String(event.data?.reasoningId ?? event.data?.id ?? 'unknown'),
              content: String(event.data?.content ?? ''),
            });
          } else if (event.type === 'tool.execution_start') {
            this.emitStreamingEvent(sessionId, {
              type: 'tool_start',
              callId: String(event.data?.toolCallId ?? event.data?.callId ?? 'unknown'),
              name: String(event.data?.toolName ?? event.data?.name ?? 'unknown'),
              args: event.data?.arguments,
            });
          } else if (event.type === 'tool.execution_progress') {
            this.emitStreamingEvent(sessionId, {
              type: 'tool_progress',
              callId: String(event.data?.toolCallId ?? event.data?.callId ?? 'unknown'),
              message: String(event.data?.message ?? ''),
            });
          } else if (event.type === 'tool.execution_complete') {
            this.emitStreamingEvent(sessionId, {
              type: 'tool_complete',
              callId: String(event.data?.toolCallId ?? event.data?.callId ?? 'unknown'),
              name: String(event.data?.toolName ?? event.data?.name ?? 'unknown'),
              success: Boolean(event.data?.success ?? false),
              result: this.extractToolResult(event.data?.result),
            });
          } else if (event.type === 'assistant.reasoning') {
            if (event.data?.content) {
              this.emitStreamingEvent(sessionId, {
                type: 'reasoning',
                content: String(event.data.content),
              });
              this.emitTranscriptEvent(sessionId, {
                type: 'assistant_reasoning',
                content: event.data.content,
                timestamp: new Date().toISOString(),
              });
            }
          } else if (event.type === 'session.idle') {
            this.logger.info('SDK session.idle - session is ready for next message', {
              sessionId,
            });
            // Publish to domain event bus for sub-agent completion tracking
            if (this.eventBus) {
              this.eventBus.publish({
                eventName: 'session.idle',
                occurredAt: new Date(),
                payload: { sessionId },
              }).catch(() => {});
            }
          } else if (event.type === 'session.error') {
            this.logger.error('SDK session.error', new Error(event.data?.message || 'Unknown error'), {
              sessionId,
              errorMessage: event.data?.message,
            });
          } else if (event.type === 'tool.execution') {
            this.logger.info('SDK tool.execution event', {
              sessionId,
              toolName: (event.data)?.tool?.name,
            });
          }
        });
        
        this.sessions.set(sessionId, { session, config });

        this.logger.info('Copilot session created with tools registered at creation', {
          sessionId,
          model: config.model,
          temperature: config.temperature,
          maxTokens: config.maxTokens,
          messageTimeout: config.messageTimeout ?? 180000,
          toolCount: sdkTools.length,
          toolNames: sdkTools.map((t) => t.name),
        });

        span.setAttribute('sessionId', sessionId);
        span.setAttribute('success', true);

        return Result.ok(sessionId);
      } catch (error) {
        const copilotError = this.toCopilotError(error);
        this.logger.error('Failed to create Copilot session', error as Error, {
          model: config.model,
          errorCode: copilotError.code,
        });
        span.setAttribute('success', false);
        span.setAttribute('error', copilotError.message);
        return Result.fail(copilotError);
      }
    });
  }

  /**
   * Resume a previous Copilot session
   */
  async resumeSession(
    sessionId: string,
    config: SessionConfig
  ): Promise<Result<string, CopilotError>> {
    if (this.isBlockedInTests) {
      return Result.fail({
        message: '❌ BLOCKED: Real CopilotClient cannot be used in tests without ALLOW_REAL_SDK=true. Use MockCopilotClient instead.',
        code: 'SDK_BLOCKED_IN_TESTS',
      } as CopilotError);
    }

    return this.tracer.span('CopilotClient.resumeSession', async (span) => {
      span.setAttribute('sessionId', sessionId);
      try {
        await this.ensureSDKLoaded();

        if (!this.isStarted) {
          await this.startWithRetry();
          this.isStarted = true;
        }

        await this.logAvailableSdkTools();

        const sdkTools = config.tools !== undefined
          ? config.tools
          : await this.buildSDKTools(config.toolRegistry);

        const session = await this.retryOperation(async () => {
          return await this.sdkClient!.resumeSession(sessionId, {
            model: config.model,
            systemMessage: config.systemPrompt
              ? { mode: (config.systemPromptMode ?? 'append') as any, content: config.systemPrompt }
              : undefined,
            tools: sdkTools,
            workingDirectory: config.workingDirectory,
            skillDirectories: config.skillDirectories,
            mcpServers: config.mcpServers,
            excludedTools: config.excludedTools,
            infiniteSessions: config.infiniteSessions,
            onPermissionRequest: config.permissionGuard ? this.buildPermissionHandler(config.permissionGuard, config.approvalProvider) : undefined,
          });
        });

        const resumedSessionId = session.sessionId as string;
        session.on((event: any) => {
          this.logger.info('SDK Event', {
            sessionId: resumedSessionId,
            eventType: event.type,
            timestamp: new Date().toISOString(),
          });

          if (event.type === 'assistant.message') {
            this.emitTranscriptEvent(resumedSessionId, {
              type: 'assistant_message',
              content: event.data?.content || '',
              timestamp: new Date().toISOString(),
            });

            if (this.eventBus) {
              this.eventBus.publish({
                eventName: 'assistant.message',
                occurredAt: new Date(),
                payload: {
                  sessionId: resumedSessionId,
                  content: event.data?.content || '',
                },
              }).catch(() => {});
            }
          } else if (event.type === 'assistant.message_delta') {
            this.emitStreamingEvent(resumedSessionId, {
              type: 'delta',
              messageId: String(event.data?.messageId ?? event.data?.id ?? 'unknown'),
              content: String(event.data?.content ?? ''),
            });
          } else if (event.type === 'assistant.reasoning_delta') {
            this.emitStreamingEvent(resumedSessionId, {
              type: 'reasoning_delta',
              reasoningId: String(event.data?.reasoningId ?? event.data?.id ?? 'unknown'),
              content: String(event.data?.content ?? ''),
            });
          } else if (event.type === 'tool.execution_start') {
            this.emitStreamingEvent(resumedSessionId, {
              type: 'tool_start',
              callId: String(event.data?.toolCallId ?? event.data?.callId ?? 'unknown'),
              name: String(event.data?.toolName ?? event.data?.name ?? 'unknown'),
              args: event.data?.arguments,
            });
          } else if (event.type === 'tool.execution_progress') {
            this.emitStreamingEvent(resumedSessionId, {
              type: 'tool_progress',
              callId: String(event.data?.toolCallId ?? event.data?.callId ?? 'unknown'),
              message: String(event.data?.message ?? ''),
            });
          } else if (event.type === 'tool.execution_complete') {
            this.emitStreamingEvent(resumedSessionId, {
              type: 'tool_complete',
              callId: String(event.data?.toolCallId ?? event.data?.callId ?? 'unknown'),
              name: String(event.data?.toolName ?? event.data?.name ?? 'unknown'),
              success: Boolean(event.data?.success ?? false),
              result: this.extractToolResult(event.data?.result),
            });
          } else if (event.type === 'assistant.reasoning') {
            if (event.data?.content) {
              this.emitStreamingEvent(resumedSessionId, {
                type: 'reasoning',
                content: String(event.data.content),
              });
            }
          } else if (event.type === 'session.idle') {
            if (this.eventBus) {
              this.eventBus.publish({
                eventName: 'session.idle',
                occurredAt: new Date(),
                payload: { sessionId: resumedSessionId },
              }).catch(() => {});
            }
          } else if (event.type === 'session.error') {
            this.logger.error('SDK session.error', new Error(event.data?.message || 'Unknown error'), {
              sessionId: resumedSessionId,
              errorMessage: event.data?.message,
            });
          }
        });

        this.sessions.set(resumedSessionId, { session, config });

        this.logger.info('Copilot session resumed', {
          sessionId: resumedSessionId,
          model: config.model,
          toolCount: sdkTools.length,
        });

        span.setAttribute('success', true);
        return Result.ok(resumedSessionId);
      } catch (error) {
        const copilotError = this.toCopilotError(error);
        this.logger.error('Failed to resume Copilot session', error as Error, {
          sessionId,
          errorCode: copilotError.code,
        });
        span.setAttribute('success', false);
        span.setAttribute('error', copilotError.message);
        return Result.fail(copilotError);
      }
    });
  }

  /**
   * Send a message to a Copilot session
   */
  async sendMessage(
    sessionId: string,
    message: Message
  ): Promise<Result<AssistantResponse, CopilotError>> {
    return this.tracer.span('CopilotClient.sendMessage', async (span) => {
      span.setAttribute('sessionId', sessionId);
      span.setAttribute('messageRole', message.role);

      const sessionMetadata = this.sessions.get(sessionId);
      if (!sessionMetadata) {
        const error = new CopilotError('SESSION_NOT_FOUND', `Session not found: ${sessionId}`);
        this.logger.warn('Attempted to send message to non-existent session', {
          sessionId,
        });
        return Result.fail(error);
      }

      const { session, config } = sessionMetadata;
      const timeoutSetting = config.messageTimeout ?? 600000;
      const timeout = timeoutSetting === 0 ? undefined : timeoutSetting;

      try {
        this.logger.info('Sending message to Copilot', {
          sessionId,
          messageLength: message.content.length,
          timeout: timeout ?? 'none',
        });

        const startTime = Date.now();

        // Send message with retry
        const assistantMessage = await this.retryOperation(async () => {
          // Use sendAndWait with timeout to get the complete response
          const response = await session.sendAndWait({
            prompt: message.content,
            ...(timeout !== undefined && { timeout }),
          });
          return response;
        });

        const duration = Date.now() - startTime;

        // Extract response data
        const assistantResponse: AssistantResponse = {
          content: assistantMessage?.data?.content || '',
          toolCalls: this.extractToolCalls(assistantMessage),
          reasoning: assistantMessage?.data?.reasoningText || undefined,
          finishReason: this.determineFinishReason(assistantMessage),
        };

        this.logger.info('Received Copilot response', {
          sessionId,
          duration,
          finishReason: assistantResponse.finishReason,
          hasToolCalls: !!assistantResponse.toolCalls && assistantResponse.toolCalls.length > 0,
          contentLength: assistantResponse.content.length,
        });

        span.setAttribute('success', true);
        span.setAttribute('finishReason', assistantResponse.finishReason);
        span.setAttribute('duration', duration);

        return Result.ok(assistantResponse);
      } catch (error) {
        const copilotError = this.toCopilotError(error);
        this.logger.error('Failed to send message', error as Error, {
          sessionId,
          errorCode: copilotError.code,
        });
        span.setAttribute('success', false);
        span.setAttribute('error', copilotError.message);
        return Result.fail(copilotError);
      }
    });
  }

  /**
   * Abort an in-flight session request
   */
  async abortSession(sessionId: string): Promise<Result<void, CopilotError>> {
    const sessionMetadata = this.sessions.get(sessionId);
    if (!sessionMetadata) {
      const error = new CopilotError('SESSION_NOT_FOUND', `Session not found: ${sessionId}`);
      return Result.fail(error);
    }

    return this.tracer.span('CopilotClient.abortSession', async (span) => {
      try {
        await sessionMetadata.session.abort();
        this.logger.info('Copilot session aborted', { sessionId });
        span.setStatus('ok');
        return Result.ok(undefined);
      } catch (error) {
        const copilotError = this.toCopilotError(error);
        this.logger.error('Failed to abort session', error as Error, {
          sessionId,
          errorCode: copilotError.code,
        });
        span.setStatus('error', copilotError.message);
        return Result.fail(copilotError);
      }
    });
  }

  /**
   * Close a Copilot session
   */
  async closeSession(sessionId: string): Promise<Result<void, CopilotError>> {
    const sessionMetadata = this.sessions.get(sessionId);
    if (!sessionMetadata) {
      const error = new CopilotError('SESSION_NOT_FOUND', `Session not found: ${sessionId}`);
      return Result.fail(error);
    }

    try {
      await sessionMetadata.session.destroy();
      this.sessions.delete(sessionId);

      this.logger.info('Copilot session closed', { sessionId });

      return Result.ok(undefined);
    } catch (error) {
      const copilotError = this.toCopilotError(error);
      this.logger.error('Failed to close session', error as Error, {
        sessionId,
        errorCode: copilotError.code,
      });
      return Result.fail(copilotError);
    }
  }

  /**
   * Clone a session's persisted state and resume it as a new session.
   * 
   * 1. Copy ~/.copilot/session-state/{sourceId}/ → ~/.copilot/session-state/{newId}/
   * 2. Update workspace.yaml with new ID
   * 3. Resume via SDK's resumeSession()
   * 
   * The cloned conversation prefix is byte-identical → KV cache hit.
   */
  async cloneSession(
    sourceSessionId: string,
    config: SessionConfig
  ): Promise<Result<string, CopilotError>> {
    if (this.isBlockedInTests) {
      return Result.fail({
        message: '❌ BLOCKED: Real CopilotClient cannot be used in tests without ALLOW_REAL_SDK=true.',
        code: 'SDK_BLOCKED_IN_TESTS',
      } as CopilotError);
    }

    return this.tracer.span('CopilotClient.cloneSession', async (span) => {
      span.setAttribute('sourceSessionId', sourceSessionId);

      try {
        await this.ensureSDKLoaded();

        if (!this.isStarted) {
          await this.startWithRetry();
          this.isStarted = true;
        }

        await this.logAvailableSdkTools();

        const { randomUUID } = await import('crypto');
        const { promises: fs } = await import('fs');
        const path = await import('path');
        const os = await import('os');

        const newSessionId = randomUUID();
        const stateDir = path.join(os.homedir(), '.copilot', 'session-state');
        const sourceDir = path.join(stateDir, sourceSessionId);
        const destDir = path.join(stateDir, newSessionId);

        // Verify source exists
        try {
          await fs.access(sourceDir);
        } catch {
          return Result.fail({
            message: `Source session state not found: ${sourceSessionId}`,
            code: 'SESSION_NOT_FOUND',
          } as CopilotError);
        }

        // Deep copy the directory
        await this.copyDir(sourceDir, destDir);

        // Update workspace.yaml with new session ID
        const workspaceFile = path.join(destDir, 'workspace.yaml');
        try {
          let yaml = await fs.readFile(workspaceFile, 'utf-8');
          yaml = yaml.replace(
            /^id:\s*.+$/m,
            `id: ${newSessionId}`
          );
          await fs.writeFile(workspaceFile, yaml, 'utf-8');
        } catch {
          this.logger.warn('Could not update workspace.yaml in cloned session', { newSessionId });
        }

        // Update session.start event in events.jsonl to use new ID
        const eventsFile = path.join(destDir, 'events.jsonl');
        try {
          const events = await fs.readFile(eventsFile, 'utf-8');
          // Only replace in the first line (session.start event)
          const lines = events.split('\n');
          if (lines[0] && lines[0].includes(sourceSessionId)) {
            lines[0] = lines[0].replace(sourceSessionId, newSessionId);
          }
          await fs.writeFile(eventsFile, lines.join('\n'), 'utf-8');
        } catch {
          this.logger.warn('Could not update events.jsonl in cloned session', { newSessionId });
        }

        // Build SDK tools
        const sdkTools = await this.buildSDKTools(config.toolRegistry);

        // Resume the cloned session
        const session = await this.retryOperation(async () => {
          return await this.sdkClient!.resumeSession(newSessionId, {
            model: config.model,
            systemMessage: config.systemPrompt
              ? { mode: (config.systemPromptMode ?? 'append'), content: config.systemPrompt }
              : undefined,
            tools: sdkTools,
            workingDirectory: config.workingDirectory,
            skillDirectories: config.skillDirectories,
            mcpServers: config.mcpServers,
            excludedTools: config.excludedTools,
            infiniteSessions: config.infiniteSessions,
            onPermissionRequest: config.permissionGuard ? this.buildPermissionHandler(config.permissionGuard, config.approvalProvider) : undefined,
          });
        });

        // Set up event handlers (same as createSession)
        const sessionId = session.sessionId;
        session.on((event: any) => {
          this.logger.info('SDK Event', {
            sessionId,
            eventType: event.type,
            timestamp: new Date().toISOString(),
          });

          if (event.type === 'assistant.message') {
            if (this.eventBus) {
              this.eventBus.publish({
                eventName: 'assistant.message',
                occurredAt: new Date(),
                payload: {
                  sessionId,
                  content: event.data?.content || '',
                },
              }).catch(() => {});
            }
          } else if (event.type === 'assistant.message_delta') {
            this.emitStreamingEvent(sessionId, {
              type: 'delta',
              messageId: String(event.data?.messageId ?? event.data?.id ?? 'unknown'),
              content: String(event.data?.content ?? ''),
            });
          } else if (event.type === 'assistant.reasoning_delta') {
            this.emitStreamingEvent(sessionId, {
              type: 'reasoning_delta',
              reasoningId: String(event.data?.reasoningId ?? event.data?.id ?? 'unknown'),
              content: String(event.data?.content ?? ''),
            });
          } else if (event.type === 'tool.execution_start') {
            this.emitStreamingEvent(sessionId, {
              type: 'tool_start',
              callId: String(event.data?.toolCallId ?? event.data?.callId ?? 'unknown'),
              name: String(event.data?.toolName ?? event.data?.name ?? 'unknown'),
              args: event.data?.arguments,
            });
          } else if (event.type === 'tool.execution_progress') {
            this.emitStreamingEvent(sessionId, {
              type: 'tool_progress',
              callId: String(event.data?.toolCallId ?? event.data?.callId ?? 'unknown'),
              message: String(event.data?.message ?? ''),
            });
          } else if (event.type === 'tool.execution_complete') {
            this.emitStreamingEvent(sessionId, {
              type: 'tool_complete',
              callId: String(event.data?.toolCallId ?? event.data?.callId ?? 'unknown'),
              name: String(event.data?.toolName ?? event.data?.name ?? 'unknown'),
              success: Boolean(event.data?.success ?? false),
              result: this.extractToolResult(event.data?.result),
            });
          } else if (event.type === 'assistant.reasoning') {
            if (event.data?.content) {
              this.emitStreamingEvent(sessionId, {
                type: 'reasoning',
                content: String(event.data.content),
              });
            }
          } else if (event.type === 'session.idle' && this.eventBus) {
            this.eventBus.publish({
              eventName: 'session.idle',
              occurredAt: new Date(),
              payload: { sessionId },
            }).catch(() => {});
          }
        });

        this.sessions.set(sessionId, { session, config });

        this.logger.info('Session cloned and resumed', {
          sourceSessionId,
          newSessionId: sessionId,
          model: config.model,
        });

        span.setAttribute('newSessionId', sessionId);
        span.setAttribute('success', true);

        return Result.ok(sessionId);
      } catch (error) {
        const copilotError = this.toCopilotError(error);
        this.logger.error('Failed to clone session', error as Error, {
          sourceSessionId,
        });
        span.setStatus('error', copilotError.message);
        return Result.fail(copilotError);
      }
    });
  }

  /**
   * Get the full message history from a session.
   * 
   * Retrieves all messages (user, assistant, system) from the SDK's session.
   * Used by fork/summary mode to get parent context for summarization.
   * 
   * @param sessionId - Session ID to retrieve messages from
   * @returns Result containing array of messages on success
   */
  async getMessages(sessionId: string): Promise<Result<Message[], CopilotError>> {
    const sessionMetadata = this.sessions.get(sessionId);
    if (!sessionMetadata) {
      const error = new CopilotError('SESSION_NOT_FOUND', `Session not found: ${sessionId}`);
      return Result.fail(error);
    }

    return this.tracer.span('CopilotClient.getMessages', async (span) => {
      span.setAttribute('sessionId', sessionId);

      try {
        const session = sessionMetadata.session;
        
        // Call SDK's getMessages() method
        const sdkMessages = await this.retryOperation(async () => {
          return await session.getMessages();
        });

        // Convert SDK messages to our Message interface
        // Note: SDK getMessages() returns raw session events, not conversation messages.
        // The ForkableSession uses an in-memory provider instead. This is kept as fallback.
        const messages: Message[] = sdkMessages
          .filter((msg: any) => msg.role && msg.content != null)
          .map((msg: any) => ({
            role: msg.role as 'user' | 'assistant' | 'system',
            content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content),
          }));

        this.logger.info('Retrieved session messages', {
          sessionId,
          messageCount: messages.length,
        });

        span.setAttribute('messageCount', messages.length);
        span.setAttribute('success', true);
        span.setStatus('ok');

        return Result.ok(messages);
      } catch (error) {
        const copilotError = this.toCopilotError(error);
        this.logger.error('Failed to get messages', error as Error, {
          sessionId,
          errorCode: copilotError.code,
        });
        span.setAttribute('success', false);
        span.setAttribute('error', copilotError.message);
        span.setStatus('error', copilotError.message);
        return Result.fail(copilotError);
      }
    });
  }

  /**
   * Recursively copy a directory
   */
  private async copyDir(src: string, dest: string): Promise<void> {
    const { promises: fs } = await import('fs');
    const path = await import('path');

    await fs.mkdir(dest, { recursive: true });
    const entries = await fs.readdir(src, { withFileTypes: true });

    for (const entry of entries) {
      const srcPath = path.join(src, entry.name);
      const destPath = path.join(dest, entry.name);

      if (entry.isDirectory()) {
        await this.copyDir(srcPath, destPath);
      } else {
        await fs.copyFile(srcPath, destPath);
      }
    }
  }

  /**
   * Start the SDK client with retry
   */
  private async startWithRetry(): Promise<void> {
    if (!this.sdkClient) {
      throw new Error('SDK not loaded - call ensureSDKLoaded() first');
    }
    
    await this.retryOperation(async () => {
      await this.sdkClient!.start();
    });
    this.logger.info('Copilot SDK client started');
  }

  /**
   * Retry an operation with exponential backoff
   */
  private async retryOperation<T>(
    operation: () => Promise<T>,
    attempt = 0
  ): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      // Check if error is retryable
      if (!this.isRetryableError(error) || attempt >= MAX_RETRIES) {
        throw error;
      }

      const delay = RETRY_DELAYS_MS[attempt] || RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1];
      this.logger.warn(`Retrying operation after ${delay}ms (attempt ${attempt + 1}/${MAX_RETRIES})`, {
        error: error instanceof Error ? error.message : String(error),
      });

      // Wait with exponential backoff
      await new Promise((resolve) => setTimeout(resolve, delay));

      // Retry
      return this.retryOperation(operation, attempt + 1);
    }
  }

  /**
   * Determine if an error is retryable (transient)
   */
  private isRetryableError(error: unknown): boolean {
    if (!(error instanceof Error)) {
      return false;
    }

    const message = error.message.toLowerCase();

    // Network errors are retryable
    if (message.includes('network') || message.includes('timeout') || message.includes('econnrefused')) {
      return true;
    }

    // Temporary failures
    if (message.includes('temporary') || message.includes('unavailable')) {
      return true;
    }

    // Check for status codes if available
    const statusCode = (error as any).statusCode || (error as any).status;
    if (statusCode) {
      // 5xx errors are retryable, 4xx are not (except 429)
      if (statusCode === 429 || (statusCode >= 500 && statusCode < 600)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Extract tool calls from assistant message
   */
  private extractToolCalls(message: any): ToolCall[] | undefined {
    // SDK may provide tool calls in different formats
    // This is a simplified extraction - adjust based on actual SDK response
    if (!message?.data?.toolCalls) {
      return undefined;
    }

    const toolCalls = message.data.toolCalls;
    if (!Array.isArray(toolCalls) || toolCalls.length === 0) {
      return undefined;
    }

    return toolCalls.map((tc: any) => ({
      id: tc.id || tc.toolCallId || '',
      name: tc.name || tc.toolName || '',
      parameters: tc.arguments || tc.parameters || {},
    }));
  }

  /**
   * Build SDK permission handler routed through PermissionGuard + approval provider.
   */
  private buildPermissionHandler(
    permissionGuard: IPermissionGuard,
    approvalProvider?: IUserApprovalProvider
  ): (request: SDKPermissionRequest, invocation: { sessionId: string }) => Promise<PermissionRequestResult> {
    return async (request: SDKPermissionRequest, invocation: { sessionId: string }) => {
      const decision = await permissionGuard.evaluateSDKRequest(request);

      if (decision.action === 'allow') {
        this.logger.debug('Permission guard: allowed', { kind: request.kind, reason: decision.reason });
        // Surface auto-allow decision to the web UI so it can annotate the tool card
        this.emitStreamingEvent(invocation.sessionId, {
          type: 'tool_permission',
          action: 'allowed',
          reason: decision.reason,
          kind: request.kind,
        });
        return { kind: 'approved' };
      }

      if (decision.action === 'block') {
        // Surface auto-block decision to the web UI
        this.emitStreamingEvent(invocation.sessionId, {
          type: 'tool_permission',
          action: 'blocked',
          reason: decision.reason,
          kind: request.kind,
        });
        return {
          kind: 'denied-by-rules',
          rules: [{ reason: decision.reason }],
        };
      }

      if (!approvalProvider) {
        return {
          kind: 'denied-no-approval-rule-and-could-not-request-from-user',
        };
      }

      const approvalDetails = this.buildApprovalDetails(request);
      const approved = await approvalProvider.requestApproval({
        command: approvalDetails.command,
        args: approvalDetails.args,
        reason: decision.reason,
        kind: request.kind,
      });

      return approved
        ? { kind: 'approved' }
        : { kind: 'denied-interactively-by-user' };
    };
  }

  private buildApprovalDetails(request: SDKPermissionRequest): { command: string; args: string[] } {
    switch (request.kind) {
      case 'shell': {
        const commandLine = typeof request.command === 'string' ? request.command : '';
        if (commandLine) {
          const parsed = parseCommandLine(commandLine);
          if (parsed.command) {
            return { command: parsed.command, args: parsed.args };
          }
          return { command: 'shell', args: [commandLine] };
        }
        return { command: 'shell', args: [] };
      }
      case 'read': {
        const pathValue = typeof request.path === 'string' ? request.path : '';
        return { command: 'read', args: pathValue ? [pathValue] : [] };
      }
      case 'write': {
        const pathValue = typeof request.path === 'string' ? request.path : '';
        return { command: 'write', args: pathValue ? [pathValue] : [] };
      }
      case 'url': {
        const urlValue = typeof request.url === 'string' ? request.url : '';
        return { command: 'url', args: urlValue ? [urlValue] : [] };
      }
      case 'mcp': {
        const serverName = typeof request.serverName === 'string' ? request.serverName : 'unknown';
        const toolName = typeof request.toolName === 'string' ? request.toolName : undefined;
        const args = toolName ? [serverName, toolName] : [serverName];
        return { command: 'mcp', args };
      }
      default:
        return { command: request.kind, args: [] };
    }
  }

  /**
   * Determine finish reason from message
   */
  private determineFinishReason(message: any): 'stop' | 'length' | 'tool_calls' {
    if (!message) {
      return 'stop';
    }

    // Check if there are tool calls
    const toolCalls = this.extractToolCalls(message);
    if (toolCalls && toolCalls.length > 0) {
      return 'tool_calls';
    }

    // Check for explicit finish reason
    if (message.finishReason) {
      const reason = message.finishReason.toLowerCase();
      if (reason.includes('length') || reason.includes('max_tokens')) {
        return 'length';
      }
      if (reason.includes('tool')) {
        return 'tool_calls';
      }
    }

    // Default to stop
    return 'stop';
  }

  /**
   * Convert SDK errors to CopilotError
   */
  private toCopilotError(error: unknown): CopilotError {
    if (error instanceof Error) {
      // Extract status code if available
      const statusCode = (error as any).statusCode || (error as any).status;

      // Determine error code
      let code = 'SDK_ERROR';
      if (statusCode === 429) {
        code = 'RATE_LIMIT';
      } else if (statusCode === 401 || statusCode === 403) {
        code = 'AUTH_ERROR';
      } else if (this.isRetryableError(error)) {
        code = 'TRANSIENT_ERROR';
      }

      return new CopilotError(code, error.message, statusCode);
    }

    // Unknown error type
    return new CopilotError('UNKNOWN_ERROR', String(error));
  }

  /**
   * Build SDK tools from IToolRegistry
   * Converts our domain tools to SDK Tool format with handlers
   */
  private async buildSDKTools(toolRegistry?: IToolRegistry): Promise<SDKTool[]> {
    if (!toolRegistry) {
      return [];
    }
    const listResult = await toolRegistry.list();
    
    if (listResult.isFailure()) {
      this.logger.error('Failed to list tools from registry', listResult.getError());
      return [];
    }

    const registeredTools = listResult.getValue();
    
    return registeredTools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: this.convertParametersToJSONSchema(tool.schema),
      handler: async (args: unknown, invocation: SDKToolInvocation) => {
        // Wrap with tracing
        return await this.tracer.span(`tool.${tool.name}`, async (span) => {
          span.setAttribute('tool.name', tool.name);
          span.setAttribute('tool.sessionId', invocation.sessionId);
          span.setAttribute('tool.callId', invocation.toolCallId);

          const startTime = Date.now();

          try {
            this.logger.info('Executing tool', {
              toolName: tool.name,
              toolCallId: invocation.toolCallId,
              args,
            });

            // Emit tool_start transcript event
            this.emitTranscriptEvent(invocation.sessionId, {
              type: 'tool_start',
              toolCallId: invocation.toolCallId,
              toolName: tool.name,
              arguments: args,
              timestamp: new Date().toISOString(),
            });

            // Publish tool start event for progress tracking
            this.eventBus?.publish({
              type: 'tool.execution_start',
              payload: {
                sessionId: invocation.sessionId,
                toolName: tool.name,
                toolCallId: invocation.toolCallId,
                args,
              },
              timestamp: new Date(),
            } as any).catch(() => {});

            // Execute via tool's execute method
            const result = await tool.execute(args);

            const duration = Date.now() - startTime;

            // Publish tool complete event for progress tracking
            this.eventBus?.publish({
              type: 'tool.execution_complete',
              payload: {
                sessionId: invocation.sessionId,
                toolName: tool.name,
                toolCallId: invocation.toolCallId,
                duration,
                success: result.isSuccess(),
              },
              timestamp: new Date(),
            } as any).catch(() => {});

            if (result.isFailure()) {
              const error = result.getError();
              this.logger.error('Tool execution failed', error, {
                toolName: tool.name,
                toolCallId: invocation.toolCallId,
                duration,
              });

              // Emit tool_complete transcript event (failure)
              this.emitTranscriptEvent(invocation.sessionId, {
                type: 'tool_complete',
                toolCallId: invocation.toolCallId,
                success: false,
                result: `Error: ${error.message}`,
                timestamp: new Date().toISOString(),
              });
              span.setAttribute('tool.success', false);
              span.setAttribute('tool.error', error.message);
              span.setAttribute('tool.duration', duration);
              
              // Return error result to agent
              return {
                textResultForLlm: `Error: ${error.message}`,
                resultType: 'failure',
                error: error.message,
              };
            }

            const toolResult = result.getValue();
            span.setAttribute('tool.success', true);
            span.setAttribute('tool.duration', duration);

            this.logger.info('Tool execution completed', {
              toolName: tool.name,
              toolCallId: invocation.toolCallId,
              duration,
              success: toolResult.isSuccess(),
            });

            // Emit tool_complete transcript event (success)
            const resultText = toolResult.isSuccess()
              ? (typeof toolResult.getData() === 'string' ? toolResult.getData() as string : JSON.stringify(toolResult.getData()))
              : `Tool error: ${toolResult.getError().message}`;
            this.emitTranscriptEvent(invocation.sessionId, {
              type: 'tool_complete',
              toolCallId: invocation.toolCallId,
              success: toolResult.isSuccess(),
              result: resultText,
              timestamp: new Date().toISOString(),
            });

            // Return success result to agent
            // Convert our ToolResult to SDK format
            if (toolResult.isSuccess()) {
              const data = toolResult.getData();
              return {
                textResultForLlm: typeof data === 'string' ? data : JSON.stringify(data),
                resultType: 'success',
              };
            } else {
              const error = toolResult.getError();
              return {
                textResultForLlm: `Tool error: ${error.message}`,
                resultType: 'failure',
                error: error.message,
              };
            }
          } catch (error) {
            const duration = Date.now() - startTime;
            this.logger.error('Tool execution threw exception', error as Error, {
              toolName: tool.name,
              toolCallId: invocation.toolCallId,
              duration,
            });
            span.setAttribute('tool.success', false);
            span.setAttribute('tool.error', (error as Error).message);
            span.setAttribute('tool.duration', duration);
            
            // Return error to agent
            return {
              textResultForLlm: `Exception: ${(error as Error).message}`,
              resultType: 'failure',
              error: (error as Error).message,
            };
          }
        });
      },
    }));
  }

  /**
   * Convert our parameter schema (JSON Schema) to SDK format
   * SDK accepts either Zod schemas or JSON Schema objects
   */
  private convertParametersToJSONSchema(schema: any): Record<string, unknown> {
    // Our tools already use JSON Schema format, so return as-is
    // If schema has type and properties, it's valid JSON Schema
    if (schema && typeof schema === 'object' && schema.type && schema.properties) {
      return schema;
    }

    // If empty/undefined, return empty object schema
    if (!schema) {
      return {
        type: 'object',
        properties: {},
        required: [],
      };
    }

    // Otherwise, assume properties-only format and wrap it
    return {
      type: 'object',
      properties: schema,
      required: Object.keys(schema).filter((k) => schema[k]?.required || false),
    };
  }

  /**
   * Extract a displayable string from a tool result value.
   * The SDK handler returns { textResultForLlm, resultType } but event.data.result
   * may carry that object directly, causing String() to produce '[object Object]'.
   */
  private extractToolResult(result: unknown): string | undefined {
    if (!result) return undefined;
    if (typeof result === 'string') return result;
    if (typeof result === 'object' && result !== null) {
      const obj = result as Record<string, unknown>;
      if (typeof obj.textResultForLlm === 'string') return obj.textResultForLlm;
      return JSON.stringify(result);
    }
    return String(result);
  }

  /**
   * Cleanup all sessions (useful for graceful shutdown)
   */
  async cleanup(): Promise<void> {
    const sessionIds = Array.from(this.sessions.keys());
    this.logger.info(`Cleaning up ${sessionIds.length} Copilot sessions`);

    for (const sessionId of sessionIds) {
      try {
        await this.closeSession(sessionId);
      } catch (error) {
        this.logger.warn('Error closing session during cleanup', {
          sessionId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    if (this.isStarted && this.sdkClient) {
      try {
        await this.sdkClient.stop();
        this.isStarted = false;
        this.logger.info('Copilot SDK client stopped');
      } catch (error) {
        this.logger.error('Error stopping SDK client', error as Error);
      }
    }
  }
}
