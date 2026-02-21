/**
 * Integration tests for BasicAgentSession with tool support
 * 
 * Tests the complete agent → tool → agent flow.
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
import { IToolRegistry } from '../../../src/tools/domain/interfaces/IToolRegistry.js';
import { Result } from '../../../src/core/types/Result.js';
import { MockAddTool, MockEchoTool, MockErrorTool } from '../../helpers/MockTools.js';

// Mock logger
class MockLogger implements ILogger {
  debug(): void {}
  info(): void {}
  warn(): void {}
  error(): void {}
}

// Mock tracer
class MockTracer implements ITracer {
  async span<T>(_name: string, fn: (span: ISpan) => Promise<T>): Promise<T> {
    const mockSpan: ISpan = {
      setAttribute: () => {},
      addEvent: () => {},
      setStatus: () => {},
      end: () => {},
    };
    return fn(mockSpan);
  }

  async childSpan<T>(_name: string, fn: (span: ISpan) => Promise<T>): Promise<T> {
    return this.span(_name, fn);
  }
}

// Mock event bus
class MockEventBus implements IEventBus {
  async publish<T>(_event: DomainEvent<T>): Promise<void> {}
  subscribe(): void {}
  unsubscribe(): void {}
}

// Mock tool registry
class MockToolRegistry implements IToolRegistry {
  private tools = new Map();

  async register(tool: any): Promise<Result<void, Error>> {
    this.tools.set(tool.name, tool);
    return Result.ok(undefined);
  }

  async unregister(toolName: string): Promise<Result<void, Error>> {
    this.tools.delete(toolName);
    return Result.ok(undefined);
  }

  async get(toolName: string): Promise<Result<any | null, Error>> {
    const tool = this.tools.get(toolName);
    return Result.ok(tool || null);
  }

  async list(): Promise<Result<any[], Error>> {
    return Result.ok(Array.from(this.tools.values()));
  }

  async listByPlugin(): Promise<Result<any[], Error>> {
    return Result.ok([]);
  }
}

// Mock Copilot client with programmable responses
class MockCopilotClient implements ICopilotClient {
  private sessionIdCounter = 0;
  private responses: AssistantResponse[] = [];
  private currentResponseIndex = 0;

  // Program responses for testing
  setResponses(responses: AssistantResponse[]): void {
    this.responses = responses;
    this.currentResponseIndex = 0;
  }

  async createSession(_config: SessionConfig): Promise<Result<string, CopilotError>> {
    this.sessionIdCounter++;
    return Result.ok(`test-session-${this.sessionIdCounter}`);
  }

  async sendMessage(
    _sessionId: string,
    _message: Message
  ): Promise<Result<AssistantResponse, CopilotError>> {
    if (this.currentResponseIndex >= this.responses.length) {
      return Result.fail(
        new CopilotError('NO_RESPONSE', 'No more programmed responses')
      );
    }

    const response = this.responses[this.currentResponseIndex];
    this.currentResponseIndex++;
    return Result.ok(response);
  }

  async closeSession(_sessionId: string): Promise<Result<void, CopilotError>> {
    return Result.ok(undefined);
  }
}

describe('BasicAgentSession with Tools', () => {
  let session: BasicAgentSession;
  let copilotClient: MockCopilotClient;
  let logger: MockLogger;
  let tracer: MockTracer;
  let eventBus: MockEventBus;
  let toolRegistry: MockToolRegistry;

  const sessionConfig: SessionConfig = {
    model: 'test-model',
    temperature: 0.7,
  };

  beforeEach(async () => {
    copilotClient = new MockCopilotClient();
    logger = new MockLogger();
    tracer = new MockTracer();
    eventBus = new MockEventBus();
    toolRegistry = new MockToolRegistry();

    // Register some tools
    await toolRegistry.register(new MockAddTool());
    await toolRegistry.register(new MockEchoTool());
    await toolRegistry.register(new MockErrorTool());
  });

  describe('tool calling flow', () => {
    it('should invoke tool and use result in conversation', async () => {
      // Setup: Agent will call 'add' tool, then respond with result
      copilotClient.setResponses([
        // First response: Tool call
        {
          content: 'Let me calculate that for you.',
          toolCalls: [
            {
              id: 'call_1',
              name: 'add',
              parameters: { a: 5, b: 3 },
            },
          ],
          finishReason: 'tool_calls',
        },
        // Second response: Final answer after tool execution
        {
          content: 'The result is 8.',
          finishReason: 'stop',
        },
      ]);

      session = new BasicAgentSession(
        copilotClient,
        logger,
        tracer,
        eventBus,
        sessionConfig,
        toolRegistry
      );

      await session.start();
      const result = await session.sendMessage('What is 5 + 3?');

      expect(result.isSuccess()).toBe(true);
      const response = result.getValue();
      expect(response.content).toBe('The result is 8.');
      expect(response.finishReason).toBe('stop');
    });

    it('should handle multiple tool calls in sequence', async () => {
      copilotClient.setResponses([
        // First: Call add tool
        {
          content: 'Calculating sum...',
          toolCalls: [
            {
              id: 'call_1',
              name: 'add',
              parameters: { a: 5, b: 3 },
            },
          ],
          finishReason: 'tool_calls',
        },
        // Second: Call echo tool with the result
        {
          content: 'Now echoing the result...',
          toolCalls: [
            {
              id: 'call_2',
              name: 'echo',
              parameters: { value: 8 },
            },
          ],
          finishReason: 'tool_calls',
        },
        // Third: Final answer
        {
          content: 'Done! The result is 8.',
          finishReason: 'stop',
        },
      ]);

      session = new BasicAgentSession(
        copilotClient,
        logger,
        tracer,
        eventBus,
        sessionConfig,
        toolRegistry
      );

      await session.start();
      const result = await session.sendMessage('Calculate and echo 5 + 3');

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().content).toBe('Done! The result is 8.');
    });

    it('should handle multiple tools called in parallel', async () => {
      copilotClient.setResponses([
        // Call two tools at once
        {
          content: 'Calling multiple tools...',
          toolCalls: [
            {
              id: 'call_1',
              name: 'add',
              parameters: { a: 5, b: 3 },
            },
            {
              id: 'call_2',
              name: 'echo',
              parameters: { message: 'hello' },
            },
          ],
          finishReason: 'tool_calls',
        },
        // Final response
        {
          content: 'Both tools executed successfully.',
          finishReason: 'stop',
        },
      ]);

      session = new BasicAgentSession(
        copilotClient,
        logger,
        tracer,
        eventBus,
        sessionConfig,
        toolRegistry
      );

      await session.start();
      const result = await session.sendMessage('Run multiple tools');

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().content).toContain('successfully');
    });
  });

  describe('tool errors', () => {
    it('should handle tool execution errors gracefully', async () => {
      copilotClient.setResponses([
        // Call error tool
        {
          content: 'Calling error tool...',
          toolCalls: [
            {
              id: 'call_1',
              name: 'error_tool',
              parameters: {},
            },
          ],
          finishReason: 'tool_calls',
        },
        // Model should acknowledge the error
        {
          content: 'The tool encountered an error.',
          finishReason: 'stop',
        },
      ]);

      session = new BasicAgentSession(
        copilotClient,
        logger,
        tracer,
        eventBus,
        sessionConfig,
        toolRegistry
      );

      await session.start();
      const result = await session.sendMessage('Call the error tool');

      // Should succeed (error handled gracefully)
      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().content).toContain('error');
    });

    it('should handle tool not found error', async () => {
      copilotClient.setResponses([
        // Call nonexistent tool
        {
          content: 'Calling nonexistent tool...',
          toolCalls: [
            {
              id: 'call_1',
              name: 'nonexistent_tool',
              parameters: {},
            },
          ],
          finishReason: 'tool_calls',
        },
        // Model acknowledges tool not found
        {
          content: 'Tool not available.',
          finishReason: 'stop',
        },
      ]);

      session = new BasicAgentSession(
        copilotClient,
        logger,
        tracer,
        eventBus,
        sessionConfig,
        toolRegistry
      );

      await session.start();
      const result = await session.sendMessage('Call nonexistent tool');

      // Should handle gracefully
      expect(result.isSuccess()).toBe(true);
    });

    it('should handle invalid parameters', async () => {
      copilotClient.setResponses([
        // Call add tool with invalid parameters (missing 'b')
        {
          content: 'Calculating...',
          toolCalls: [
            {
              id: 'call_1',
              name: 'add',
              parameters: { a: 5 }, // Missing required 'b'
            },
          ],
          finishReason: 'tool_calls',
        },
        // Model handles validation error
        {
          content: 'Invalid parameters provided.',
          finishReason: 'stop',
        },
      ]);

      session = new BasicAgentSession(
        copilotClient,
        logger,
        tracer,
        eventBus,
        sessionConfig,
        toolRegistry
      );

      await session.start();
      const result = await session.sendMessage('Add 5 to something');

      expect(result.isSuccess()).toBe(true);
    });
  });

  describe('loop protection', () => {
    it('should prevent infinite tool call loops', async () => {
      // Setup: Agent keeps requesting tool calls indefinitely
      const infiniteResponses: AssistantResponse[] = [];
      for (let i = 0; i < 10; i++) {
        infiniteResponses.push({
          content: `Iteration ${i}`,
          toolCalls: [
            {
              id: `call_${i}`,
              name: 'echo',
              parameters: { iteration: i },
            },
          ],
          finishReason: 'tool_calls',
        });
      }

      copilotClient.setResponses(infiniteResponses);

      session = new BasicAgentSession(
        copilotClient,
        logger,
        tracer,
        eventBus,
        sessionConfig,
        toolRegistry
      );

      await session.start();
      const result = await session.sendMessage('Start infinite loop');

      // Should fail with loop limit error
      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('loop limit exceeded');
      expect(result.getError().message).toContain('5');
    });
  });

  describe('session without tools', () => {
    it('should work normally without tool registry', async () => {
      copilotClient.setResponses([
        {
          content: 'Hello! How can I help you?',
          finishReason: 'stop',
        },
      ]);

      // Create session without tool registry
      session = new BasicAgentSession(
        copilotClient,
        logger,
        tracer,
        eventBus,
        sessionConfig
        // No toolRegistry parameter
      );

      await session.start();
      const result = await session.sendMessage('Hello');

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().content).toBe('Hello! How can I help you?');
    });

    it('should ignore tool calls if no registry configured', async () => {
      copilotClient.setResponses([
        {
          content: 'I would call a tool, but...',
          toolCalls: [
            {
              id: 'call_1',
              name: 'add',
              parameters: { a: 1, b: 2 },
            },
          ],
          finishReason: 'tool_calls',
        },
      ]);

      // Create session without tool registry
      session = new BasicAgentSession(
        copilotClient,
        logger,
        tracer,
        eventBus,
        sessionConfig
      );

      await session.start();
      const result = await session.sendMessage('Calculate something');

      // Should return response despite tool calls (can't execute without registry)
      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().toolCalls).toHaveLength(1);
    });
  });

  describe('conversation history', () => {
    it('should include tool calls in conversation history', async () => {
      copilotClient.setResponses([
        {
          content: 'Calculating...',
          toolCalls: [
            {
              id: 'call_1',
              name: 'add',
              parameters: { a: 5, b: 3 },
            },
          ],
          finishReason: 'tool_calls',
        },
        {
          content: 'The result is 8.',
          finishReason: 'stop',
        },
      ]);

      session = new BasicAgentSession(
        copilotClient,
        logger,
        tracer,
        eventBus,
        sessionConfig,
        toolRegistry
      );

      await session.start();
      await session.sendMessage('What is 5 + 3?');

      const historyResult = await session.getHistory();
      const history = historyResult.getValue();

      // Should have:
      // 1. User message
      // 2. Assistant message (with tool call)
      // 3. Tool result message
      // 4. Final assistant message
      expect(history.length).toBeGreaterThanOrEqual(3);
      expect(history[0].role).toBe('user');
      expect(history[0].content).toBe('What is 5 + 3?');
    });
  });
});
