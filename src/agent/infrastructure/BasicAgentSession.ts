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
} from '../domain/interfaces/IAgentSession.js';
import {
  ICopilotClient,
  SessionConfig,
  Message,
  AssistantResponse,
  ToolCall,
} from '../domain/interfaces/ICopilotClient.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { IEventBus } from '../../core/interfaces/IEventBus.js';
import { Result } from '../../core/types/Result.js';
import { SessionId } from '../domain/value-objects/SessionId.js';
import { ConversationHistory } from '../domain/value-objects/ConversationHistory.js';
import { SessionStartedEvent } from '../domain/events/SessionStartedEvent.js';
import { SessionEndedEvent } from '../domain/events/SessionEndedEvent.js';
import { IToolRegistry } from '../../tools/domain/interfaces/IToolRegistry.js';
import { ToolInvoker } from '../../tools/application/ToolExecutor.js';

/**
 * Maximum number of tool call iterations to prevent infinite loops
 */
const MAX_TOOL_CALL_ITERATIONS = 5;

export class BasicAgentSession implements IAgentSession {
  private sessionId: SessionId;
  private copilotSessionId: string | null = null;
  private state: SessionState = 'idle';
  private history: ConversationHistory;
  private startTime: Date | null = null;
  private toolInvoker: ToolInvoker | null = null;

  constructor(
    private readonly copilotClient: ICopilotClient,
    private readonly logger: ILogger,
    private readonly tracer: ITracer,
    private readonly eventBus: IEventBus,
    private readonly config: SessionConfig,
    toolRegistry?: IToolRegistry
  ) {
    this.sessionId = SessionId.create();
    this.history = ConversationHistory.empty();

    // Create tool invoker if registry provided
    if (toolRegistry) {
      this.toolInvoker = new ToolInvoker(toolRegistry, logger, tracer);
    }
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
   * 
   * Handles tool calling loop:
   * 1. Send user message
   * 2. Receive response
   * 3. If response contains tool calls:
   *    a. Invoke each tool
   *    b. Send tool results back
   *    c. Repeat (with loop protection)
   * 4. Return final response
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
        hasToolSupport: !!this.toolInvoker,
      });

      // Create user message
      const userMessage: Message = {
        role: 'user',
        content,
      };

      // Add to history (before sending, to track what we attempted)
      this.history = this.history.append(userMessage);

      // Send to Copilot with tool call loop handling
      const finalResponse = await this.sendMessageWithToolLoop(userMessage, span);

      if (finalResponse.isFailure()) {
        return finalResponse;
      }

      span.setStatus('ok');
      return finalResponse;
    });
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

      this.logger.debug('Received response', {
        sessionId: this.sessionId.toString(),
        finishReason: response.finishReason,
        responseLength: response.content.length,
        hasToolCalls: !!response.toolCalls && response.toolCalls.length > 0,
        historyLength: this.history.length,
      });

      // Check if response contains tool calls
      if (!response.toolCalls || response.toolCalls.length === 0) {
        // No tool calls - return final response
        parentSpan.setAttribute('totalIterations', iterationCount);
        parentSpan.setAttribute('finishReason', response.finishReason);
        parentSpan.setAttribute('historyLength', this.history.length);
        return Result.ok(response);
      }

      // Tool calls present - invoke tools if we have tool support
      if (!this.toolInvoker) {
        this.logger.warn('Tool calls received but no tool registry configured', {
          sessionId: this.sessionId.toString(),
          toolCallCount: response.toolCalls.length,
        });
        // Return response anyway (model might include explanation)
        return Result.ok(response);
      }

      // Invoke all tools
      const toolResultsResult = await this.invokeTools(response.toolCalls!);

      if (toolResultsResult.isFailure()) {
        return Result.fail(toolResultsResult.getError());
      }

      const toolResults = toolResultsResult.getValue();

      // Create message with tool results to send back to Copilot
      // Format tool results as a message (simplified - adjust based on SDK requirements)
      const toolResultsMessage: Message = {
        role: 'user',
        content: this.formatToolResultsAsMessage(toolResults),
      };

      // Add tool results to history
      this.history = this.history.append(toolResultsMessage);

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

      const invokeResult = await this.toolInvoker!.invoke(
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
        results.push({
          toolCall,
          result: errorMessage,
          success: false,
        });
        continue;
      }

      const toolResult = invokeResult.getValue();

      if (toolResult.isError()) {
        // Tool returned error result
        const errorMessage = `Tool '${toolCall.name}' returned error: ${toolResult.getError().message}`;
        results.push({
          toolCall,
          result: errorMessage,
          success: false,
        });
      } else {
        // Tool succeeded
        const successMessage = JSON.stringify(toolResult.getData());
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
    // The model needs to understand which tool was called and what the result was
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
