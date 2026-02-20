/**
 * BasicAgentSession - Implementation of IAgentSession
 * 
 * Wraps Copilot SDK session lifecycle and manages conversation history.
 * Follows the Imperative Shell pattern - delegates I/O to ICopilotClient.
 * 
 * State machine:
 *   idle → running → stopped
 *   
 * Valid transitions:
 *   - idle → running: start()
 *   - running → stopped: end()
 *   
 * Invalid transitions result in Result.fail
 */

import {
  IAgentSession,
  SessionState,
} from '../domain/interfaces/IAgentSession';
import {
  ICopilotClient,
  SessionConfig,
  Message,
  AssistantResponse,
} from '../domain/interfaces/ICopilotClient';
import { ILogger } from '../../core/interfaces/ILogger';
import { ITracer } from '../../core/interfaces/ITracer';
import { IEventBus } from '../../core/interfaces/IEventBus';
import { Result } from '../../core/types/Result';
import { SessionId } from '../domain/value-objects/SessionId';
import { ConversationHistory } from '../domain/value-objects/ConversationHistory';
import { SessionStartedEvent } from '../domain/events/SessionStartedEvent';
import { SessionEndedEvent } from '../domain/events/SessionEndedEvent';

export class BasicAgentSession implements IAgentSession {
  private sessionId: SessionId;
  private copilotSessionId: string | null = null;
  private state: SessionState = 'idle';
  private history: ConversationHistory;
  private startTime: Date | null = null;

  constructor(
    private readonly copilotClient: ICopilotClient,
    private readonly logger: ILogger,
    private readonly tracer: ITracer,
    private readonly eventBus: IEventBus,
    private readonly config: SessionConfig
  ) {
    this.sessionId = SessionId.create();
    this.history = ConversationHistory.empty();
  }

  /**
   * Start the session
   * 
   * Creates underlying Copilot session and transitions to 'running' state.
   */
  async start(): Promise<Result<void, Error>> {
    return this.tracer.span('AgentSession.start', async (span) => {
      span.setAttribute('sessionId', this.sessionId.toString());
      span.setAttribute('currentState', this.state);

      // Validate state
      if (this.state !== 'idle') {
        const error = new Error(
          `Cannot start session: current state is '${this.state}' (expected 'idle')`
        );
        this.logger.warn('Invalid state transition attempted', {
          sessionId: this.sessionId.toString(),
          currentState: this.state,
          attemptedAction: 'start',
        });
        span.setStatus('error', error.message);
        return Result.fail(error);
      }

      this.logger.info('Starting agent session', {
        sessionId: this.sessionId.toString(),
        model: this.config.model,
        temperature: this.config.temperature,
      });

      // Create Copilot session
      const result = await this.copilotClient.createSession(this.config);

      if (result.isFailure()) {
        this.logger.error(
          'Failed to create Copilot session',
          result.getError(),
          {
            sessionId: this.sessionId.toString(),
          }
        );
        span.setStatus('error', result.getError().message);
        return Result.fail(result.getError());
      }

      // Update state
      this.copilotSessionId = result.getValue();
      this.state = 'running';
      this.startTime = new Date();

      // Publish event
      await this.eventBus.publish(
        new SessionStartedEvent({
          sessionId: this.sessionId,
          model: this.config.model,
          temperature: this.config.temperature,
          maxTokens: this.config.maxTokens,
        })
      );

      this.logger.info('Agent session started', {
        sessionId: this.sessionId.toString(),
        copilotSessionId: this.copilotSessionId,
      });

      span.setAttribute('copilotSessionId', this.copilotSessionId);
      span.setStatus('ok');

      return Result.ok(undefined);
    });
  }

  /**
   * Send a message to the agent
   */
  async sendMessage(content: string): Promise<Result<AssistantResponse, Error>> {
    return this.tracer.span('AgentSession.sendMessage', async (span) => {
      span.setAttribute('sessionId', this.sessionId.toString());
      span.setAttribute('currentState', this.state);

      // Validate state
      if (this.state !== 'running') {
        const error = new Error(
          `Cannot send message: session is not running (current state: '${this.state}')`
        );
        this.logger.warn('Attempted to send message to non-running session', {
          sessionId: this.sessionId.toString(),
          currentState: this.state,
        });
        span.setStatus('error', error.message);
        return Result.fail(error);
      }

      if (!this.copilotSessionId) {
        const error = new Error('No Copilot session ID (internal error)');
        this.logger.error('Missing Copilot session ID', error, {
          sessionId: this.sessionId.toString(),
        });
        span.setStatus('error', error.message);
        return Result.fail(error);
      }

      this.logger.debug('Sending message', {
        sessionId: this.sessionId.toString(),
        contentLength: content.length,
      });

      // Create user message
      const userMessage: Message = {
        role: 'user',
        content,
      };

      // Add to history (before sending, to track what we attempted)
      this.history = this.history.append(userMessage);

      // Send to Copilot
      const result = await this.copilotClient.sendMessage(
        this.copilotSessionId,
        userMessage
      );

      if (result.isFailure()) {
        this.logger.error('Failed to send message to Copilot', result.getError(), {
          sessionId: this.sessionId.toString(),
        });
        span.setStatus('error', result.getError().message);
        return Result.fail(result.getError());
      }

      const response = result.getValue();

      // Add assistant response to history
      const assistantMessage: Message = {
        role: 'assistant',
        content: response.content,
      };
      this.history = this.history.append(assistantMessage);

      this.logger.debug('Received response', {
        sessionId: this.sessionId.toString(),
        finishReason: response.finishReason,
        responseLength: response.content.length,
        historyLength: this.history.length,
      });

      span.setAttribute('finishReason', response.finishReason);
      span.setAttribute('historyLength', this.history.length);
      span.setStatus('ok');

      return Result.ok(response);
    });
  }

  /**
   * Get conversation history
   */
  async getHistory(): Promise<Result<Message[], Error>> {
    return this.tracer.span('AgentSession.getHistory', async (span) => {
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
   * End the session
   * 
   * Closes Copilot session and transitions to 'stopped' state.
   */
  async end(): Promise<Result<void, Error>> {
    return this.tracer.span('AgentSession.end', async (span) => {
      span.setAttribute('sessionId', this.sessionId.toString());
      span.setAttribute('currentState', this.state);

      // Validate state
      if (this.state !== 'running') {
        const error = new Error(
          `Cannot end session: current state is '${this.state}' (expected 'running')`
        );
        this.logger.warn('Invalid state transition attempted', {
          sessionId: this.sessionId.toString(),
          currentState: this.state,
          attemptedAction: 'end',
        });
        span.setStatus('error', error.message);
        return Result.fail(error);
      }

      if (!this.copilotSessionId) {
        const error = new Error('No Copilot session ID (internal error)');
        this.logger.error('Missing Copilot session ID', error, {
          sessionId: this.sessionId.toString(),
        });
        span.setStatus('error', error.message);
        return Result.fail(error);
      }

      this.logger.info('Ending agent session', {
        sessionId: this.sessionId.toString(),
        messageCount: this.history.length,
      });

      // Close Copilot session
      const result = await this.copilotClient.closeSession(this.copilotSessionId);

      // Always transition to stopped (best-effort cleanup)
      this.state = 'stopped';

      // Calculate session duration
      const durationMs = this.startTime
        ? Date.now() - this.startTime.getTime()
        : 0;

      // Publish event
      await this.eventBus.publish(
        new SessionEndedEvent({
          sessionId: this.sessionId,
          messageCount: this.history.length,
          durationMs,
        })
      );

      if (result.isFailure()) {
        this.logger.error(
          'Failed to close Copilot session (session still marked as stopped)',
          result.getError(),
          {
            sessionId: this.sessionId.toString(),
          }
        );
        span.setStatus('error', result.getError().message);
        return Result.fail(result.getError());
      }

      this.logger.info('Agent session ended', {
        sessionId: this.sessionId.toString(),
        durationMs,
        messageCount: this.history.length,
      });

      span.setAttribute('durationMs', durationMs);
      span.setAttribute('messageCount', this.history.length);
      span.setStatus('ok');

      return Result.ok(undefined);
    });
  }

  /**
   * Get current session state
   */
  getState(): SessionState {
    return this.state;
  }
}
