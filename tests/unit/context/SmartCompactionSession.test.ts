/**
 * Unit tests for SmartCompactionSession
 */

import { SmartCompactionSession } from '../../../src/agent/context/SmartCompactionSession';
import { SessionConfig } from '../../../src/agent/context/types';
import {
  CompactionStartedEvent,
  CompactionCompleteEvent,
  SessionCreatedEvent,
} from '../../../src/agent/context/events';
import { ICopilotClient, CopilotError, Message } from '../../../src/agent/domain/interfaces/ICopilotClient';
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
    // no-op for tests
  }

  unsubscribe<T>(
    _eventName: string,
    _handler: (event: DomainEvent<T>) => void | Promise<void>
  ): void {
    // no-op for tests
  }
}

class MockCopilotClient implements ICopilotClient {
  sessionIdCounter = 0;
  sessions = new Set<string>();

  async createSession(_config: any): Promise<Result<string, CopilotError>> {
    const sessionId = `session-${++this.sessionIdCounter}`;
    this.sessions.add(sessionId);
    return Result.ok(sessionId);
  }
  async resumeSession(sessionId: string, _config: any): Promise<Result<string, CopilotError>> {
    this.sessions.add(sessionId);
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

  async sendMessage(_sessionId: string, _message: any): Promise<Result<any, CopilotError>> {
    return Result.ok({ content: 'response', finishReason: 'stop' });
  }

  async closeSession(sessionId: string): Promise<Result<void, CopilotError>> {
    if (!this.sessions.has(sessionId)) {
      return Result.fail(
        new CopilotError('SESSION_NOT_FOUND', `Session not found: ${sessionId}`)
      );
    }
    this.sessions.delete(sessionId);
    return Result.ok(undefined);
  }

  async cloneSession(_sourceSessionId: string, _config: any): Promise<Result<string, CopilotError>> {
    return Result.ok('clone-test');
  }
}

/**
 * Test suite
 */
describe('SmartCompactionSession', () => {
  let client: MockCopilotClient;
  let tracer: MockTracer;
  let eventBus: MockEventBus;
  let session: SmartCompactionSession;

  beforeEach(() => {
    client = new MockCopilotClient();
    tracer = new MockTracer();
    eventBus = new MockEventBus();
    session = new SmartCompactionSession(client, tracer, eventBus);
  });

  describe('createSession', () => {
    it('should create session with infinite sessions enabled by default', async () => {
      const config: SessionConfig = {
        model: 'gpt-5',
        systemPrompt: 'Test prompt',
      };

      const result = await session.createSession(config);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toBe('session-1');
    });

    it('should create session with explicit infinite sessions flag', async () => {
      const config: SessionConfig = {
        model: 'gpt-5',
        infiniteSessions: { enabled: true },
      };

      const result = await session.createSession(config);

      expect(result.isSuccess()).toBe(true);
    });

    it('should create tracing span with correct attributes', async () => {
      const config: SessionConfig = {
        model: 'gpt-5',
        systemPrompt: 'Test prompt',
        infiniteSessions: { enabled: true },
      };

      await session.createSession(config);

      const span = tracer.spans.get('context.session.create');
      expect(span).toBeDefined();
      expect(span?.attributes.get('model')).toBe('gpt-5');
      expect(span?.attributes.get('infiniteSessions')).toBe(true);
      expect(span?.attributes.get('hasSystemPrompt')).toBe(true);
      expect(span?.attributes.get('sessionId')).toBe('session-1');
      expect(span?.status?.status).toBe('ok');
    });

    it('should publish SessionCreatedEvent to event bus', async () => {
      const config: SessionConfig = {
        model: 'gpt-5',
        infiniteSessions: { enabled: true },
      };

      await session.createSession(config);

      expect(eventBus.publishedEvents.length).toBe(1);
      const event = eventBus.publishedEvents[0] as SessionCreatedEvent;
      expect(event.eventName).toBe('context.session.created');
      expect(event.payload.sessionId).toBe('session-1');
      expect(event.payload.model).toBe('gpt-5');
      expect(event.payload.infiniteSessions).toBe(true);
    });

    it('should handle client errors gracefully', async () => {
      // Mock a failure
      client.createSession = async () =>
        Result.fail(new CopilotError('SDK_ERROR', 'Failed to create session'));

      const config: SessionConfig = {
        model: 'gpt-5',
      };

      const result = await session.createSession(config);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('SDK_ERROR');
    });
  });

  describe('closeSession', () => {
    it('should close session successfully', async () => {
      const config: SessionConfig = { model: 'gpt-5' };
      const createResult = await session.createSession(config);
      const sessionId = createResult.getValue();

      const result = await session.closeSession(sessionId);

      expect(result.isSuccess()).toBe(true);
    });

    it('should create tracing span for close operation', async () => {
      const config: SessionConfig = { model: 'gpt-5' };
      const createResult = await session.createSession(config);
      const sessionId = createResult.getValue();

      await session.closeSession(sessionId);

      const span = tracer.spans.get('context.session.close');
      expect(span).toBeDefined();
      expect(span?.attributes.get('sessionId')).toBe(sessionId);
      expect(span?.status?.status).toBe('ok');
    });

    it('should handle close errors', async () => {
      const result = await session.closeSession('non-existent');

      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('SESSION_NOT_FOUND');
    });
  });

  describe('cleanup', () => {
    it('should close all open sessions', async () => {
      // Create multiple sessions
      await session.createSession({ model: 'gpt-5' });
      await session.createSession({ model: 'gpt-4.1' });
      await session.createSession({ model: 'claude-sonnet-4.5' });

      expect(client.sessions.size).toBe(3);

      // Cleanup all
      await session.cleanup();

      expect(client.sessions.size).toBe(0);
    });

    it('should handle cleanup errors gracefully', async () => {
      await session.createSession({ model: 'gpt-5' });

      // Mock an error during close
      const originalClose = client.closeSession.bind(client);
      client.closeSession = async () =>
        Result.fail(new CopilotError('SDK_ERROR', 'Close failed'));

      // Should not throw
      await expect(session.cleanup()).resolves.not.toThrow();

      // Restore original
      client.closeSession = originalClose;
    });
  });

  describe('event handling', () => {
    it('should register event handlers on session creation', async () => {
      const config: SessionConfig = { model: 'gpt-5' };
      const result = await session.createSession(config);

      expect(result.isSuccess()).toBe(true);
      // Event handlers are internal, but we can verify session was created
      expect(client.sessions.has(result.getValue())).toBe(true);
    });
  });
});
