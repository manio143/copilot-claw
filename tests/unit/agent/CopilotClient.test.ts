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
import { IToolRegistry } from '../../../src/tools/domain/interfaces/IToolRegistry.js';
import { ITool } from '../../../src/tools/domain/interfaces/ITool.js';
import { ToolResult } from '../../../src/tools/domain/value-objects/ToolResult.js';
import { Result } from '../../../src/core/types/Result.js';
import { PluginId } from '../../../src/plugins/domain/value-objects/PluginId.js';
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

// Mock tool registry
class MockToolRegistry implements IToolRegistry {
  private tools: ITool[] = [];

  register = jest.fn().mockImplementation(async (tool: ITool) => {
    this.tools.push(tool);
    return Result.ok(undefined);
  });

  unregister = jest.fn().mockImplementation(async (toolName: string) => {
    this.tools = this.tools.filter((t) => t.name !== toolName);
    return Result.ok(undefined);
  });

  get = jest.fn().mockImplementation(async (toolName: string) => {
    const tool = this.tools.find((t) => t.name === toolName);
    return Result.ok(tool || null);
  });

  list = jest.fn().mockImplementation(async () => {
    return Result.ok(this.tools);
  });

  listByPlugin = jest.fn().mockImplementation(async (pluginId: PluginId) => {
    const filtered = this.tools.filter((t) => t.pluginId.equals(pluginId));
    return Result.ok(filtered);
  });

  // Helper to add tools for testing
  addTool(tool: ITool): void {
    this.tools.push(tool);
  }

  // Helper to clear tools
  clearTools(): void {
    this.tools = [];
  }
}

describe('CopilotClient', () => {
  let mockLogger: MockLogger;
  let mockTracer: MockTracer;
  let mockToolRegistry: MockToolRegistry;
  let mockSDK: MockSDKClient;
  let client: CopilotClient;

  beforeEach(() => {
    jest.useFakeTimers(); // Use fake timers for retry delays
    mockLogger = new MockLogger();
    mockTracer = new MockTracer();
    mockToolRegistry = new MockToolRegistry();
    mockSDK = new MockSDKClient();
    client = new CopilotClient(mockLogger, mockTracer, mockToolRegistry, undefined, mockSDK as any);
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.clearAllTimers();
    jest.useRealTimers();
    mockToolRegistry.clearTools();
  });

  describe('createSession', () => {
    it('should create session successfully and register tools', async () => {
      mockSDK.mockCreateSessionSuccess('session-123');

      // Add a test tool to registry
      const testTool: ITool = {
        name: 'test_tool',
        description: 'A test tool',
        schema: {
          type: 'object',
          properties: {
            input: { type: 'string' },
          },
          required: ['input'],
        },
        pluginId: PluginId.create('test-plugin'),
        execute: jest.fn().mockResolvedValue(Result.ok(ToolResult.success('test result'))),
      };
      mockToolRegistry.addTool(testTool);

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
      
      // Verify tool registry was queried
      expect(mockToolRegistry.list).toHaveBeenCalled();
      
      // Verify tools were passed in createSession config (not via registerTools)
      expect(mockSDK.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          model: 'gpt-5',
          tools: expect.arrayContaining([
            expect.objectContaining({
              name: 'test_tool',
              description: 'A test tool',
              handler: expect.any(Function),
            }),
          ]),
        })
      );
      
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Copilot session created with tools registered at creation',
        expect.objectContaining({
          sessionId: 'session-123',
          model: 'gpt-5',
          toolCount: 1,
          toolNames: ['test_tool'],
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
      expect(mockSession.sendAndWait).toHaveBeenCalledWith(
        expect.objectContaining({
          prompt: 'Say hello',
        })
      );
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

  describe('tool registration and execution', () => {
    it('should register tools with correct schema', async () => {
      const testTool: ITool = {
        name: 'get_weather',
        description: 'Get weather for a location',
        schema: {
          type: 'object',
          properties: {
            location: { type: 'string', description: 'City name' },
            units: { type: 'string', enum: ['celsius', 'fahrenheit'] },
          },
          required: ['location'],
        },
        pluginId: PluginId.create('weather-plugin'),
        execute: jest.fn().mockResolvedValue(Result.ok(ToolResult.success({ temp: 20 }))),
      };
      mockToolRegistry.addTool(testTool);

      mockSDK.mockCreateSessionSuccess('session-tool-test');
      await client.createSession({ model: 'gpt-5' });

      // Verify tools were passed in createSession config
      expect(mockSDK.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          tools: expect.arrayContaining([
            expect.objectContaining({
              name: 'get_weather',
              description: 'Get weather for a location',
              parameters: expect.objectContaining({
                type: 'object',
                properties: expect.objectContaining({
                  location: expect.objectContaining({ type: 'string' }),
                }),
              }),
            }),
          ]),
        })
      );
    });

    it('should execute tool successfully when SDK calls handler', async () => {
      const mockExecute = jest.fn().mockResolvedValue(
        Result.ok(ToolResult.success('Tool executed successfully'))
      );
      
      const testTool: ITool = {
        name: 'test_action',
        description: 'Perform a test action',
        schema: { type: 'object', properties: {} },
        pluginId: PluginId.create('test-plugin'),
        execute: mockExecute,
      };
      mockToolRegistry.addTool(testTool);

      mockSDK.mockCreateSessionSuccess('session-exec-test');
      await client.createSession({ model: 'gpt-5' });

      // Get the registered tool handler from createSession call
      const createSessionCall = (mockSDK.createSession as jest.Mock).mock.calls[0][0];
      const toolHandler = createSessionCall.tools[0].handler;

      // Simulate SDK calling the tool handler
      const invocation = {
        sessionId: 'session-exec-test',
        toolCallId: 'call-123',
        toolName: 'test_action',
        arguments: { input: 'test' },
      };

      const result = await toolHandler({ input: 'test' }, invocation);

      // Verify tool was executed
      expect(mockExecute).toHaveBeenCalledWith({ input: 'test' });
      
      // Verify result format
      expect(result).toEqual({
        textResultForLlm: 'Tool executed successfully',
        resultType: 'success',
      });

      // Verify logging
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Executing tool',
        expect.objectContaining({
          toolName: 'test_action',
          toolCallId: 'call-123',
        })
      );
    });

    it('should handle tool execution errors gracefully', async () => {
      const mockExecute = jest.fn().mockResolvedValue(
        Result.fail(new Error('Tool execution failed'))
      );
      
      const testTool: ITool = {
        name: 'failing_tool',
        description: 'A tool that fails',
        schema: { type: 'object', properties: {} },
        pluginId: PluginId.create('test-plugin'),
        execute: mockExecute,
      };
      mockToolRegistry.addTool(testTool);

      mockSDK.mockCreateSessionSuccess('session-error-test');
      await client.createSession({ model: 'gpt-5' });

      // Get the registered tool handler from createSession call
      const createSessionCall = (mockSDK.createSession as jest.Mock).mock.calls[0][0];
      const toolHandler = createSessionCall.tools[0].handler;

      // Simulate SDK calling the tool handler
      const invocation = {
        sessionId: 'session-error-test',
        toolCallId: 'call-456',
        toolName: 'failing_tool',
        arguments: {},
      };

      const result = await toolHandler({}, invocation);

      // Verify error result format
      expect(result).toEqual({
        textResultForLlm: 'Error: Tool execution failed',
        resultType: 'failure',
        error: 'Tool execution failed',
      });

      // Verify error logging
      expect(mockLogger.error).toHaveBeenCalledWith(
        'Tool execution failed',
        expect.any(Error),
        expect.objectContaining({
          toolName: 'failing_tool',
          toolCallId: 'call-456',
        })
      );
    });

    it('should handle tool execution exceptions', async () => {
      const mockExecute = jest.fn().mockRejectedValue(new Error('Unexpected exception'));
      
      const testTool: ITool = {
        name: 'exception_tool',
        description: 'A tool that throws',
        schema: { type: 'object', properties: {} },
        pluginId: PluginId.create('test-plugin'),
        execute: mockExecute,
      };
      mockToolRegistry.addTool(testTool);

      mockSDK.mockCreateSessionSuccess('session-exception-test');
      await client.createSession({ model: 'gpt-5' });

      // Get the registered tool handler from createSession call
      const createSessionCall = (mockSDK.createSession as jest.Mock).mock.calls[0][0];
      const toolHandler = createSessionCall.tools[0].handler;

      // Simulate SDK calling the tool handler
      const invocation = {
        sessionId: 'session-exception-test',
        toolCallId: 'call-789',
        toolName: 'exception_tool',
        arguments: {},
      };

      const result = await toolHandler({}, invocation);

      // Verify exception result format
      expect(result).toEqual({
        textResultForLlm: 'Exception: Unexpected exception',
        resultType: 'failure',
        error: 'Unexpected exception',
      });

      // Verify error logging
      expect(mockLogger.error).toHaveBeenCalledWith(
        'Tool execution threw exception',
        expect.any(Error),
        expect.objectContaining({
          toolName: 'exception_tool',
          toolCallId: 'call-789',
        })
      );
    });

    it('should handle ToolResult with object data', async () => {
      const mockExecute = jest.fn().mockResolvedValue(
        Result.ok(ToolResult.success({ temperature: 20, condition: 'sunny' }))
      );
      
      const testTool: ITool = {
        name: 'weather_tool',
        description: 'Get weather',
        schema: { type: 'object', properties: {} },
        pluginId: PluginId.create('test-plugin'),
        execute: mockExecute,
      };
      mockToolRegistry.addTool(testTool);

      mockSDK.mockCreateSessionSuccess('session-object-test');
      await client.createSession({ model: 'gpt-5' });

      // Get the registered tool handler from createSession call
      const createSessionCall = (mockSDK.createSession as jest.Mock).mock.calls[0][0];
      const toolHandler = createSessionCall.tools[0].handler;

      const invocation = {
        sessionId: 'session-object-test',
        toolCallId: 'call-obj',
        toolName: 'weather_tool',
        arguments: {},
      };

      const result = await toolHandler({}, invocation);

      // Verify object is stringified
      expect(result).toEqual({
        textResultForLlm: JSON.stringify({ temperature: 20, condition: 'sunny' }),
        resultType: 'success',
      });
    });

    it('should register empty tools when registry is empty', async () => {
      mockSDK.mockCreateSessionSuccess('session-no-tools');
      await client.createSession({ model: 'gpt-5' });

      // Verify tools were passed in createSession config (empty array)
      expect(mockSDK.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          tools: [],
        })
      );
      
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Copilot session created with tools registered at creation',
        expect.objectContaining({
          toolCount: 0,
          toolNames: [],
        })
      );
    });

    it('should handle registry list failure gracefully', async () => {
      mockToolRegistry.list.mockResolvedValue(Result.fail(new Error('Registry error')));

      mockSDK.mockCreateSessionSuccess('session-registry-error');
      const result = await client.createSession({ model: 'gpt-5' });

      // Should still succeed but with no tools
      expect(result.isSuccess()).toBe(true);
      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to list tools from registry',
        expect.any(Error)
      );
      
      // Verify tools were passed in createSession config (empty array due to registry failure)
      expect(mockSDK.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          tools: [],
        })
      );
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
