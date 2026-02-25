/**
 * MockCopilotClient - Test double for ICopilotClient
 * 
 * Provides a configurable mock implementation for testing without real SDK calls.
 * Tracks all calls and allows simulating various scenarios.
 */

import {
  ICopilotClient,
  SessionConfig,
  Message,
  AssistantResponse,
  CopilotError,
  ToolCall,
} from '../../src/agent/domain/interfaces/ICopilotClient.js';
import { StreamingEvent, ToolEvent } from '../../src/agent/domain/events/StreamingEvents.js';
import { Result } from '../../src/core/types/Result.js';

/**
 * Configuration for mock responses
 */
export interface MockResponseConfig {
  /**
   * Response content to return
   */
  content?: string;

  /**
   * Tool calls to include in response
   */
  toolCalls?: ToolCall[];

  /**
   * Finish reason
   */
  finishReason?: 'stop' | 'length' | 'tool_calls';

  /**
   * Error to return instead of success
   */
  error?: CopilotError;

  /**
   * Delay in milliseconds before responding
   */
  delayMs?: number;
}

/**
 * Call tracking record
 */
export interface CallRecord {
  method: 'createSession' | 'resumeSession' | 'sendMessage' | 'closeSession' | 'abortSession' | 'registerStreamingCallback';
  args: any[];
  timestamp: number;
}

/**
 * MockCopilotClient for testing
 */
export class MockCopilotClient implements ICopilotClient {
  // Call tracking
  private calls: CallRecord[] = [];
  private sessions = new Set<string>();
  private sessionCounter = 0;
  private streamingCallbacks = new Map<string, (event: StreamingEvent | ToolEvent) => void>();

  // Response configuration
  private responseQueue: MockResponseConfig[] = [];
  private defaultResponse: MockResponseConfig = {
    content: 'Mock response',
    finishReason: 'stop',
  };

  /**
   * Configure the next response
   */
  queueResponse(config: MockResponseConfig): void {
    this.responseQueue.push(config);
  }

  /**
   * Configure multiple responses
   */
  queueResponses(configs: MockResponseConfig[]): void {
    this.responseQueue.push(...configs);
  }

  /**
   * Set the default response for all messages
   */
  setDefaultResponse(config: MockResponseConfig): void {
    this.defaultResponse = config;
  }

  /**
   * Clear all queued responses
   */
  clearResponses(): void {
    this.responseQueue = [];
  }

  /**
   * Get all recorded calls
   */
  getCalls(): CallRecord[] {
    return [...this.calls];
  }

  /**
   * Get calls for a specific method
   */
  getCallsFor(
    method:
      | 'createSession'
      | 'resumeSession'
      | 'sendMessage'
      | 'closeSession'
      | 'abortSession'
      | 'registerStreamingCallback'
  ): CallRecord[] {
    return this.calls.filter((call) => call.method === method);
  }

  /**
   * Clear all recorded calls
   */
  clearCalls(): void {
    this.calls = [];
  }

  /**
   * Reset the mock to initial state
   */
  reset(): void {
    this.calls = [];
    this.sessions.clear();
    this.sessionCounter = 0;
    this.responseQueue = [];
    this.streamingCallbacks.clear();
    this.defaultResponse = {
      content: 'Mock response',
      finishReason: 'stop',
    };
  }

  /**
   * Simulate tool execution by intercepting tool calls
   */
  private async simulateToolExecution(toolCalls?: ToolCall[]): Promise<ToolCall[] | undefined> {
    if (!toolCalls || toolCalls.length === 0) {
      return undefined;
    }

    // In a real scenario, tools would be executed by the SDK
    // Here we just return the tool calls as-is for testing
    return toolCalls;
  }

  /**
   * ICopilotClient implementation
   */

  async createSession(config: SessionConfig): Promise<Result<string, CopilotError>> {
    this.calls.push({
      method: 'createSession',
      args: [config],
      timestamp: Date.now(),
    });

    // Generate session ID
    this.sessionCounter++;
    const sessionId = `mock-session-${this.sessionCounter}`;
    this.sessions.add(sessionId);

    return Result.ok(sessionId);
  }
  async resumeSession(sessionId: string, config: SessionConfig): Promise<Result<string, CopilotError>> {
    this.calls.push({
      method: 'resumeSession',
      args: [sessionId, config],
      timestamp: Date.now(),
    });

    this.sessions.add(sessionId);
    return Result.ok(sessionId);
  }


  async sendMessage(
    sessionId: string,
    message: Message
  ): Promise<Result<AssistantResponse, CopilotError>> {
    this.calls.push({
      method: 'sendMessage',
      args: [sessionId, message],
      timestamp: Date.now(),
    });

    // Check if session exists
    if (!this.sessions.has(sessionId)) {
      return Result.fail(
        new CopilotError('SESSION_NOT_FOUND', `Session not found: ${sessionId}`)
      );
    }

    // Get response config (queue or default)
    const responseConfig =
      this.responseQueue.length > 0 ? this.responseQueue.shift()! : this.defaultResponse;

    // Simulate delay if configured
    if (responseConfig.delayMs && responseConfig.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, responseConfig.delayMs));
    }

    // Return error if configured
    if (responseConfig.error) {
      return Result.fail(responseConfig.error);
    }

    // Simulate tool execution
    const toolCalls = await this.simulateToolExecution(responseConfig.toolCalls);

    // Return success response
    const response: AssistantResponse = {
      content: responseConfig.content || 'Mock response',
      toolCalls,
      finishReason: responseConfig.finishReason || (toolCalls ? 'tool_calls' : 'stop'),
    };

    return Result.ok(response);
  }

  registerStreamingCallback(
    sessionId: string,
    callback: (event: StreamingEvent | ToolEvent) => void
  ): void {
    this.calls.push({
      method: 'registerStreamingCallback',
      args: [sessionId, callback],
      timestamp: Date.now(),
    });
    this.streamingCallbacks.set(sessionId, callback);
  }

  async abortSession(sessionId: string): Promise<Result<void, CopilotError>> {
    this.calls.push({
      method: 'abortSession',
      args: [sessionId],
      timestamp: Date.now(),
    });

    if (!this.sessions.has(sessionId)) {
      return Result.fail(
        new CopilotError('SESSION_NOT_FOUND', `Session not found: ${sessionId}`)
      );
    }

    return Result.ok(undefined);
  }

  async getMessages(_sessionId: string): Promise<Result<Message[], CopilotError>> {
    return Result.ok([]);
  }

  async closeSession(sessionId: string): Promise<Result<void, CopilotError>> {
    this.calls.push({
      method: 'closeSession',
      args: [sessionId],
      timestamp: Date.now(),
    });

    // Check if session exists
    if (!this.sessions.has(sessionId)) {
      return Result.fail(
        new CopilotError('SESSION_NOT_FOUND', `Session not found: ${sessionId}`)
      );
    }

    this.sessions.delete(sessionId);
    return Result.ok(undefined);
  }

  async cloneSession(
    _sourceSessionId: string,
    _config: SessionConfig
  ): Promise<Result<string, CopilotError>> {
    const sessionId = `clone-${Date.now()}`;
    this.sessions.add(sessionId);
    return Result.ok(sessionId);
  }

  emitStreamingEvent(sessionId: string, event: StreamingEvent | ToolEvent): void {
    const callback = this.streamingCallbacks.get(sessionId);
    if (callback) {
      callback(event);
    }
  }

  /**
   * Helper methods for assertions
   */

  /**
   * Check if a session was created
   */
  wasSessionCreated(): boolean {
    return this.getCallsFor('createSession').length > 0;
  }

  /**
   * Check if a message was sent
   */
  wasMessageSent(): boolean {
    return this.getCallsFor('sendMessage').length > 0;
  }

  /**
   * Check if a session was closed
   */
  wasSessionClosed(): boolean {
    return this.getCallsFor('closeSession').length > 0;
  }

  /**
   * Get the number of active sessions
   */
  getActiveSessionCount(): number {
    return this.sessions.size;
  }

  /**
   * Get messages sent to a specific session
   */
  getMessagesForSession(sessionId: string): Message[] {
    return this.getCallsFor('sendMessage')
      .filter((call) => call.args[0] === sessionId)
      .map((call) => call.args[1]);
  }

  /**
   * Get the last message sent
   */
  getLastMessage(): Message | undefined {
    const calls = this.getCallsFor('sendMessage');
    if (calls.length === 0) {
      return undefined;
    }
    return calls[calls.length - 1].args[1];
  }

  /**
   * Get the session config from the last createSession call
   */
  getLastSessionConfig(): SessionConfig | undefined {
    const calls = this.getCallsFor('createSession');
    if (calls.length === 0) {
      return undefined;
    }
    return calls[calls.length - 1].args[0];
  }
}
