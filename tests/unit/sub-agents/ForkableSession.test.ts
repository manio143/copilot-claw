/**
 * Unit tests for ForkableSession
 * 
 * Tests fork with default options, fork result, SubAgentManager integration,
 * context summarization (< 5 entries → verbatim, >= 5 → extractor + last 5),
 * auto-integration, and tracing.
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { ForkableSession } from '../../../src/agent/sub-agents/ForkableSession.js';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ICopilotClient, Message } from '../../../src/agent/domain/interfaces/ICopilotClient.js';
import { Result } from '../../../src/core/types/Result.js';
import { ForkOptions } from '../../../src/agent/sub-agents/fork-types.js';
import { SpawnResult } from '../../../src/agent/sub-agents/types.js';
import { TranscriptEntry } from '../../../src/agent/domain/value-objects/SessionTranscript.js';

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
  private sessionCounter = 0;

  createSession = jest.fn<any>(() => {
    const sessionId = `temp-session-${this.sessionCounter++}`;
    return Promise.resolve(Result.ok(sessionId));
  });

  sendMessage = jest.fn<any>(() => {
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

  getMessages = jest.fn<any>(() => {
    return Promise.resolve(Result.ok([]));
  });
}

class MockLogger implements ILogger {
  debug = jest.fn();
  info = jest.fn();
  warn = jest.fn();
  error = jest.fn();
  child = jest.fn().mockReturnThis();
}

// Helper to create transcript entries
function userEntry(content: string, timestamp?: string): TranscriptEntry {
  return { type: 'user_message', content, timestamp: timestamp || new Date().toISOString() };
}

function assistantEntry(content: string, timestamp?: string, toolCalls?: any[]): TranscriptEntry {
  return { type: 'assistant_message', content, timestamp: timestamp || new Date().toISOString(), toolCalls };
}

function reasoningEntry(content: string, timestamp?: string): TranscriptEntry {
  return { type: 'assistant_reasoning', content, timestamp: timestamp || new Date().toISOString() };
}

function toolStartEntry(toolName: string, args?: unknown, timestamp?: string): TranscriptEntry {
  return { type: 'tool_start', toolCallId: `tc-${toolName}`, toolName, arguments: args, timestamp: timestamp || new Date().toISOString() };
}

function systemEntry(content: string, timestamp?: string): TranscriptEntry {
  return { type: 'system_message', content, timestamp: timestamp || new Date().toISOString() };
}

describe('ForkableSession', () => {
  let forkable: ForkableSession;
  let mockSubAgentManager: MockSubAgentManager;
  let mockModelSelector: MockModelSelector;
  let mockTracer: MockTracer;
  let mockCopilotClient: MockCopilotClient;
  let mockLogger: MockLogger;
  let transcriptEntries: TranscriptEntry[];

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
    transcriptEntries = [];

    forkable = new ForkableSession(
      mockSubAgentManager as any,
      mockModelSelector as any,
      mockTracer as any,
      mockCopilotClient as any,
      mockLogger as any
    );

    // Wire in-memory transcript provider
    forkable.setParentMessagesProvider(() => transcriptEntries);

    // Setup default spawn behavior
    mockSubAgentManager.spawn.mockResolvedValue(mockSpawnResult);
  });

  describe('Summary fork basics', () => {
    it('should fork with default options', async () => {
      const options: ForkOptions = {
        task: 'Analyze the conversation',
        parentSessionId: 'parent-123',
        contextMode: 'summary',
      };

      const result = await forkable.fork(options);

      expect(result.forkId).toBe('fork-123');
      expect(result.success).toBe(true);
      expect(result.contextMode).toBe('summary');
      expect(mockSubAgentManager.spawn).toHaveBeenCalledTimes(1);
    });

    it('should return ForkResult with correct structure', async () => {
      const options: ForkOptions = {
        task: 'Summarize the discussion',
        parentSessionId: 'parent-456',
        contextMode: 'summary',
      };

      const result = await forkable.fork(options);

      expect(result).toMatchObject({
        forkId: expect.any(String),
        response: undefined,
        contextUsed: expect.any(Number),
        success: true,
        durationMs: expect.any(Number),
        contextMode: 'summary',
      });
    });

    it('should call SubAgentManager.spawn with context containing transcript entries', async () => {
      transcriptEntries.push(
        userEntry('Hello'),
        assistantEntry('Hi there!'),
      );

      const options: ForkOptions = {
        task: 'Continue the conversation',
        parentSessionId: 'parent-789',
        contextMode: 'summary',
      };

      await forkable.fork(options);

      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      expect(spawnCall.task).toContain('PREVIOUS CONTEXT');
      expect(spawnCall.task).toContain('USER');
      expect(spawnCall.task).toContain('Hello');
      expect(spawnCall.task).toContain('ASSISTANT');
      expect(spawnCall.task).toContain('Hi there!');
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

    it('should create tracing span with correct attributes', async () => {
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
      expect(span.setAttribute).toHaveBeenCalledWith('parentSessionId', 'parent-trace');
      expect(span.setAttribute).toHaveBeenCalledWith('contextMode', 'summary');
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

  describe('Context strategy: < 5 entries → verbatim', () => {
    it('should pass all entries verbatim when < 5 entries', async () => {
      transcriptEntries.push(
        userEntry('Message 1'),
        assistantEntry('Response 1'),
        userEntry('Message 2'),
      );

      const result = await forkable.fork({
        task: 'Check messages',
        parentSessionId: 'session-1',
        contextMode: 'summary',
      });

      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      expect(spawnCall.task).toContain('Message 1');
      expect(spawnCall.task).toContain('Response 1');
      expect(spawnCall.task).toContain('Message 2');
      expect(result.contextUsed).toBe(3);
      // Should NOT call ContextExtractor (no createSession for extraction)
      expect(mockCopilotClient.createSession).not.toHaveBeenCalled();
    });

    it('should handle empty history', async () => {
      const result = await forkable.fork({
        task: 'No context task',
        parentSessionId: 'empty-session',
        contextMode: 'summary',
      });

      expect(result.contextUsed).toBe(0);
      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      expect(spawnCall.task).toContain('No previous context available');
    });

    it('should pass exactly 4 entries verbatim', async () => {
      transcriptEntries.push(
        userEntry('A'), assistantEntry('B'),
        userEntry('C'), assistantEntry('D'),
      );

      await forkable.fork({
        task: 'Test',
        parentSessionId: 's1',
        contextMode: 'summary',
      });

      expect(mockCopilotClient.createSession).not.toHaveBeenCalled();
      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      expect(spawnCall.task).toContain('A');
      expect(spawnCall.task).toContain('D');
    });
  });

  describe('Context strategy: >= 5 entries → extractor + last 5 verbatim', () => {
    beforeEach(() => {
      // 10 entries
      for (let i = 1; i <= 5; i++) {
        transcriptEntries.push(
          userEntry(`Message ${i}`),
          assistantEntry(`Response ${i}`),
        );
      }
    });

    it('should use ContextExtractor for >= 5 entries', async () => {
      await forkable.fork({
        task: 'Summarized task',
        parentSessionId: 'session-full',
        contextMode: 'summary',
      });

      // Should create temp session for extraction
      expect(mockCopilotClient.createSession).toHaveBeenCalled();
      expect(mockCopilotClient.sendMessage).toHaveBeenCalled();
      expect(mockCopilotClient.closeSession).toHaveBeenCalled();
    });

    it('should include last 5 entries verbatim after extraction', async () => {
      await forkable.fork({
        task: 'Check recent',
        parentSessionId: 'session-full',
        contextMode: 'summary',
      });

      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      // Last 5 entries should be verbatim
      expect(spawnCall.task).toContain('Recent conversation (last 5 entries)');
      expect(spawnCall.task).toContain('Message 4'); // 6th entry (user 4)
      expect(spawnCall.task).toContain('Response 4');
      expect(spawnCall.task).toContain('Message 5');
      expect(spawnCall.task).toContain('Response 5');
    });

    it('should use ModelSelector for extraction model', async () => {
      await forkable.fork({
        task: 'Model test',
        parentSessionId: 'session-full',
        contextMode: 'summary',
      });

      expect(mockModelSelector.selectForTask).toHaveBeenCalledWith(
        'research',
        'medium'
      );
    });

    it('should report correct contextUsed count', async () => {
      const result = await forkable.fork({
        task: 'Count test',
        parentSessionId: 'session-full',
        contextMode: 'summary',
      });

      expect(result.contextUsed).toBe(10);
    });

    it('should fall back to truncation on extraction failure', async () => {
      mockCopilotClient.createSession = jest.fn<any>(() =>
        Promise.resolve(Result.fail(new Error('Session creation failed')))
      );

      const result = await forkable.fork({
        task: 'Fallback test',
        parentSessionId: 'session-full',
        contextMode: 'summary',
      });

      // Should still succeed with fallback context
      expect(result.success).toBe(true);
      expect(mockLogger.warn).toHaveBeenCalled();
    });
  });

  describe('Transcript entry formatting', () => {
    it('should format reasoning entries as THINKING', async () => {
      transcriptEntries.push(
        userEntry('What is 2+2?'),
        reasoningEntry('Let me think about this...'),
        assistantEntry('4'),
      );

      await forkable.fork({
        task: 'Test',
        parentSessionId: 's1',
        contextMode: 'summary',
      });

      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      expect(spawnCall.task).toContain('[THINKING');
      expect(spawnCall.task).toContain('Let me think about this...');
    });

    it('should format tool_start entries as TOOL_CALL', async () => {
      transcriptEntries.push(
        userEntry('Search for cats'),
        toolStartEntry('web_search', { query: 'cats' }),
        assistantEntry('Found results about cats'),
      );

      await forkable.fork({
        task: 'Test',
        parentSessionId: 's1',
        contextMode: 'summary',
      });

      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      expect(spawnCall.task).toContain('[TOOL_CALL');
      expect(spawnCall.task).toContain('web_search');
    });

    it('should format system entries as SYSTEM', async () => {
      transcriptEntries.push(
        systemEntry('Tool result: success'),
        userEntry('What happened?'),
        assistantEntry('It worked!'),
      );

      await forkable.fork({
        task: 'Test',
        parentSessionId: 's1',
        contextMode: 'summary',
      });

      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      expect(spawnCall.task).toContain('[SYSTEM');
    });

    it('should include tool calls in assistant messages', async () => {
      transcriptEntries.push(
        userEntry('Do something'),
        assistantEntry('Calling tool', undefined, [
          { toolCallId: 'tc-1', name: 'read_file', arguments: { path: '/tmp/test' } },
        ]),
      );

      await forkable.fork({
        task: 'Test',
        parentSessionId: 's1',
        contextMode: 'summary',
      });

      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0] as any;
      expect(spawnCall.task).toContain('read_file');
    });
  });

  describe('Auto-Integration', () => {
    beforeEach(() => {
      jest.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should integrate result when autoIntegrate=true', async () => {
      const result = await forkable.fork({
        task: 'Auto integrate task',
        parentSessionId: 'parent-integrate',
        contextMode: 'summary',
        autoIntegrate: true,
      });

      expect(result.success).toBe(true);
      expect(result.response).toBeUndefined();
    });

    it('should NOT integrate when autoIntegrate=false', async () => {
      await forkable.fork({
        task: 'No integrate task',
        parentSessionId: 'parent-no-integrate',
        contextMode: 'summary',
        autoIntegrate: false,
      });

      expect(console.log).not.toHaveBeenCalledWith(
        expect.stringContaining('📥 Integrating fork result')
      );
    });

    it('should include contextMode attribute in span', async () => {
      await forkable.fork({
        task: 'Trace integration',
        parentSessionId: 'parent-trace-integration',
        contextMode: 'summary',
      });

      const span = mockTracer.getSpan();
      expect(span.setAttribute).toHaveBeenCalledWith('contextMode', 'summary');
    });
  });

  describe('Integration Tests', () => {
    it('should pass through model option to SubAgentManager', async () => {
      await forkable.fork({
        task: 'Custom model task',
        parentSessionId: 'parent-model',
        contextMode: 'summary',
        model: 'gpt-codex-5.3',
      });

      expect(mockSubAgentManager.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          model: 'gpt-codex-5.3',
        })
      );
    });

    it('should pass through keepAlive option', async () => {
      await forkable.fork({
        task: 'Keep alive task',
        parentSessionId: 'parent-keepalive',
        contextMode: 'summary',
        keepAlive: true,
      });

      expect(mockSubAgentManager.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          keepAlive: true,
        })
      );
    });

    it('should pass through timeout option', async () => {
      await forkable.fork({
        task: 'Timeout task',
        parentSessionId: 'parent-timeout',
        contextMode: 'summary',
        timeout: 300,
      });

      expect(mockSubAgentManager.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          timeout: 300,
        })
      );
    });

    it('should include durationMs in result', async () => {
      const result = await forkable.fork({
        task: 'Duration test',
        parentSessionId: 'parent-duration',
        contextMode: 'summary',
      });

      expect(typeof result.durationMs).toBe('number');
      expect(result.durationMs!).toBeGreaterThanOrEqual(0);
    });

    it('should handle no transcript provider gracefully', async () => {
      // Create a new forkable WITHOUT a provider
      const forkableNoProvider = new ForkableSession(
        mockSubAgentManager as any,
        mockModelSelector as any,
        mockTracer as any,
        mockCopilotClient as any,
        mockLogger as any
      );

      const result = await forkableNoProvider.fork({
        task: 'No provider test',
        parentSessionId: 'parent-1',
        contextMode: 'summary',
      });

      expect(result.success).toBe(true);
      expect(result.contextUsed).toBe(0);
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'No transcript provider available',
        expect.any(Object)
      );
    });
  });
});
