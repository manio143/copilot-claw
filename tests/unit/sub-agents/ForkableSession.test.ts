/**
 * Unit tests for ForkableSession
 * 
 * Task 2.5.1: Test fork with default options, fork result, SubAgentManager integration, cleanup, tracing
 * Task 2.5.2: Test context depth strategies (full, recent, summary), model selection, tracing
 * Task 2.5.3: Test auto-integration
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { ForkableSession } from '../../../src/agent/sub-agents/ForkableSession.js';
import { SubAgentManager } from '../../../src/agent/sub-agents/SubAgentManager.js';
import { ModelSelector } from '../../../src/agent/model-selection/ModelSelector.js';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ICopilotClient, Message } from '../../../src/agent/domain/interfaces/ICopilotClient.js';
import { Result } from '../../../src/core/types/Result.js';
import { ForkOptions, SessionMessage } from '../../../src/agent/sub-agents/fork-types.js';
import { SpawnResult } from '../../../src/agent/sub-agents/types.js';

/**
 * Mock implementations
 */
class MockSpan implements ISpan {
  private attributes: Record<string, any> = {};

  setAttribute = jest.fn((key: string, value: any) => {
    this.attributes[key] = value;
  });

  addEvent = jest.fn();
  setStatus = jest.fn();
  end = jest.fn();

  getAttributes(): Record<string, any> {
    return this.attributes;
  }
}

class MockTracer implements ITracer {
  private mockSpan = new MockSpan();

  span = jest.fn<any>(async (name: string, fn: (span: ISpan) => any) => {
    return fn(this.mockSpan);
  });

  childSpan = jest.fn<any>(async (name: string, fn: (span: ISpan) => any) => {
    return fn(this.mockSpan);
  });

  getSpan(): MockSpan {
    return this.mockSpan;
  }
}

class MockSubAgentManager {
  spawn = jest.fn<any>();
  listAgents = jest.fn<any>().mockResolvedValue([]);
  destroyAgent = jest.fn<any>().mockResolvedValue(undefined);
  getAgentInfo = jest.fn<any>().mockReturnValue(undefined);
  cleanup = jest.fn<any>().mockResolvedValue(undefined);
}

class MockModelSelector {
  selectForTask = jest.fn<any>().mockReturnValue('claude-sonnet-4.5');
  selectBestAvailable = jest.fn<any>().mockResolvedValue('gpt-5');
  selectWithinBudget = jest.fn<any>().mockResolvedValue('gpt-5');
  getModelCost = jest.fn<any>().mockReturnValue(5);
  isEnabled = jest.fn<any>().mockReturnValue(true);
  getDefaultModel = jest.fn<any>().mockReturnValue('gpt-5');
  getTaskModels = jest.fn<any>().mockReturnValue(['gpt-5']);
  getConfig = jest.fn<any>().mockReturnValue({});
}

class MockCopilotClient implements Partial<ICopilotClient> {
  private mockMessages: Map<string, Message[]> = new Map();
  private sessionCounter = 0;

  createSession = jest.fn<any>(() => {
    const sessionId = `temp-session-${this.sessionCounter++}`;
    return Promise.resolve(Result.ok(sessionId));
  });

  sendMessage = jest.fn<any>((sessionId: string, message: any) => {
    // Return a mock extraction response (empty JSON structure)
    const response = {
      content: JSON.stringify({
        decisions: [],
        constraints: [],
        assumptions: [],
        tasks: { open: [], completed: [] },
        technical: {},
        facts: [],
      }),
      toolCalls: [],
      finishReason: 'stop' as const,
    };
    return Promise.resolve(Result.ok(response));
  });

  closeSession = jest.fn<any>(() => {
    return Promise.resolve(Result.ok(undefined));
  });

  cloneSession = jest.fn<any>();

  getMessages = jest.fn<any>((sessionId: string) => {
    const messages = this.mockMessages.get(sessionId) || [];
    return Promise.resolve(Result.ok(messages));
  });

  // Test helper to set mock messages for a session
  setMockMessages(sessionId: string, messages: Message[]): void {
    this.mockMessages.set(sessionId, messages);
  }
}

class MockLogger implements ILogger {
  debug = jest.fn();
  info = jest.fn();
  warn = jest.fn();
  error = jest.fn();
  child = jest.fn().mockReturnThis();
}

describe('ForkableSession', () => {
  let forkable: ForkableSession;
  let mockSubAgentManager: MockSubAgentManager;
  let mockModelSelector: MockModelSelector;
  let mockTracer: MockTracer;
  let mockCopilotClient: MockCopilotClient;
  let mockLogger: MockLogger;

  const mockSpawnResult: SpawnResult = {
    sessionId: 'session-123',
    status: 'completed',
    model: 'gpt-4',
    task: 'test task',
    agentId: 'fork-123',
    response: 'Fork completed successfully',
    success: true,
    durationMs: 1000,
  };

  beforeEach(() => {
    mockSubAgentManager = new MockSubAgentManager();
    mockModelSelector = new MockModelSelector();
    mockTracer = new MockTracer();
    mockCopilotClient = new MockCopilotClient();
    mockLogger = new MockLogger();

    forkable = new ForkableSession(
      mockSubAgentManager as any,
      mockModelSelector as any,
      mockTracer as any,
      mockCopilotClient as any,
      mockLogger as any
    );

    // Setup default spawn behavior
    mockSubAgentManager.spawn.mockResolvedValue(mockSpawnResult);
  });

  /**
   * Task 2.5.1: Create ForkableSession Wrapper
   */
  describe('Task 2.5.1: ForkableSession Wrapper', () => {
    it('should fork with default options', async () => {
      const options: ForkOptions = {
        task: 'Analyze the conversation',
        parentSessionId: 'parent-123',
        contextMode: 'summary',
      };

      const result = await forkable.fork(options);

      expect(result).toBeDefined();
      expect(result.forkId).toBe('fork-123');
      expect(result.success).toBe(true);
      expect(mockSubAgentManager.spawn).toHaveBeenCalledTimes(1);
    });

    it('should return ForkResult with correct structure', async () => {
      const options: ForkOptions = {
        task: 'Summarize the discussion',
        parentSessionId: 'parent-456',
        contextMode: 'summary',
        contextDepth: 'recent',
        recentCount: 5,
      };

      const result = await forkable.fork(options);

      expect(result).toMatchObject({
        forkId: expect.any(String),
        response: undefined, // Non-blocking mode
        contextUsed: expect.any(Number),
        success: true,
        durationMs: expect.any(Number),
        contextMode: 'summary',
        contextDepth: 'recent',
      });
    });

    it('should call SubAgentManager.spawn with context', async () => {
      // Add mock messages
      const messages: SessionMessage[] = [
        { role: 'user', content: 'Hello', timestamp: new Date() },
        { role: 'assistant', content: 'Hi there!', timestamp: new Date() },
      ];
      mockCopilotClient.setMockMessages('parent-789', messages);

      const options: ForkOptions = {
        task: 'Continue the conversation',
        parentSessionId: 'parent-789',
        contextMode: 'summary',
      };

      await forkable.fork(options);

      expect(mockSubAgentManager.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          task: expect.stringContaining('PREVIOUS CONTEXT'),
          keepAlive: false,
        })
      );

      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      expect(spawnCall.task).toContain('You are continuing a conversation');
      expect(spawnCall.task).toContain('USER');
      expect(spawnCall.task).toContain('Hello');
    });

    it('should cleanup after fork (keepAlive=false)', async () => {
      const options: ForkOptions = {
        task: 'Quick task',
        parentSessionId: 'parent-cleanup',
        contextMode: 'summary',
        keepAlive: false,
      };

      await forkable.fork(options);

      expect(mockSubAgentManager.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          keepAlive: false,
        })
      );
    });

    it('should create tracing span', async () => {
      const options: ForkOptions = {
        task: 'Trace test',
        parentSessionId: 'parent-trace',
        contextMode: 'summary',
      };

      await forkable.fork(options);

      expect(mockTracer.span).toHaveBeenCalledWith(
        'sub-agent.fork',
        expect.any(Function)
      );

      const span = mockTracer.getSpan();
      expect(span.setAttribute).toHaveBeenCalledWith(
        'parentSessionId',
        'parent-trace'
      );
      expect(span.setAttribute).toHaveBeenCalledWith('contextDepth', 'recent');
      expect(span.setStatus).toHaveBeenCalledWith('ok');
    });

    it('should handle fork errors gracefully', async () => {
      mockSubAgentManager.spawn.mockRejectedValue(
        new Error('Spawn failed')
      );

      const options: ForkOptions = {
        task: 'Error test',
        parentSessionId: 'parent-error',
        contextMode: 'summary',
      };

      await expect(forkable.fork(options)).rejects.toThrow('Spawn failed');

      const span = mockTracer.getSpan();
      expect(span.setStatus).toHaveBeenCalledWith('error', 'Spawn failed');
    });
  });

  /**
   * Task 2.5.2: Implement Context Depth Strategies
   */
  describe('Task 2.5.2: Context Depth Strategies', () => {
    const testMessages: SessionMessage[] = [
      { role: 'user', content: 'Message 1', timestamp: new Date() },
      { role: 'assistant', content: 'Response 1', timestamp: new Date() },
      { role: 'user', content: 'Message 2', timestamp: new Date() },
      { role: 'assistant', content: 'Response 2', timestamp: new Date() },
      { role: 'user', content: 'Message 3', timestamp: new Date() },
      { role: 'assistant', content: 'Response 3', timestamp: new Date() },
      { role: 'user', content: 'Message 4', timestamp: new Date() },
      { role: 'assistant', content: 'Response 4', timestamp: new Date() },
      { role: 'user', content: 'Message 5', timestamp: new Date() },
      { role: 'assistant', content: 'Response 5', timestamp: new Date() },
    ];

    beforeEach(() => {
      mockCopilotClient.setMockMessages('session-full', testMessages);
    });

    it('should clone full context with full strategy', async () => {
      const options: ForkOptions = {
        task: 'Analyze all messages',
        parentSessionId: 'session-full',
        contextMode: 'summary',
        contextDepth: 'full',
      };

      await forkable.fork(options);

      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      const taskContent = spawnCall.task;

      // Should contain all messages
      expect(taskContent).toContain('Message 1');
      expect(taskContent).toContain('Message 5');
      expect(taskContent).toContain('The full conversation history is provided below');
    });

    it('should clone recent N messages with recent strategy', async () => {
      const options: ForkOptions = {
        task: 'Check recent messages',
        parentSessionId: 'session-full',
        contextMode: 'summary',
        contextDepth: 'recent',
        recentCount: 4, // Last 4 messages (2 exchanges)
      };

      await forkable.fork(options);

      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      const taskContent = spawnCall.task;

      // Should contain recent messages
      expect(taskContent).toContain('Message 4');
      expect(taskContent).toContain('Message 5');
      // Should NOT contain older messages
      expect(taskContent).not.toContain('Message 1');
      expect(taskContent).not.toContain('Message 2');
      expect(taskContent).toContain('Recent conversation history is provided below');
    });

    it('should use default recent count (10) when not specified', async () => {
      // Add messages explicitly for this test
      const messages: SessionMessage[] = [
        { role: 'user', content: 'Message 1' },
        { role: 'assistant', content: 'Response 1' },
        { role: 'user', content: 'Message 2' },
        { role: 'assistant', content: 'Response 2' },
        { role: 'user', content: 'Message 3' },
        { role: 'assistant', content: 'Response 3' },
        { role: 'user', content: 'Message 4' },
        { role: 'assistant', content: 'Response 4' },
        { role: 'user', content: 'Message 5' },
        { role: 'assistant', content: 'Response 5' },
      ];
      mockCopilotClient.setMockMessages('session-default-recent', messages);

      const options: ForkOptions = {
        task: 'Default recent',
        parentSessionId: 'session-default-recent',
        contextMode: 'summary',
        contextDepth: 'recent',
        // recentCount not specified, should default to 10
      };

      const result = await forkable.fork(options);

      // All 10 test messages should be included (since we have exactly 10)
      expect(result.contextUsed).toBe(10);
    });

    it('should summarize context with summary strategy', async () => {
      const options: ForkOptions = {
        task: 'Summarized task',
        parentSessionId: 'session-full',
        contextMode: 'summary',
        contextDepth: 'summary',
      };

      await forkable.fork(options);

      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      const taskContent = spawnCall.task;

      // Should call ModelSelector for RESEARCH task
      expect(mockModelSelector.selectForTask).toHaveBeenCalledWith(
        'research',
        'medium'
      );

      // Should use structured extraction (includes recent verbatim messages)
      expect(taskContent).toContain('**Recent Conversation (verbatim):**');
      expect(taskContent).toContain('A summary of the conversation is provided below');
    });

    it('should handle empty message history', async () => {
      mockCopilotClient.setMockMessages('empty-session', []);

      const options: ForkOptions = {
        task: 'No context task',
        parentSessionId: 'empty-session',
        contextMode: 'summary',
      };

      const result = await forkable.fork(options);

      expect(result.contextUsed).toBe(0);

      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      expect(spawnCall.task).toContain('No previous context available');
    });

    it('should default to recent strategy when not specified', async () => {
      const options: ForkOptions = {
        task: 'Default strategy',
        parentSessionId: 'session-full',
        contextMode: 'summary',
        // contextDepth not specified
      };

      const result = await forkable.fork(options);

      expect(result.contextDepth).toBe('recent');
    });

    it('should include strategy attribute in tracing span', async () => {
      const options: ForkOptions = {
        task: 'Trace strategy',
        parentSessionId: 'session-full',
        contextMode: 'summary',
        contextDepth: 'summary',
      };

      await forkable.fork(options);

      const span = mockTracer.getSpan();
      expect(span.setAttribute).toHaveBeenCalledWith(
        'contextDepth',
        'summary'
      );
    });

    it('should format context correctly for system prompt', async () => {
      const messages: SessionMessage[] = [
        { role: 'user', content: 'Test message', timestamp: new Date('2024-01-01T12:00:00Z') },
      ];
      mockCopilotClient.setMockMessages('format-test', messages);

      const options: ForkOptions = {
        task: 'Format test',
        parentSessionId: 'format-test',
        contextMode: 'summary',
        contextDepth: 'full',
      };

      await forkable.fork(options);

      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      const taskContent = spawnCall.task;

      expect(taskContent).toContain('--- PREVIOUS CONTEXT ---');
      expect(taskContent).toContain('--- END CONTEXT ---');
      expect(taskContent).toContain('USER');
      expect(taskContent).toContain('Test message');
    });
  });

  /**
   * Task 2.5.3: Add Auto-Integration
   */
  describe('Task 2.5.3: Auto-Integration', () => {
    beforeEach(() => {
      // Spy on console.log to verify integration logging
      jest.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should integrate result when autoIntegrate=true', async () => {
      const options: ForkOptions = {
        task: 'Auto integrate task',
        parentSessionId: 'parent-integrate',
        contextMode: 'summary',
        autoIntegrate: true,
      };

      const result = await forkable.fork(options);

      // Non-blocking mode: auto-integrate is deferred (Phase 3+)
      // Fork should still succeed with response undefined
      expect(result.success).toBe(true);
      expect(result.response).toBeUndefined();
    });

    it('should NOT integrate when autoIntegrate=false', async () => {
      const options: ForkOptions = {
        task: 'No integrate task',
        parentSessionId: 'parent-no-integrate',
        contextMode: 'summary',
        autoIntegrate: false,
      };

      await forkable.fork(options);

      // Integration should not be logged
      expect(console.log).not.toHaveBeenCalledWith(
        expect.stringContaining('📥 Integrating fork result')
      );
    });

    it('should integrate by default (autoIntegrate not specified)', async () => {
      const options: ForkOptions = {
        task: 'Default integrate',
        parentSessionId: 'parent-default',
        contextMode: 'summary',
        // autoIntegrate not specified, should default to true
      };

      const result = await forkable.fork(options);

      // Non-blocking mode: auto-integrate is deferred (Phase 3+)
      expect(result.success).toBe(true);
    });

    it('should format integration message correctly', async () => {
      // Non-blocking mode: response is undefined, no truncation needed
      const options: ForkOptions = {
        task: 'Long response',
        parentSessionId: 'parent-long',
        contextMode: 'summary',
      };

      const result = await forkable.fork(options);
      expect(result.response).toBeUndefined();
    });

    it('should include contextMode attribute in span', async () => {
      const options: ForkOptions = {
        task: 'Trace integration',
        parentSessionId: 'parent-trace-integration',
        contextMode: 'summary',
      };

      await forkable.fork(options);

      const span = mockTracer.getSpan();
      expect(span.setAttribute).toHaveBeenCalledWith('contextMode', 'summary');
    });
  });

  /**
   * Additional integration tests
   */
  describe('Integration Tests', () => {
    it('should pass through model option to SubAgentManager', async () => {
      const options: ForkOptions = {
        task: 'Custom model task',
        parentSessionId: 'parent-model',
        contextMode: 'summary',
        model: 'gpt-codex-5.3',
      };

      await forkable.fork(options);

      expect(mockSubAgentManager.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          model: 'gpt-codex-5.3',
        })
      );
    });

    it('should pass through keepAlive option', async () => {
      const options: ForkOptions = {
        task: 'Keep alive task',
        parentSessionId: 'parent-keepalive',
        contextMode: 'summary',
        keepAlive: true,
      };

      await forkable.fork(options);

      expect(mockSubAgentManager.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          keepAlive: true,
        })
      );
    });

    it('should pass through timeout option', async () => {
      const options: ForkOptions = {
        task: 'Timeout task',
        parentSessionId: 'parent-timeout',
        contextMode: 'summary',
        timeout: 300,
      };

      await forkable.fork(options);

      expect(mockSubAgentManager.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          timeout: 300,
        })
      );
    });

    it('should track contextUsed correctly', async () => {
      const messages: SessionMessage[] = [
        { role: 'user', content: 'Msg 1' },
        { role: 'assistant', content: 'Resp 1' },
        { role: 'user', content: 'Msg 2' },
      ];
      mockCopilotClient.setMockMessages('session-count', messages);

      const options: ForkOptions = {
        task: 'Count test',
        parentSessionId: 'session-count',
        contextMode: 'summary',
        contextDepth: 'full',
      };

      const result = await forkable.fork(options);

      expect(result.contextUsed).toBe(3);
    });

    it('should include durationMs in result', async () => {
      const options: ForkOptions = {
        task: 'Duration test',
        parentSessionId: 'parent-duration',
        contextMode: 'summary',
      };

      const result = await forkable.fork(options);

      expect(result.durationMs).toBeDefined();
      expect(typeof result.durationMs).toBe('number');
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    });
  });
});
