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
import { Result } from '../../core/types/Result.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';

/**
 * SDK types (loaded dynamically)
 */
type SDKClient = any; // Will be properly typed after dynamic import
type SDKSession = any;

/**
 * Retry configuration
 */
const MAX_RETRIES = 3;
const RETRY_DELAYS_MS = [1000, 2000, 4000]; // Exponential backoff: 1s, 2s, 4s

/**
 * CopilotClient implementation using @github/copilot-sdk
 * SDK is loaded dynamically to handle ES module/CommonJS interop
 */
export class CopilotClient implements ICopilotClient {
  private sdkClient: SDKClient | null = null;
  private SDKClientClass: any = null;
  private sessions = new Map<string, SDKSession>();
  private isStarted = false;
  private sdkLoadPromise: Promise<void> | null = null;

  constructor(
    private readonly logger: ILogger,
    private readonly tracer: ITracer,
    sdkClient?: SDKClient // Allow injection for testing
  ) {
    if (sdkClient) {
      // Test mode: use provided mock
      this.sdkClient = sdkClient;
      this.SDKClientClass = sdkClient.constructor;
    }
    // Otherwise, SDK will be loaded dynamically on first use
  }

  /**
   * Dynamically load the Copilot SDK (ES module)
   * Uses dynamic import() for CommonJS/ESM interop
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
        throw new Error(`Failed to load @github/copilot-sdk: ${(error as Error).message}`);
      }
    })();

    return this.sdkLoadPromise;
  }

  /**
   * Create a new Copilot session
   */
  async createSession(config: SessionConfig): Promise<Result<string, CopilotError>> {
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

        // Create session with retry
        const session = await this.retryOperation(async () => {
          return await this.sdkClient!.createSession({
            model: config.model,
            // Note: SDK uses systemMessage config structure
            systemMessage: config.systemPrompt
              ? { mode: 'append', content: config.systemPrompt }
              : undefined,
            // Tools would be passed here if supported in config
          });
        });

        const sessionId = session.sessionId;
        this.sessions.set(sessionId, session);

        this.logger.info('Copilot session created', {
          sessionId,
          model: config.model,
          temperature: config.temperature,
          maxTokens: config.maxTokens,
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
   * Send a message to a Copilot session
   */
  async sendMessage(
    sessionId: string,
    message: Message
  ): Promise<Result<AssistantResponse, CopilotError>> {
    return this.tracer.span('CopilotClient.sendMessage', async (span) => {
      span.setAttribute('sessionId', sessionId);
      span.setAttribute('messageRole', message.role);

      const session = this.sessions.get(sessionId);
      if (!session) {
        const error = new CopilotError('SESSION_NOT_FOUND', `Session not found: ${sessionId}`);
        this.logger.warn('Attempted to send message to non-existent session', {
          sessionId,
        });
        return Result.fail(error);
      }

      try {
        // Send message with retry
        const assistantMessage = await this.retryOperation(async () => {
          // Use sendAndWait to get the complete response
          const response = await session.sendAndWait({
            prompt: message.content,
          });
          return response;
        });

        // Extract response data
        const assistantResponse: AssistantResponse = {
          content: assistantMessage?.data?.content || '',
          toolCalls: this.extractToolCalls(assistantMessage),
          finishReason: this.determineFinishReason(assistantMessage),
        };

        this.logger.debug('Received Copilot response', {
          sessionId,
          finishReason: assistantResponse.finishReason,
          hasToolCalls: !!assistantResponse.toolCalls && assistantResponse.toolCalls.length > 0,
          contentLength: assistantResponse.content.length,
        });

        span.setAttribute('success', true);
        span.setAttribute('finishReason', assistantResponse.finishReason);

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
   * Close a Copilot session
   */
  async closeSession(sessionId: string): Promise<Result<void, CopilotError>> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      const error = new CopilotError('SESSION_NOT_FOUND', `Session not found: ${sessionId}`);
      return Result.fail(error);
    }

    try {
      await session.destroy();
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
    if (!message || !message.data || !message.data.toolCalls) {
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
