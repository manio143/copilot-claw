/**
 * Unit tests for MemoryExtractor
 */

import { MemoryExtractor } from '../../../src/agent/context/MemoryExtractor';
import { Message, ExtractedMemory } from '../../../src/agent/context/types';
import { MemoryExtractedEvent } from '../../../src/agent/context/events';
import { ModelSelector } from '../../../src/agent/model-selection/ModelSelector';
import { TaskType } from '../../../src/agent/model-selection/types';
import { ICopilotClient, CopilotError, AssistantResponse, Message } from '../../../src/agent/domain/interfaces/ICopilotClient';
import { StreamingEvent, ToolEvent } from '../../../src/agent/domain/events/StreamingEvents';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer';
import { IEventBus, DomainEvent } from '../../../src/core/interfaces/IEventBus';
import { Result } from '../../../src/core/types/Result';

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
    return this.span(name, fn);
  }
}

class MockEventBus implements IEventBus {
  publishedEvents: Array<DomainEvent<unknown>> = [];

  async publish<T>(event: DomainEvent<T>): Promise<void> {
    this.publishedEvents.push(event);
  }

  subscribe<T>(_eventName: string, _handler: (event: DomainEvent<T>) => void | Promise<void>): void {
    // no-op
  }

  unsubscribe<T>(
    _eventName: string,
    _handler: (event: DomainEvent<T>) => void | Promise<void>
  ): void {
    // no-op
  }
}

class MockModelSelector extends ModelSelector {
  selectedModel = 'claude-sonnet-4.5';

  selectForTask(_taskType: TaskType, _complexity?: any): string {
    return this.selectedModel;
  }
}

class MockCopilotClient implements ICopilotClient {
  sessionIdCounter = 0;
  mockResponse = '';

  async createSession(_config: any): Promise<Result<string, CopilotError>> {
    const sessionId = `session-${++this.sessionIdCounter}`;
    return Result.ok(sessionId);
  }
  async resumeSession(sessionId: string, _config: any): Promise<Result<string, CopilotError>> {
    return Result.ok(sessionId);
  }

  registerStreamingCallback(
    _sessionId: string,
    _callback: (event: StreamingEvent | ToolEvent) => void
  ): void {
    // no-op
  }

  async abortSession(): Promise<Result<void, CopilotError>> {
    return Result.ok(undefined);
  }

  async getMessages(_sessionId: string): Promise<Result<Message[], CopilotError>> {
    return Result.ok([]);
  }

  async sendMessage(_sessionId: string, _message: any): Promise<Result<AssistantResponse, CopilotError>> {
    return Result.ok({
      content: this.mockResponse,
      finishReason: 'stop',
    });
  }

  async closeSession(_sessionId: string): Promise<Result<void, CopilotError>> {
    return Result.ok(undefined);
  }

  async cloneSession(_sourceSessionId: string, _config: any): Promise<Result<string, CopilotError>> {
    return Result.ok('clone-test');
  }
}

/**
 * Test suite
 */
describe('MemoryExtractor', () => {
  let modelSelector: MockModelSelector;
  let client: MockCopilotClient;
  let tracer: MockTracer;
  let eventBus: MockEventBus;
  let extractor: MemoryExtractor;

  beforeEach(() => {
    modelSelector = new MockModelSelector(null as any);
    client = new MockCopilotClient();
    tracer = new MockTracer();
    eventBus = new MockEventBus();
    extractor = new MemoryExtractor(modelSelector, client, tracer, eventBus);
  });

  describe('extractFromHistory', () => {
    it('should extract memories from conversation', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'I prefer TypeScript over JavaScript' },
        { role: 'assistant', content: 'Noted. I will use TypeScript.' },
        { role: 'user', content: 'Let\'s implement ModelSelector first' },
        { role: 'assistant', content: 'Good decision. I\'ll start with that.' },
      ];

      // Mock AI response with extracted memories
      client.mockResponse = `[fact:high] User prefers TypeScript over JavaScript
[decision:high] Decided to implement ModelSelector first
[preference:high] Prefers TypeScript for development`;

      const memories = await extractor.extractFromHistory(messages, 'session-123');

      expect(memories.length).toBe(3);
      expect(memories[0].content).toBe('User prefers TypeScript over JavaScript');
      expect(memories[0].type).toBe('fact');
      expect(memories[0].confidence).toBe(0.9);
      expect(memories[1].type).toBe('decision');
      expect(memories[2].type).toBe('preference');
    });

    it('should parse bullet points correctly', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Test message' },
      ];

      client.mockResponse = `# Extracted Memories

[fact:high] User is working on Phase 2
[todo:medium] Complete PBI-2.2 by end of week
[learning:low] Context management is complex

Some other text that should be ignored`;

      const memories = await extractor.extractFromHistory(messages);

      expect(memories.length).toBe(3);
      expect(memories[0].type).toBe('fact');
      expect(memories[1].type).toBe('todo');
      expect(memories[2].type).toBe('learning');
      expect(memories[2].confidence).toBe(0.3);
    });

    it('should handle empty history', async () => {
      const memories = await extractor.extractFromHistory([]);

      expect(memories.length).toBe(0);

      const span = tracer.spans.get('memory.extraction');
      expect(span?.attributes.get('messageCount')).toBe(0);
      expect(span?.attributes.get('extractedCount')).toBe(0);
      expect(span?.attributes.get('skipped')).toBe('empty-history');
      expect(span?.status?.status).toBe('ok');
    });

    it('should publish MemoryExtractedEvent', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Test' },
      ];

      client.mockResponse = `[fact:high] Test fact
[decision:medium] Test decision`;

      await extractor.extractFromHistory(messages, 'session-123');

      expect(eventBus.publishedEvents.length).toBe(1);
      const event = eventBus.publishedEvents[0] as MemoryExtractedEvent;
      expect(event.eventName).toBe('context.memory.extracted');
      expect(event.payload.sessionId).toBe('session-123');
      expect(event.payload.memories.length).toBe(2);
      expect(event.payload.messageCount).toBe(1);
    });

    it('should create tracing span with attributes', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Test 1' },
        { role: 'assistant', content: 'Response 1' },
      ];

      client.mockResponse = `[fact:high] Extracted fact
[todo:medium] Extracted todo
[preference:high] Extracted preference`;

      await extractor.extractFromHistory(messages, 'session-123');

      const span = tracer.spans.get('memory.extraction');
      expect(span).toBeDefined();
      expect(span?.attributes.get('messageCount')).toBe(2);
      expect(span?.attributes.get('sessionId')).toBe('session-123');
      expect(span?.attributes.get('extractedCount')).toBe(3);
      expect(span?.attributes.get('type.fact')).toBe(1);
      expect(span?.attributes.get('type.todo')).toBe(1);
      expect(span?.attributes.get('type.preference')).toBe(1);
      expect(span?.status?.status).toBe('ok');
    });

    it('should use ModelSelector correctly', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Test' },
      ];

      modelSelector.selectedModel = 'custom-research-model';
      client.mockResponse = '[fact:high] Test';

      await extractor.extractFromHistory(messages);

      // Verify model selector was used (indirectly through session creation)
      expect(client.sessionIdCounter).toBe(1);
    });

    it('should handle malformed AI responses gracefully', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Test' },
      ];

      // Malformed responses that should be skipped
      client.mockResponse = `Invalid line without brackets
[invalid-type:high] Should be skipped
[fact:invalid-confidence] Should be skipped
[fact:high] Valid memory
Just some text`;

      const memories = await extractor.extractFromHistory(messages);

      expect(memories.length).toBe(1);
      expect(memories[0].content).toBe('Valid memory');
    });

    it('should handle extraction errors gracefully', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Test' },
      ];

      // Mock a failure
      client.createSession = async () =>
        Result.fail(new CopilotError('SDK_ERROR', 'Failed to create session'));

      // Should return empty array instead of throwing
      const memories = await extractor.extractFromHistory(messages, 'session-123');

      expect(memories).toEqual([]);

      const span = tracer.spans.get('memory.extraction');
      expect(span?.status?.status).toBe('error');
      expect(span?.attributes.get('extractedCount')).toBe(0);
    });

    it('should skip comment lines in AI response', async () => {
      const messages: Message[] = [
        { role: 'user', content: 'Test' },
      ];

      client.mockResponse = `# Header
## Subheader
[fact:high] Valid fact
# Another comment
[todo:medium] Valid todo`;

      const memories = await extractor.extractFromHistory(messages);

      expect(memories.length).toBe(2);
      expect(memories[0].type).toBe('fact');
      expect(memories[1].type).toBe('todo');
    });
  });
});
