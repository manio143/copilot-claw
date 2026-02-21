/**
 * BasicAgentSession tests
 * Comprehensive test suite for agent session lifecycle and state management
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
import { IEventBus } from '../../../src/core/interfaces/IEventBus.js';
import { Result } from '../../../src/core/types/Result.js';

// Mock implementations
class MockCopilotClient implements ICopilotClient {
  createSession = jest.fn<Promise<Result<string, CopilotError>>, [SessionConfig]>();
  sendMessage = jest.fn<Promise<Result<AssistantResponse, CopilotError>>, [string, Message]>();
  closeSession = jest.fn<Promise<Result<void, CopilotError>>, [string]>();
}

class MockLogger implements ILogger {
  debug = jest.fn();
  info = jest.fn();
  warn = jest.fn();
  error = jest.fn();
}

class MockTracer implements ITracer {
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

class MockEventBus implements IEventBus {
  publish = jest.fn<Promise<void>, [any]>();
  subscribe = jest.fn();
  unsubscribe = jest.fn();
}

describe('BasicAgentSession', () => {
  let mockCopilotClient: MockCopilotClient;
  let mockLogger: MockLogger;
  let mockTracer: MockTracer;
  let mockEventBus: MockEventBus;
  let config: SessionConfig;
  let session: BasicAgentSession;

  beforeEach(() => {
    mockCopilotClient = new MockCopilotClient();
    mockLogger = new MockLogger();
    mockTracer = new MockTracer();
    mockEventBus = new MockEventBus();
    config = {
      model: 'gpt-5',
      temperature: 0.7,
      maxTokens: 4096,
      systemPrompt: 'You are a helpful assistant.',
    };
    session = new BasicAgentSession(
      mockCopilotClient,
      mockLogger,
      mockTracer,
      mockEventBus,
      config
    );
  });

  describe('Lifecycle - Initial State', () => {
    it('should start from idle state', () => {
      expect(session.getState()).toBe('idle');
    });
  });

  describe('Lifecycle - start()', () => {
    it('should transition idle → running on successful start', async () => {
      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );

      expect(session.getState()).toBe('idle');

      const result = await session.start();

      expect(result.isSuccess()).toBe(true);
      expect(session.getState()).toBe('running');
      expect(mockCopilotClient.createSession).toHaveBeenCalledWith(config);
      expect(mockCopilotClient.createSession).toHaveBeenCalledTimes(1);
    });

    it('should publish SessionStartedEvent on successful start', async () => {
      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );

      await session.start();

      expect(mockEventBus.publish).toHaveBeenCalledTimes(1);
      const event = mockEventBus.publish.mock.calls[0][0];
      expect(event.eventName).toBe('agent.session.started');
      expect(event.payload.model).toBe('gpt-5');
      expect(event.payload.temperature).toBe(0.7);
    });

    it('should fail start if already running', async () => {
      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );

      await session.start();
      const secondStart = await session.start();

      expect(secondStart.isFailure()).toBe(true);
      expect(secondStart.getError().message).toContain('current state is \'running\'');
      expect(mockCopilotClient.createSession).toHaveBeenCalledTimes(1);
    });

    it('should handle Copilot session creation failure', async () => {
      const error = new CopilotError('SDK_ERROR', 'Connection failed');
      mockCopilotClient.createSession.mockResolvedValue(Result.fail(error));

      const result = await session.start();

      expect(result.isFailure()).toBe(true);
      expect(result.getError()).toBe(error);
      expect(session.getState()).toBe('idle'); // State unchanged
      expect(mockEventBus.publish).not.toHaveBeenCalled(); // No event published
    });

    it('should log start attempt', async () => {
      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );

      await session.start();

      expect(mockLogger.info).toHaveBeenCalledWith(
        'Starting agent session',
        expect.objectContaining({ model: 'gpt-5' })
      );
    });
  });

  describe('Lifecycle - sendMessage()', () => {
    beforeEach(async () => {
      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );
      await session.start();
    });

    it('should send message when running', async () => {
      const mockResponse: AssistantResponse = {
        content: 'Hello! How can I help you?',
        finishReason: 'stop',
      };
      mockCopilotClient.sendMessage.mockResolvedValue(Result.ok(mockResponse));

      const result = await session.sendMessage('Hello');

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().content).toBe('Hello! How can I help you?');
      expect(mockCopilotClient.sendMessage).toHaveBeenCalledWith(
        'copilot-session-123',
        { role: 'user', content: 'Hello' }
      );
    });

    it('should fail sendMessage if not running', async () => {
      const notStartedSession = new BasicAgentSession(
        mockCopilotClient,
        mockLogger,
        mockTracer,
        mockEventBus,
        config
      );

      const result = await notStartedSession.sendMessage('Hello');

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('not running');
      expect(mockCopilotClient.sendMessage).not.toHaveBeenCalled();
    });

    it('should accumulate message history', async () => {
      const response1: AssistantResponse = {
        content: 'Response 1',
        finishReason: 'stop',
      };
      const response2: AssistantResponse = {
        content: 'Response 2',
        finishReason: 'stop',
      };
      const response3: AssistantResponse = {
        content: 'Response 3',
        finishReason: 'stop',
      };

      mockCopilotClient.sendMessage
        .mockResolvedValueOnce(Result.ok(response1))
        .mockResolvedValueOnce(Result.ok(response2))
        .mockResolvedValueOnce(Result.ok(response3));

      await session.sendMessage('Message 1');
      await session.sendMessage('Message 2');
      await session.sendMessage('Message 3');

      const historyResult = await session.getHistory();
      expect(historyResult.isSuccess()).toBe(true);
      
      const history = historyResult.getValue();
      expect(history).toHaveLength(6); // 3 user + 3 assistant
      expect(history[0]).toEqual({ role: 'user', content: 'Message 1' });
      expect(history[1]).toEqual({ role: 'assistant', content: 'Response 1' });
      expect(history[2]).toEqual({ role: 'user', content: 'Message 2' });
      expect(history[3]).toEqual({ role: 'assistant', content: 'Response 2' });
      expect(history[4]).toEqual({ role: 'user', content: 'Message 3' });
      expect(history[5]).toEqual({ role: 'assistant', content: 'Response 3' });
    });

    it('should handle Copilot sendMessage failure', async () => {
      const error = new CopilotError('SDK_ERROR', 'Network timeout');
      mockCopilotClient.sendMessage.mockResolvedValue(Result.fail(error));

      const result = await session.sendMessage('Test');

      expect(result.isFailure()).toBe(true);
      expect(result.getError()).toBe(error);
    });

    it('should preserve history even on sendMessage failure', async () => {
      const success: AssistantResponse = {
        content: 'Success',
        finishReason: 'stop',
      };
      const error = new CopilotError('SDK_ERROR', 'Failure');

      mockCopilotClient.sendMessage
        .mockResolvedValueOnce(Result.ok(success))
        .mockResolvedValueOnce(Result.fail(error));

      await session.sendMessage('Message 1');
      await session.sendMessage('Message 2'); // This fails

      const historyResult = await session.getHistory();
      const history = historyResult.getValue();
      
      // Should have: user1, assistant1, user2 (but no assistant2 since it failed)
      expect(history).toHaveLength(3);
      expect(history[0]).toEqual({ role: 'user', content: 'Message 1' });
      expect(history[1]).toEqual({ role: 'assistant', content: 'Success' });
      expect(history[2]).toEqual({ role: 'user', content: 'Message 2' });
    });
  });

  describe('Lifecycle - getHistory()', () => {
    it('should return empty history initially', async () => {
      const result = await session.getHistory();

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toEqual([]);
    });

    it('should return empty history before start', async () => {
      const result = await session.getHistory();

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toEqual([]);
    });

    it('should preserve history across multiple exchanges', async () => {
      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );
      await session.start();

      const response1: AssistantResponse = {
        content: 'Response 1',
        finishReason: 'stop',
      };
      const response2: AssistantResponse = {
        content: 'Response 2',
        finishReason: 'stop',
      };

      mockCopilotClient.sendMessage
        .mockResolvedValueOnce(Result.ok(response1))
        .mockResolvedValueOnce(Result.ok(response2));

      await session.sendMessage('First');
      const history1 = await session.getHistory();
      expect(history1.getValue()).toHaveLength(2); // user + assistant

      await session.sendMessage('Second');
      const history2 = await session.getHistory();
      expect(history2.getValue()).toHaveLength(4); // 2 exchanges
    });
  });

  describe('Lifecycle - end()', () => {
    beforeEach(async () => {
      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );
      await session.start();
    });

    it('should transition running → stopped on successful end', async () => {
      mockCopilotClient.closeSession.mockResolvedValue(Result.ok(undefined));

      expect(session.getState()).toBe('running');

      const result = await session.end();

      expect(result.isSuccess()).toBe(true);
      expect(session.getState()).toBe('stopped');
      expect(mockCopilotClient.closeSession).toHaveBeenCalledWith(
        'copilot-session-123'
      );
    });

    it('should publish SessionEndedEvent on successful end', async () => {
      mockCopilotClient.closeSession.mockResolvedValue(Result.ok(undefined));

      await session.end();

      expect(mockEventBus.publish).toHaveBeenCalledTimes(2); // Started + Ended
      const endEvent = mockEventBus.publish.mock.calls[1][0];
      expect(endEvent.eventName).toBe('agent.session.ended');
      expect(endEvent.payload.messageCount).toBe(0);
      expect(endEvent.payload.durationMs).toBeGreaterThanOrEqual(0);
    });

    it('should fail end if not running', async () => {
      mockCopilotClient.closeSession.mockResolvedValue(Result.ok(undefined));

      await session.end();
      const secondEnd = await session.end();

      expect(secondEnd.isFailure()).toBe(true);
      expect(secondEnd.getError().message).toContain('current state is \'stopped\'');
      expect(mockCopilotClient.closeSession).toHaveBeenCalledTimes(1);
    });

    it('should transition to stopped even if closeSession fails', async () => {
      const error = new CopilotError('SDK_ERROR', 'Close failed');
      mockCopilotClient.closeSession.mockResolvedValue(Result.fail(error));

      const result = await session.end();

      expect(result.isFailure()).toBe(true);
      expect(result.getError()).toBe(error);
      expect(session.getState()).toBe('stopped'); // Still transitions (best-effort)
      expect(mockEventBus.publish).toHaveBeenCalledTimes(2); // Event still published
    });

    it('should include message count in end event', async () => {
      mockCopilotClient.closeSession.mockResolvedValue(Result.ok(undefined));

      const response: AssistantResponse = {
        content: 'Response',
        finishReason: 'stop',
      };
      mockCopilotClient.sendMessage.mockResolvedValue(Result.ok(response));

      await session.sendMessage('Test 1');
      await session.sendMessage('Test 2');
      await session.end();

      const endEvent = mockEventBus.publish.mock.calls[1][0];
      expect(endEvent.payload.messageCount).toBe(4); // 2 exchanges = 4 messages
    });
  });

  describe('State Transitions - Edge Cases', () => {
    it('should not allow sendMessage after end', async () => {
      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );
      mockCopilotClient.closeSession.mockResolvedValue(Result.ok(undefined));

      await session.start();
      await session.end();

      const result = await session.sendMessage('Test');

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('not running');
    });

    it('should not allow end before start', async () => {
      const result = await session.end();

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('current state is \'idle\'');
    });

    it('should not allow multiple start calls', async () => {
      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );

      await session.start();
      const secondStart = await session.start();
      const thirdStart = await session.start();

      expect(secondStart.isFailure()).toBe(true);
      expect(thirdStart.isFailure()).toBe(true);
      expect(mockCopilotClient.createSession).toHaveBeenCalledTimes(1);
    });
  });

  describe('Configuration', () => {
    it('should use provided config', async () => {
      const customConfig: SessionConfig = {
        model: 'claude-opus-4',
        temperature: 0.9,
        maxTokens: 2000,
        systemPrompt: 'Custom prompt',
      };

      const customSession = new BasicAgentSession(
        mockCopilotClient,
        mockLogger,
        mockTracer,
        mockEventBus,
        customConfig
      );

      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-456')
      );

      await customSession.start();

      expect(mockCopilotClient.createSession).toHaveBeenCalledWith(customConfig);
    });
  });

  describe('Error Handling', () => {
    it('should handle null Copilot session ID gracefully', async () => {
      // This is an internal consistency check
      // Manually set state without proper initialization (shouldn't happen)
      (session as any).state = 'running';
      (session as any).copilotSessionId = null;

      const result = await session.sendMessage('Test');

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('No Copilot session ID');
    });
  });

  describe('Logging', () => {
    it('should log state transitions', async () => {
      mockCopilotClient.createSession.mockResolvedValue(
        Result.ok('copilot-session-123')
      );
      mockCopilotClient.closeSession.mockResolvedValue(Result.ok(undefined));

      await session.start();
      await session.end();

      expect(mockLogger.info).toHaveBeenCalledWith(
        'Starting agent session',
        expect.any(Object)
      );
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Agent session started',
        expect.any(Object)
      );
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Ending agent session',
        expect.any(Object)
      );
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Agent session ended',
        expect.any(Object)
      );
    });
  });
});
