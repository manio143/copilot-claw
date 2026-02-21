/**
 * Agent Session Integration Tests
 * 
 * Tests full conversation flows and session lifecycle with real components
 * (mocking only external dependencies like Copilot SDK).
 */

import { BasicAgentSession } from '../../../src/agent/infrastructure/BasicAgentSession.js';
import {
  ICopilotClient,
  SessionConfig,
  Message,
  AssistantResponse,
  CopilotError,
} from '../../../src/agent/domain/interfaces/ICopilotClient.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer.js';
import { IEventBus, DomainEvent } from '../../../src/core/interfaces/IEventBus.js';
import { Result } from '../../../src/core/types/Result.js';

// Mock Copilot Client
class MockCopilotClient implements ICopilotClient {
  createSession = jest.fn<Promise<Result<string, CopilotError>>, [SessionConfig]>();
  sendMessage = jest.fn<Promise<Result<AssistantResponse, CopilotError>>, [string, Message]>();
  closeSession = jest.fn<Promise<Result<void, CopilotError>>, [string]>();
}

// Simple logger
class TestLogger implements ILogger {
  debug = jest.fn();
  info = jest.fn();
  warn = jest.fn();
  error = jest.fn();
}

// Simple tracer
class TestTracer implements ITracer {
  async span<T>(_name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
    const mockSpan: ISpan = {
      setAttribute: jest.fn(),
      addEvent: jest.fn(),
      setStatus: jest.fn(),
      end: jest.fn(),
    };
    return fn(mockSpan);
  }

  async childSpan<T>(_name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
    return this.span(_name, fn);
  }
}

// Simple event bus
class TestEventBus implements IEventBus {
  private events: DomainEvent[] = [];

  async publish<T>(event: DomainEvent<T>): Promise<void> {
    this.events.push(event);
  }

  subscribe<T>(_eventName: string, _handler: (event: DomainEvent<T>) => void | Promise<void>): void {
    // Not needed for these tests
  }

  unsubscribe<T>(_eventName: string, _handler: (event: DomainEvent<T>) => void | Promise<void>): void {
    // Not needed for these tests
  }

  getPublishedEvents(): DomainEvent[] {
    return [...this.events];
  }

  reset(): void {
    this.events = [];
  }
}

describe('Agent Session Integration', () => {
  let mockCopilotClient: MockCopilotClient;
  let logger: TestLogger;
  let tracer: TestTracer;
  let eventBus: TestEventBus;
  let config: SessionConfig;

  beforeEach(() => {
    mockCopilotClient = new MockCopilotClient();
    logger = new TestLogger();
    tracer = new TestTracer();
    eventBus = new TestEventBus();
    config = {
      model: 'gpt-5',
      temperature: 0.7,
      maxTokens: 4096,
    };
  });

  describe('Full Conversation Flow', () => {
    it('should complete a full conversation flow successfully', async () => {
      const session = new BasicAgentSession(
        mockCopilotClient,
        logger,
        tracer,
        eventBus,
        config
      );

      // Mock Copilot responses
      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );

      const responses = [
        { content: 'Hello! How can I help you?', finishReason: 'stop' as const },
        { content: 'The weather is sunny.', finishReason: 'stop' as const },
        { content: 'Goodbye!', finishReason: 'stop' as const },
      ];

      mockCopilotClient.sendMessage
        .mockResolvedValueOnce(Result.ok(responses[0]))
        .mockResolvedValueOnce(Result.ok(responses[1]))
        .mockResolvedValueOnce(Result.ok(responses[2]));

      mockCopilotClient.closeSession.mockResolvedValue(Result.ok(undefined));

      // Start session
      const startResult = await session.start();
      expect(startResult.isSuccess()).toBe(true);
      expect(session.getState()).toBe('running');

      // Send first message
      const msg1Result = await session.sendMessage('Hello');
      expect(msg1Result.isSuccess()).toBe(true);
      expect(msg1Result.getValue().content).toBe('Hello! How can I help you?');

      // Send second message
      const msg2Result = await session.sendMessage('What is the weather?');
      expect(msg2Result.isSuccess()).toBe(true);
      expect(msg2Result.getValue().content).toBe('The weather is sunny.');

      // Send third message
      const msg3Result = await session.sendMessage('Thanks, bye!');
      expect(msg3Result.isSuccess()).toBe(true);
      expect(msg3Result.getValue().content).toBe('Goodbye!');

      // Get history
      const historyResult = await session.getHistory();
      expect(historyResult.isSuccess()).toBe(true);
      const history = historyResult.getValue();
      expect(history).toHaveLength(6); // 3 user + 3 assistant
      expect(history[0]).toEqual({ role: 'user', content: 'Hello' });
      expect(history[1]).toEqual({ role: 'assistant', content: 'Hello! How can I help you?' });
      expect(history[2]).toEqual({ role: 'user', content: 'What is the weather?' });
      expect(history[3]).toEqual({ role: 'assistant', content: 'The weather is sunny.' });
      expect(history[4]).toEqual({ role: 'user', content: 'Thanks, bye!' });
      expect(history[5]).toEqual({ role: 'assistant', content: 'Goodbye!' });

      // End session
      const endResult = await session.end();
      expect(endResult.isSuccess()).toBe(true);
      expect(session.getState()).toBe('stopped');

      // Verify events
      const events = eventBus.getPublishedEvents();
      expect(events).toHaveLength(2);
      expect(events[0].eventName).toBe('agent.session.started');
      expect(events[1].eventName).toBe('agent.session.ended');
    });
  });

  describe('Multiple Message Exchanges', () => {
    it('should handle many message exchanges', async () => {
      const session = new BasicAgentSession(
        mockCopilotClient,
        logger,
        tracer,
        eventBus,
        config
      );

      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );
      mockCopilotClient.closeSession.mockResolvedValue(Result.ok(undefined));

      // Mock 10 exchanges
      for (let i = 0; i < 10; i++) {
        mockCopilotClient.sendMessage.mockResolvedValueOnce(
          Result.ok({
            content: `Response ${i + 1}`,
            finishReason: 'stop',
          })
        );
      }

      await session.start();

      for (let i = 0; i < 10; i++) {
        const result = await session.sendMessage(`Message ${i + 1}`);
        expect(result.isSuccess()).toBe(true);
        expect(result.getValue().content).toBe(`Response ${i + 1}`);
      }

      const historyResult = await session.getHistory();
      expect(historyResult.getValue()).toHaveLength(20); // 10 exchanges = 20 messages

      await session.end();
    });
  });

  describe('History Persistence Across Messages', () => {
    it('should persist history correctly across multiple exchanges', async () => {
      const session = new BasicAgentSession(
        mockCopilotClient,
        logger,
        tracer,
        eventBus,
        config
      );

      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );

      mockCopilotClient.sendMessage
        .mockResolvedValueOnce(Result.ok({ content: 'R1', finishReason: 'stop' }))
        .mockResolvedValueOnce(Result.ok({ content: 'R2', finishReason: 'stop' }))
        .mockResolvedValueOnce(Result.ok({ content: 'R3', finishReason: 'stop' }));

      await session.start();

      // First exchange
      await session.sendMessage('M1');
      let history = (await session.getHistory()).getValue();
      expect(history).toHaveLength(2);
      expect(history[0].content).toBe('M1');
      expect(history[1].content).toBe('R1');

      // Second exchange
      await session.sendMessage('M2');
      history = (await session.getHistory()).getValue();
      expect(history).toHaveLength(4);
      expect(history[0].content).toBe('M1');
      expect(history[1].content).toBe('R1');
      expect(history[2].content).toBe('M2');
      expect(history[3].content).toBe('R2');

      // Third exchange
      await session.sendMessage('M3');
      history = (await session.getHistory()).getValue();
      expect(history).toHaveLength(6);
      expect(history[0].content).toBe('M1');
      expect(history[1].content).toBe('R1');
      expect(history[2].content).toBe('M2');
      expect(history[3].content).toBe('R2');
      expect(history[4].content).toBe('M3');
      expect(history[5].content).toBe('R3');
    });
  });

  describe('Session Cleanup', () => {
    it('should prevent operations after session ends', async () => {
      const session = new BasicAgentSession(
        mockCopilotClient,
        logger,
        tracer,
        eventBus,
        config
      );

      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );
      mockCopilotClient.sendMessage.mockResolvedValue(
        Result.ok({ content: 'Response', finishReason: 'stop' })
      );
      mockCopilotClient.closeSession.mockResolvedValue(Result.ok(undefined));

      // Normal flow
      await session.start();
      await session.sendMessage('Test');
      await session.end();

      // Try operations after end
      const sendAfterEnd = await session.sendMessage('Should fail');
      expect(sendAfterEnd.isFailure()).toBe(true);

      const endAgain = await session.end();
      expect(endAgain.isFailure()).toBe(true);

      // History should still work
      const history = await session.getHistory();
      expect(history.isSuccess()).toBe(true);
      expect(history.getValue()).toHaveLength(2);
    });
  });

  describe('Error Recovery', () => {
    it('should handle transient errors gracefully', async () => {
      const session = new BasicAgentSession(
        mockCopilotClient,
        logger,
        tracer,
        eventBus,
        config
      );

      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );

      // First message succeeds, second fails, third succeeds
      mockCopilotClient.sendMessage
        .mockResolvedValueOnce(Result.ok({ content: 'Success 1', finishReason: 'stop' }))
        .mockResolvedValueOnce(
          Result.fail(new CopilotError('SDK_ERROR', 'Temporary failure'))
        )
        .mockResolvedValueOnce(Result.ok({ content: 'Success 2', finishReason: 'stop' }));

      mockCopilotClient.closeSession.mockResolvedValue(Result.ok(undefined));

      await session.start();

      // First message
      const msg1 = await session.sendMessage('Message 1');
      expect(msg1.isSuccess()).toBe(true);

      // Second message (fails)
      const msg2 = await session.sendMessage('Message 2');
      expect(msg2.isFailure()).toBe(true);

      // Third message (succeeds - session should still be usable)
      const msg3 = await session.sendMessage('Message 3');
      expect(msg3.isSuccess()).toBe(true);

      // History should have: M1, R1, M2 (failed), M3, R3
      const history = (await session.getHistory()).getValue();
      expect(history).toHaveLength(5);
      expect(history[0].content).toBe('Message 1');
      expect(history[1].content).toBe('Success 1');
      expect(history[2].content).toBe('Message 2');
      expect(history[3].content).toBe('Message 3');
      expect(history[4].content).toBe('Success 2');

      await session.end();
    });

    it('should transition to stopped even if close fails', async () => {
      const session = new BasicAgentSession(
        mockCopilotClient,
        logger,
        tracer,
        eventBus,
        config
      );

      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );
      mockCopilotClient.closeSession.mockResolvedValue(
        Result.fail(new CopilotError('SDK_ERROR', 'Close failed'))
      );

      await session.start();
      const endResult = await session.end();

      expect(endResult.isFailure()).toBe(true);
      expect(session.getState()).toBe('stopped'); // Still transitions

      // Event should still be published (best-effort cleanup)
      const events = eventBus.getPublishedEvents();
      expect(events).toHaveLength(2); // Started + Ended
      expect(events[1].eventName).toBe('agent.session.ended');
    });
  });

  describe('Event Publishing', () => {
    it('should publish start and end events in correct order', async () => {
      const session = new BasicAgentSession(
        mockCopilotClient,
        logger,
        tracer,
        eventBus,
        config
      );

      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );
      mockCopilotClient.closeSession.mockResolvedValue(Result.ok(undefined));

      await session.start();
      await session.end();

      const events = eventBus.getPublishedEvents();
      expect(events).toHaveLength(2);
      expect(events[0].eventName).toBe('agent.session.started');
      expect(events[1].eventName).toBe('agent.session.ended');
      expect(events[0].occurredAt.getTime()).toBeLessThanOrEqual(
        events[1].occurredAt.getTime()
      );
    });

    it('should include correct payload in events', async () => {
      const session = new BasicAgentSession(
        mockCopilotClient,
        logger,
        tracer,
        eventBus,
        config
      );

      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );
      mockCopilotClient.sendMessage.mockResolvedValue(
        Result.ok({ content: 'Response', finishReason: 'stop' })
      );
      mockCopilotClient.closeSession.mockResolvedValue(Result.ok(undefined));

      await session.start();
      await session.sendMessage('Test');
      await session.end();

      const events = eventBus.getPublishedEvents();

      // Start event payload
      const startEvent = events[0];
      expect((startEvent.payload as any).model).toBe('gpt-5');
      expect((startEvent.payload as any).temperature).toBe(0.7);
      expect((startEvent.payload as any).maxTokens).toBe(4096);

      // End event payload
      const endEvent = events[1];
      expect((endEvent.payload as any).messageCount).toBe(2); // 1 exchange = 2 messages
      expect((endEvent.payload as any).durationMs).toBeGreaterThanOrEqual(0);
    });
  });
});
