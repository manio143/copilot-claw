/**
 * Smart compaction session wrapper
 * 
 * Wraps Copilot SDK sessions with infinite session support and event integration.
 * Publishes compaction events to the Phase 0 event bus for downstream consumers.
 */

import { ICopilotClient } from '../domain/interfaces/ICopilotClient.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { IEventBus } from '../../core/interfaces/IEventBus.js';
import { SessionConfig, SessionEvent } from './types.js';
import {
  CompactionStartedEvent,
  CompactionCompleteEvent,
  SessionCreatedEvent,
} from './events.js';
import { Result } from '../../core/types/Result.js';
import { CopilotError } from '../domain/interfaces/ICopilotClient.js';

/**
 * SmartCompactionSession class
 * 
 * Manages Copilot sessions with automatic context compaction.
 * Integrates with Phase 0 infrastructure (tracing, events).
 * 
 * @example
 * ```typescript
 * const session = new SmartCompactionSession(client, tracer, eventBus);
 * 
 * const result = await session.createSession({
 *   model: 'gpt-5',
 *   infiniteSessions: true,
 *   systemPrompt: 'You are a helpful assistant'
 * });
 * 
 * if (result.isSuccess()) {
 *   console.log('Session created:', result.getValue());
 * }
 * ```
 */
export class SmartCompactionSession {
  /**
   * Map of session IDs to their event handlers
   * Used for cleanup when sessions are closed
   */
  private sessionEventHandlers = new Map<string, Array<(event: SessionEvent) => void>>();

  /**
   * Map of compaction start times for duration tracking
   */
  private compactionStartTimes = new Map<string, number>();

  constructor(
    private readonly client: ICopilotClient,
    private readonly tracer: ITracer,
    private readonly eventBus: IEventBus
  ) {}

  /**
   * Create a new session with smart compaction enabled
   * 
   * @param config - Session configuration
   * @returns Result containing session ID on success, or error on failure
   */
  async createSession(config: SessionConfig): Promise<Result<string, CopilotError>> {
    return this.tracer.span('context.session.create', async (span) => {
      span.setAttribute('model', config.model);
      span.setAttribute('infiniteSessions', config.infiniteSessions ?? true);
      span.setAttribute('hasSystemPrompt', !!config.systemPrompt);

      // Ensure infinite sessions are enabled (default: true)
      const sessionConfig = {
        ...config,
        infiniteSessions: config.infiniteSessions ?? true,
      };

      // Create the underlying session
      const result = await this.client.createSession({
        model: sessionConfig.model,
        temperature: sessionConfig.temperature,
        maxTokens: sessionConfig.maxTokens,
        systemPrompt: sessionConfig.systemPrompt,
      });

      if (result.isFailure()) {
        span.setStatus('error', result.getError().message);
        return result;
      }

      const sessionId = result.getValue();
      span.setAttribute('sessionId', sessionId);

      // Register event handlers for this session
      await this.registerEventHandlers(sessionId);

      // Publish session created event
      await this.eventBus.publish(
        new SessionCreatedEvent(
          sessionId,
          sessionConfig.model,
          sessionConfig.infiniteSessions
        )
      );

      span.setStatus('ok');
      return Result.ok(sessionId);
    });
  }

  /**
   * Register event handlers for SDK compaction events
   * 
   * Note: The current CopilotClient implementation doesn't expose SDK session objects
   * directly, so this method prepares the infrastructure for when SDK events are available.
   * In a full implementation, we would subscribe to SDK session events here.
   * 
   * @param sessionId - Session ID to register handlers for
   */
  private async registerEventHandlers(sessionId: string): Promise<void> {
    const handlers: Array<(event: SessionEvent) => void> = [];

    // Handler for compaction start events
    const onCompactionStart = async (event: SessionEvent): Promise<void> => {
      await this.onCompactionStart(event);
    };

    // Handler for compaction complete events
    const onCompactionComplete = async (event: SessionEvent): Promise<void> => {
      await this.onCompactionComplete(event);
    };

    handlers.push(onCompactionStart);
    handlers.push(onCompactionComplete);

    this.sessionEventHandlers.set(sessionId, handlers);

    // In a full implementation with SDK event access, we would:
    // 1. Get the SDK session object
    // 2. Subscribe to its 'compaction-started' and 'compaction-complete' events
    // 3. Wire up the handlers
    //
    // Example (pseudo-code):
    // const sdkSession = this.client.getSDKSession(sessionId);
    // sdkSession.on('compaction-started', onCompactionStart);
    // sdkSession.on('compaction-complete', onCompactionComplete);
  }

  /**
   * Handle compaction start event from SDK
   * 
   * @param event - Session event from SDK
   */
  private async onCompactionStart(event: SessionEvent): Promise<void> {
    await this.tracer.span('context.compaction.started', async (span) => {
      span.setAttribute('sessionId', event.sessionId);
      span.setAttribute('timestamp', event.timestamp.toISOString());

      // Record start time for duration tracking
      this.compactionStartTimes.set(event.sessionId, Date.now());

      // Extract message count if available
      const messageCount = event.data?.messageCount as number | undefined;
      if (messageCount) {
        span.setAttribute('messageCount', messageCount);
      }

      // Publish to Phase 0 event bus
      await this.eventBus.publish(
        new CompactionStartedEvent(
          event.sessionId,
          messageCount,
          'sdk-triggered'
        )
      );

      span.setStatus('ok');
    });
  }

  /**
   * Handle compaction complete event from SDK
   * 
   * @param event - Session event from SDK
   */
  private async onCompactionComplete(event: SessionEvent): Promise<void> {
    await this.tracer.span('context.compaction.complete', async (span) => {
      span.setAttribute('sessionId', event.sessionId);
      span.setAttribute('timestamp', event.timestamp.toISOString());

      // Calculate duration if start time was recorded
      const startTime = this.compactionStartTimes.get(event.sessionId);
      let durationMs: number | undefined;
      if (startTime) {
        durationMs = Date.now() - startTime;
        span.setAttribute('durationMs', durationMs);
        this.compactionStartTimes.delete(event.sessionId);
      }

      // Extract remaining message count if available
      const remainingMessages = event.data?.remainingMessages as number | undefined;
      if (remainingMessages) {
        span.setAttribute('remainingMessages', remainingMessages);
      }

      // Publish to Phase 0 event bus
      await this.eventBus.publish(
        new CompactionCompleteEvent(
          event.sessionId,
          remainingMessages,
          durationMs
        )
      );

      span.setStatus('ok');
    });
  }

  /**
   * Close a session and cleanup event handlers
   * 
   * @param sessionId - Session ID to close
   * @returns Result indicating success or failure
   */
  async closeSession(sessionId: string): Promise<Result<void, CopilotError>> {
    return this.tracer.span('context.session.close', async (span) => {
      span.setAttribute('sessionId', sessionId);

      // Cleanup event handlers
      this.sessionEventHandlers.delete(sessionId);
      this.compactionStartTimes.delete(sessionId);

      // Close the underlying session
      const result = await this.client.closeSession(sessionId);

      if (result.isFailure()) {
        span.setStatus('error', result.getError().message);
        return result;
      }

      span.setStatus('ok');
      return Result.ok(undefined);
    });
  }

  /**
   * Cleanup all sessions
   * Should be called during graceful shutdown
   */
  async cleanup(): Promise<void> {
    const sessionIds = Array.from(this.sessionEventHandlers.keys());

    for (const sessionId of sessionIds) {
      try {
        await this.closeSession(sessionId);
      } catch (error) {
        // Log but continue cleanup
        console.warn(`Error closing session ${sessionId} during cleanup:`, error);
      }
    }
  }
}
