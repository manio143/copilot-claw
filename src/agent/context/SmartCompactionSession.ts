/**
 * Smart compaction session wrapper
 * 
 * Wraps Copilot SDK sessions with infinite session support and event integration.
 * Publishes compaction events to the Phase 0 event bus for downstream consumers.
 */

import { ICopilotClient } from '../domain/interfaces/ICopilotClient.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { IEventBus } from '../../core/interfaces/IEventBus.js';
import { SessionConfig, SessionEvent, Message, CompactionResult } from './types.js';
import {
  CompactionStartedEvent,
  CompactionCompleteEvent,
  CompactionTriggeredEvent,
  SessionCreatedEvent,
} from './events.js';
import { Result } from '../../core/types/Result.js';
import { CopilotError } from '../domain/interfaces/ICopilotClient.js';
import { ModelSelector } from '../model-selection/ModelSelector.js';
import { TaskType } from '../model-selection/types.js';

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
    private readonly eventBus: IEventBus,
    private readonly modelSelector?: ModelSelector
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
      span.setAttribute('infiniteSessions', config.infiniteSessions?.enabled ?? true);
      span.setAttribute('hasSystemPrompt', !!config.systemPrompt);

      // Ensure infinite sessions are enabled (default: true)
      const sessionConfig = {
        ...config,
        infiniteSessions: config.infiniteSessions ?? { enabled: true },
      };

      // Create the underlying session
      const result = await this.client.createSession({
        model: sessionConfig.model,
        temperature: sessionConfig.temperature,
        maxTokens: sessionConfig.maxTokens,
        systemPrompt: sessionConfig.systemPrompt,
        workingDirectory: sessionConfig.workingDirectory,
        skillDirectories: sessionConfig.skillDirectories,
        mcpServers: sessionConfig.mcpServers,
        excludedTools: sessionConfig.excludedTools,
        infiniteSessions: sessionConfig.infiniteSessions,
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
          sessionConfig.infiniteSessions?.enabled ?? true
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
   * Clone a session's persisted state and resume it as a new session.
   * Delegates to ICopilotClient.cloneSession().
   */
  async cloneSession(
    sourceSessionId: string,
    config: SessionConfig
  ): Promise<Result<string, CopilotError>> {
    return this.client.cloneSession(sourceSessionId, config);
  }

  /**
   * Manually trigger compaction for a session
   * 
   * This method:
   * 1. Generates a summary of the conversation history
   * 2. Creates a new session with the summary as context
   * 3. Publishes CompactionTriggeredEvent
   * 4. Returns compaction result with statistics
   * 
   * @param sessionId - Session ID to compact
   * @param messages - Conversation history to compact
   * @param retainRecent - Number of recent messages to retain (default: 5)
   * @returns Result containing compaction result or error
   */
  async compactManually(
    sessionId: string,
    messages: Message[],
    retainRecent: number = 5
  ): Promise<Result<CompactionResult, CopilotError>> {
    return this.tracer.span('context.compaction.manual', async (span) => {
      span.setAttribute('sessionId', sessionId);
      span.setAttribute('messageCount', messages.length);
      span.setAttribute('retainRecent', retainRecent);

      try {
        // Validate inputs
        if (messages.length === 0) {
          span.setStatus('error', 'No messages to compact');
          return Result.fail(
            new CopilotError('INVALID_INPUT', 'No messages to compact')
          );
        }

        // Publish triggered event
        await this.eventBus.publish(
          new CompactionTriggeredEvent(sessionId, true, 'manual-compaction')
        );

        // 1. Generate summary
        const summaryResult = await this.generateSummary(messages, sessionId);
        if (summaryResult.isFailure()) {
          span.setStatus('error', summaryResult.getError().message);
          return Result.fail(summaryResult.getError());
        }

        const summary = summaryResult.getValue();
        span.setAttribute('summaryLength', summary.length);

        // 2. Create new session with summary as system prompt
        const newSessionId = `${sessionId}-compacted-${Date.now()}`;
        const createResult = await this.createSession({
          model: 'gpt-5', // Use default model
          systemPrompt: `Previous conversation summary:\n\n${summary}`,
          sessionId: newSessionId,
        });

        if (createResult.isFailure()) {
          span.setStatus('error', createResult.getError().message);
          return Result.fail(createResult.getError());
        }

        const actualNewSessionId = createResult.getValue();

        // 3. Build result
        const recentMessages = messages.slice(-retainRecent);
        const result: CompactionResult = {
          success: true,
          newSessionId: actualNewSessionId,
          messagesBefore: messages.length,
          messagesAfter: 1 + recentMessages.length, // summary + recent messages
          summary,
        };

        span.setAttribute('newSessionId', actualNewSessionId);
        span.setAttribute('messagesAfter', result.messagesAfter);
        span.setStatus('ok');

        return Result.ok(result);
      } catch (error) {
        const errorMsg = (error as Error).message;
        span.setStatus('error', errorMsg);
        return Result.fail(
          new CopilotError('COMPACTION_FAILED', `Manual compaction failed: ${errorMsg}`)
        );
      }
    });
  }

  /**
   * Generate a summary of conversation history
   * Uses ModelSelector to choose appropriate model for the RESEARCH task
   * 
   * @param messages - Messages to summarize
   * @param sessionId - Session ID for tracing
   * @returns Result containing summary or error
   */
  private async generateSummary(
    messages: Message[],
    sessionId: string
  ): Promise<Result<string, CopilotError>> {
    return this.tracer.span('context.compaction.summary', async (span) => {
      span.setAttribute('sessionId', sessionId);
      span.setAttribute('messageCount', messages.length);

      try {
        // Select model for summary generation (RESEARCH task)
        let summaryModel = 'gpt-5'; // Default fallback
        if (this.modelSelector) {
          summaryModel = this.modelSelector.selectForTask(TaskType.RESEARCH, 'medium');
          span.setAttribute('selectedModel', summaryModel);
        }

        // Build prompt for summary
        const conversationText = messages
          .map((m) => `${m.role}: ${m.content}`)
          .join('\n\n');

        const summaryPrompt = `Please provide a concise summary of the following conversation, capturing key points, decisions, and context:

${conversationText}

Summary:`;

        // Create temporary session for summary generation
        const tempSessionResult = await this.client.createSession({
          model: summaryModel,
          temperature: 0.3, // Lower temperature for focused summarization
          maxTokens: 1000,
        });

        if (tempSessionResult.isFailure()) {
          span.setStatus('error', tempSessionResult.getError().message);
          return Result.fail(tempSessionResult.getError());
        }

        const tempSessionId = tempSessionResult.getValue();

        try {
          // Generate summary
          const messageResult = await this.client.sendMessage(tempSessionId, {
            role: 'user',
            content: summaryPrompt,
          });

          if (messageResult.isFailure()) {
            span.setStatus('error', messageResult.getError().message);
            return Result.fail(messageResult.getError());
          }

          const summary = messageResult.getValue().content;
          span.setAttribute('summaryLength', summary.length);
          span.setStatus('ok');

          return Result.ok(summary);
        } finally {
          // Cleanup temp session
          await this.client.closeSession(tempSessionId);
        }
      } catch (error) {
        const errorMsg = (error as Error).message;
        span.setStatus('error', errorMsg);
        return Result.fail(
          new CopilotError('SUMMARY_FAILED', `Failed to generate summary: ${errorMsg}`)
        );
      }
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
