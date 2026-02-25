/**
 * Tests for manual compaction in SmartCompactionSession
 */

import { SmartCompactionSession } from '../../../src/agent/context/SmartCompactionSession';
import { Message, CompactionResult } from '../../../src/agent/context/types';
import { CompactionTriggeredEvent } from '../../../src/agent/context/events';
import { ICopilotClient, CopilotError } from '../../../src/agent/domain/interfaces/ICopilotClient';
import { StreamingEvent, ToolEvent } from '../../../src/agent/domain/events/StreamingEvents';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer';
import { IEventBus, DomainEvent } from '../../../src/core/interfaces/IEventBus';
import { Result } from '../../../src/core/types/Result';
import { ModelSelector } from '../../../src/agent/model-selection/ModelSelector';
import { TaskType } from '../../../src/agent/model-selection/types';

/**
 * Mock implementations
 */
class MockSpan implements ISpan {
  attributes: Map<string, string | number | boolean> = new Map();
  events: Array<{ name: string; attributes?: Record<string, unknown> }> = [];
  status?: { status: 'ok' | 'error'; message?: string };

  setAttribute(key: string, value: string | number | boolean): void {
    this.attributes.set(key, value);
  }

  addEvent(name: string, attributes?: Record<string, unknown>): void {
    this.events.push({ name, attributes });
  }

  setStatus(status: 'ok' | 'error', message?: string): void {
    this.status = { status, message };
  }

  end(): void {
    // no-op
  }
}

class MockTracer implements ITracer {
  spans: Map<string, MockSpan> = new Map();

  async span<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
    const span = new MockSpan();
    this.spans.set(name, span);
    const result = await fn(span);
    span.end();
    return result;
  }

  async childSpan<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
    const span = new MockSpan();
    this.spans.set(name, span);
    const result = await fn(span);
    span.end();
    return result;
  }
}

class MockEventBus implements IEventBus {
  publishedEvents: Array<DomainEvent<any>> = [];

  async publish<T>(event: DomainEvent<T>): Promise<void> {
    this.publishedEvents.push(event);
  }

  subscribe<T>(eventName: string, handler: (event: DomainEvent<T>) => void | Promise<void>): void {
    // no-op for tests
  }

  unsubscribe<T>(eventName: string, handler: (event: DomainEvent<T>) => void | Promise<void>): void {
    // no-op for tests
  }
}

class MockCopilotClient implements ICopilotClient {
  sessions: Map<string, { config: any; messages: Message[] }> = new Map();
  nextSessionId = 1;

  async createSession(config: any): Promise<Result<string, CopilotError>> {
    const sessionId = `session-${this.nextSessionId++}`;
    this.sessions.set(sessionId, { config, messages: [] });
    return Result.ok(sessionId);
  }
  async resumeSession(sessionId: string, _config: any): Promise<Result<string, CopilotError>> {
    this.sessions.set(sessionId, { config: _config, messages: [] });
    return Result.ok(sessionId);
  }

  registerStreamingCallback(
    _sessionId: string,
    _callback: (event: StreamingEvent | ToolEvent) => void
  ): void {
    // no-op for tests
  }

  async abortSession(): Promise<Result<void, CopilotError>> {
    return Result.ok(undefined);
  }

  async getMessages(_sessionId: string): Promise<Result<Message[], CopilotError>> {
    return Result.ok([]);
  }

  async sendMessage(sessionId: string, message: Message): Promise<Result<any, CopilotError>> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return Result.fail(new CopilotError('SESSION_NOT_FOUND', 'Session not found'));
    }

    session.messages.push(message);

    // Mock summary response
    if (message.content.includes('provide a concise summary')) {
      return Result.ok({
        content: 'This is a mock summary of the conversation covering key points and decisions.',
        finishReason: 'stop',
      });
    }

    return Result.ok({
      content: 'Mock response',
      finishReason: 'stop',
    });
  }

  async closeSession(sessionId: string): Promise<Result<void, CopilotError>> {
    this.sessions.delete(sessionId);
    return Result.ok(undefined);
  }

  async cloneSession(_sourceSessionId: string, _config: any): Promise<Result<string, CopilotError>> {
    return Result.ok('clone-test');
  }
}

class MockModelSelector extends ModelSelector {
  constructor() {
    super(null as any); // Don't need real ConfigLoader for mock
  }

  selectForTask(taskType: TaskType, complexity?: string): string {
    if (taskType === TaskType.RESEARCH) {
      return 'claude-sonnet-4.5';
    }
    return 'gpt-5';
  }
}

describe('SmartCompactionSession - Manual Compaction', () => {
  let session: SmartCompactionSession;
  let mockClient: MockCopilotClient;
  let mockTracer: MockTracer;
  let mockEventBus: MockEventBus;
  let mockModelSelector: MockModelSelector;

  beforeEach(() => {
    mockClient = new MockCopilotClient();
    mockTracer = new MockTracer();
    mockEventBus = new MockEventBus();
    mockModelSelector = new MockModelSelector();
    session = new SmartCompactionSession(
      mockClient,
      mockTracer,
      mockEventBus,
      mockModelSelector
    );
  });

  describe('compactManually', () => {
    it('should compact messages and create new session', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi there!' },
        { role: 'user', content: 'How are you?' },
        { role: 'assistant', content: 'I am doing well, thank you!' },
        { role: 'user', content: 'Great!' },
      ];

      const result = await session.compactManually('session-1', messages);

      expect(result.isSuccess()).toBe(true);
      const compactionResult = result.getValue();

      expect(compactionResult).toMatchObject({
        success: true,
        messagesBefore: 5,
        messagesAfter: 6, // 1 summary + 5 recent messages
      });
      expect(compactionResult.newSessionId).toBeTruthy();
      expect(compactionResult.newSessionId.length).toBeGreaterThan(0);
      expect(compactionResult.summary).toContain('mock summary');
    });

    it('should use ModelSelector for summary generation', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Test message' },
        { role: 'assistant', content: 'Test response' },
      ];

      const result = await session.compactManually('session-1', messages);

      expect(result.isSuccess()).toBe(true);

      // Check that ModelSelector was used for RESEARCH task
      const summarySpan = mockTracer.spans.get('context.compaction.summary');
      expect(summarySpan).toBeDefined();
      expect(summarySpan?.attributes.get('selectedModel')).toBe('claude-sonnet-4.5');
    });

    it('should publish CompactionTriggeredEvent', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Test' },
      ];

      await session.compactManually('session-1', messages);

      const triggeredEvents = mockEventBus.publishedEvents.filter(
        (e) => e instanceof CompactionTriggeredEvent
      );

      expect(triggeredEvents.length).toBeGreaterThan(0);
      const event = triggeredEvents[0] as CompactionTriggeredEvent;
      expect(event.payload.sessionId).toBe('session-1');
      expect(event.payload.manual).toBe(true);
      expect(event.payload.reason).toBe('manual-compaction');
    });

    it('should create tracing span with attributes', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Test' },
        { role: 'assistant', content: 'Response' },
      ];

      await session.compactManually('session-1', messages);

      const manualSpan = mockTracer.spans.get('context.compaction.manual');
      expect(manualSpan).toBeDefined();
      expect(manualSpan?.attributes.get('sessionId')).toBe('session-1');
      expect(manualSpan?.attributes.get('messageCount')).toBe(2);
      expect(manualSpan?.status?.status).toBe('ok');
    });

    it('should handle empty messages array', async () => {
      const result = await session.compactManually('session-1', []);

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error.code).toBe('INVALID_INPUT');
      expect(error.message).toContain('No messages to compact');
    });

    it('should handle summary generation failure', async () => {
      // Mock client that fails on summary generation
      const failingClient = new MockCopilotClient();
      const originalSendMessage = failingClient.sendMessage.bind(failingClient);
      failingClient.sendMessage = async (sessionId: string, message: Message) => {
        if (message.content.includes('provide a concise summary')) {
          return Result.fail(new CopilotError('API_ERROR', 'Summary generation failed'));
        }
        return originalSendMessage(sessionId, message);
      };

      const failingSession = new SmartCompactionSession(
        failingClient,
        mockTracer,
        mockEventBus,
        mockModelSelector
      );

      const messages: Message[] = [
        { role: 'user', content: 'Test' },
      ];

      const result = await failingSession.compactManually('session-1', messages);

      expect(result.isFailure()).toBe(true);
    });

    it('should retain specified number of recent messages', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Message 1' },
        { role: 'assistant', content: 'Response 1' },
        { role: 'user', content: 'Message 2' },
        { role: 'assistant', content: 'Response 2' },
        { role: 'user', content: 'Message 3' },
      ];

      const result = await session.compactManually('session-1', messages, 2);

      expect(result.isSuccess()).toBe(true);
      const compactionResult = result.getValue();
      expect(compactionResult.messagesAfter).toBe(3); // 1 summary + 2 recent messages
    });

    it('should include summary in new session system prompt', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi!' },
      ];

      const result = await session.compactManually('session-1', messages);

      expect(result.isSuccess()).toBe(true);

      // Check that a new session was created
      const newSessionId = result.getValue().newSessionId;
      const newSession = mockClient.sessions.get(newSessionId);

      expect(newSession).toBeDefined();
      expect(newSession?.config.systemPrompt).toContain('Previous conversation summary');
      expect(newSession?.config.systemPrompt).toContain('mock summary');
    });
  });

  describe('generateSummary', () => {
    it('should record summary length in span', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Test message for summary' },
      ];

      await session.compactManually('session-1', messages);

      const summarySpan = mockTracer.spans.get('context.compaction.summary');
      expect(summarySpan).toBeDefined();
      expect(summarySpan?.attributes.has('summaryLength')).toBe(true);
    });
  });
});
