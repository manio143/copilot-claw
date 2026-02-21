/**
 * CopilotClient Tests
 * Comprehensive test suite for Copilot SDK wrapper
 */

// Mock the SDK before importing anything else
jest.mock('@github/copilot-sdk');

import { CopilotClient } from '../../../src/agent/infrastructure/CopilotClient.js';
import { SessionConfig } from '../../../src/agent/domain/interfaces/ICopilotClient.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer.js';
import {
  MockSDKClient,
  MockCopilotSession,
  createMockAssistantMessage,
} from '../../helpers/MockCopilotSDK.js';

// Mock logger
class MockLogger implements ILogger {
  debug = jest.fn();
  info = jest.fn();
  warn = jest.fn();
  error = jest.fn();
}

// Mock tracer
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

describe('CopilotClient', () => {
  let mockLogger: MockLogger;
  let mockTracer: MockTracer;
  let mockSDK: MockSDKClient;
  let client: CopilotClient;

  beforeEach(() => {
    jest.useFakeTimers(); // Use fake timers for retry delays
    mockLogger = new MockLogger();
    mockTracer = new MockTracer();
    mockSDK = new MockSDKClient();
    client = new CopilotClient(mockLogger, mockTracer, mockSDK as any);
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  describe('createSession', () => {
    it('should create session successfully', async () => {
      mockSDK.mockCreateSessionSuccess('session-123');

      const config: SessionConfig = {
        model: 'gpt-5',
        temperature: 0.7,
        maxTokens: 4096,
      };

      const result = await client.createSession(config);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toBe('session-123');
      expect(mockSDK.start).toHaveBeenCalledTimes(1);
      expect(mockSDK.createSession).toHaveBeenCalledTimes(1);
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Copilot session created',
        expect.objectContaining({
          sessionId: 'session-123',
          model: 'gpt-5',
        })
      );
    });

    it('should fail when SDK throws error', async () => {
      mockSDK.mockCreateSessionFailure(new Error('Auth failed'));

      const config: SessionConfig = { model: 'gpt-5' };
      const result = await client.createSession(config);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('SDK_ERROR');
      expect(result.getError().message).toBe('Auth failed');
      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to create Copilot session',
        expect.any(Error),
        expect.any(Object)
      );
    });

    it('should retry on transient errors', async () => {
      mockSDK.mockCreateSessionRetry(1, 'session-456');

      const config: SessionConfig = { model: 'gpt-5' };
      const resultPromise = client.createSession(config);

      // Fast-forward through retry delays - use async version to handle promises
      await jest.runAllTimersAsync();

      const result = await resultPromise;

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toBe('session-456');
      expect(mockSDK.createSession).toHaveBeenCalledTimes(2); // Initial + 1 retry
      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Retrying operation'),
        expect.any(Object)
      );
    });

    it('should fail after max retries', async () => {
      // Fail 4 times (more than MAX_RETRIES=3)
      mockSDK.createSession
        .mockRejectedValueOnce(new Error('Temporary failure'))
        .mockRejectedValueOnce(new Error('Temporary failure'))
        .mockRejectedValueOnce(new Error('Temporary failure'))
        .mockRejectedValueOnce(new Error('Temporary failure'));

      const config: SessionConfig = { model: 'gpt-5' };
      const resultPromise = client.createSession(config);

      // Fast-forward through all retry delays - use async version
      await jest.runAllTimersAsync();

      const result = await resultPromise;

      expect(result.isFailure()).toBe(true);
      expect(mockSDK.createSession).toHaveBeenCalledTimes(4); // Initial + 3 retries
    });

    it('should include temperature in config', async () => {
      mockSDK.mockCreateSessionSuccess();

      const config: SessionConfig = {
        model: 'gpt-5',
        temperature: 0.5,
      };

      await client.createSession(config);

      expect(mockSDK.createSession).toHaveBeenCalled();
    });

    it('should include maxTokens in config', async () => {
      mockSDK.mockCreateSessionSuccess();

      const config: SessionConfig = {
        model: 'gpt-5',
        maxTokens: 2000,
      };

      await client.createSession(config);

      expect(mockSDK.createSession).toHaveBeenCalled();
    });

    it('should store session in map', async () => {
      const mockSession = mockSDK.mockCreateSessionSuccess('session-789');

      const config: SessionConfig = { model: 'gpt-5' };
      await client.createSession(config);

      // Mock a successful response
      const mockResponse = createMockAssistantMessage('Hello!');
      mockSession.sendAndWait.mockResolvedValue(mockResponse);

      // Verify session is stored by attempting to send message
      const sendResult = await client.sendMessage('session-789', {
        role: 'user',
        content: 'test',
      });

      // Should succeed because session exists
      expect(sendResult.isSuccess()).toBe(true);
      expect(mockSession.sendAndWait).toHaveBeenCalled();
    });
  });

  describe('sendMessage', () => {
    let sessionId: string;
    let mockSession: MockCopilotSession;

    beforeEach(async () => {
      sessionId = 'test-session';
      mockSession = mockSDK.mockCreateSessionSuccess(sessionId);
      await client.createSession({ model: 'gpt-5' });
    });

    it('should send message successfully', async () => {
      const mockResponse = createMockAssistantMessage('Hello!');
      mockSession.sendAndWait.mockResolvedValue(mockResponse);

      const result = await client.sendMessage(sessionId, {
        role: 'user',
        content: 'Say hello',
      });

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().content).toBe('Hello!');
      expect(result.getValue().finishReason).toBe('stop');
      expect(mockSession.sendAndWait).toHaveBeenCalledWith({
        prompt: 'Say hello',
      });
    });

    it('should return tool calls if present', async () => {
      const mockResponse = createMockAssistantMessage('Using tool', {
        toolCalls: [
          {
            id: 'call-123',
            name: 'get_weather',
            arguments: { location: 'London' },
          },
        ],
        finishReason: 'tool_calls',
      });
      mockSession.sendAndWait.mockResolvedValue(mockResponse);

      const result = await client.sendMessage(sessionId, {
        role: 'user',
        content: 'What is the weather?',
      });

      expect(result.isSuccess()).toBe(true);
      const response = result.getValue();
      expect(response.toolCalls).toHaveLength(1);
      expect(response.toolCalls![0].name).toBe('get_weather');
      expect(response.finishReason).toBe('tool_calls');
    });

    it('should handle finish reason "stop"', async () => {
      const mockResponse = createMockAssistantMessage('Done', {
        finishReason: 'stop',
      });
      mockSession.sendAndWait.mockResolvedValue(mockResponse);

      const result = await client.sendMessage(sessionId, {
        role: 'user',
        content: 'test',
      });

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().finishReason).toBe('stop');
    });

    it('should handle finish reason "tool_calls"', async () => {
      const mockResponse = createMockAssistantMessage('Tool call', {
        toolCalls: [{ id: '1', name: 'test', arguments: {} }],
        finishReason: 'tool_calls',
      });
      mockSession.sendAndWait.mockResolvedValue(mockResponse);

      const result = await client.sendMessage(sessionId, {
        role: 'user',
        content: 'test',
      });

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().finishReason).toBe('tool_calls');
    });

    it('should fail when session not found', async () => {
      const result = await client.sendMessage('non-existent-session', {
        role: 'user',
        content: 'test',
      });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('SESSION_NOT_FOUND');
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Attempted to send message to non-existent session',
        expect.any(Object)
      );
    });

    it('should handle SDK errors', async () => {
      // Use a non-retryable error (e.g., invalid request)
      mockSession.sendAndWait.mockRejectedValue(new Error('Invalid request format'));

      const result = await client.sendMessage(sessionId, {
        role: 'user',
        content: 'test',
      });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('SDK_ERROR');
      expect(result.getError().message).toBe('Invalid request format');
    });

    it('should retry on transient errors', async () => {
      const mockResponse = createMockAssistantMessage('Success after retry');
      mockSession.sendAndWait
        .mockRejectedValueOnce(new Error('Temporary failure'))
        .mockResolvedValueOnce(mockResponse);

      const resultPromise = client.sendMessage(sessionId, {
        role: 'user',
        content: 'test',
      });

      // Fast-forward through retry delay - use async version
      await jest.runAllTimersAsync();

      const result = await resultPromise;

      expect(result.isSuccess()).toBe(true);
      expect(mockSession.sendAndWait).toHaveBeenCalledTimes(2);
    });

    it('should convert unknown errors', async () => {
      mockSession.sendAndWait.mockRejectedValue('string error');

      const result = await client.sendMessage(sessionId, {
        role: 'user',
        content: 'test',
      });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('UNKNOWN_ERROR');
      expect(result.getError().message).toBe('string error');
    });
  });

  describe('closeSession', () => {
    let sessionId: string;
    let mockSession: MockCopilotSession;

    beforeEach(async () => {
      sessionId = 'test-session';
      mockSession = mockSDK.mockCreateSessionSuccess(sessionId);
      await client.createSession({ model: 'gpt-5' });
    });

    it('should close session successfully', async () => {
      const result = await client.closeSession(sessionId);

      expect(result.isSuccess()).toBe(true);
      expect(mockSession.destroy).toHaveBeenCalled();
      expect(mockLogger.info).toHaveBeenCalledWith('Copilot session closed', {
        sessionId,
      });
    });

    it('should fail when session not found', async () => {
      const result = await client.closeSession('non-existent-session');

      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('SESSION_NOT_FOUND');
    });

    it('should remove session from map', async () => {
      await client.closeSession(sessionId);

      // Try to send message to closed session
      const sendResult = await client.sendMessage(sessionId, {
        role: 'user',
        content: 'test',
      });

      expect(sendResult.isFailure()).toBe(true);
      expect(sendResult.getError().code).toBe('SESSION_NOT_FOUND');
    });

    it('should handle SDK close errors', async () => {
      mockSession.destroy.mockRejectedValue(new Error('Close failed'));

      const result = await client.closeSession(sessionId);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toBe('Close failed');
    });
  });

  describe('error conversion', () => {
    it('should convert Error to CopilotError', async () => {
      // Use a non-retryable error (auth error) to test immediate failure
      mockSDK.mockCreateSessionFailure(new Error('Authentication failed'));

      const result = await client.createSession({ model: 'gpt-5' });

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error.code).toBe('SDK_ERROR');
      expect(error.message).toBe('Authentication failed');
    });

    it('should convert unknown types to CopilotError', async () => {
      // String errors are not retryable, will fail immediately
      mockSDK.createSession.mockRejectedValue('string error');

      const result = await client.createSession({ model: 'gpt-5' });

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error.code).toBe('UNKNOWN_ERROR');
      expect(error.message).toBe('string error');
    });

    it('should preserve status codes', async () => {
      const errorWithStatus = new Error('Rate limited') as any;
      errorWithStatus.statusCode = 429;
      mockSDK.mockCreateSessionFailure(errorWithStatus);

      const config: SessionConfig = { model: 'gpt-5' };
      const resultPromise = client.createSession(config);

      // Fast-forward through any retry delays - use async version
      await jest.runAllTimersAsync();

      const result = await resultPromise;

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error.statusCode).toBe(429);
      expect(error.code).toBe('RATE_LIMIT');
    });
  });

  describe('cleanup', () => {
    it('should close all sessions on cleanup', async () => {
      // Create multiple sessions
      const session1 = mockSDK.mockCreateSessionSuccess('session-1');
      await client.createSession({ model: 'gpt-5' });

      mockSDK.createSession.mockResolvedValue(new MockCopilotSession('session-2'));
      await client.createSession({ model: 'gpt-5' });

      // Cleanup
      await client.cleanup();

      expect(session1.destroy).toHaveBeenCalled();
      expect(mockSDK.stop).toHaveBeenCalled();
      expect(mockLogger.info).toHaveBeenCalledWith('Copilot SDK client stopped');
    });
  });
});
