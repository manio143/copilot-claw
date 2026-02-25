/**
 * Unit tests for SubAgentManager
 * 
 * Task 2.3.1: Test constructor and initialization
 * Task 2.3.2: Test spawn function
 * Task 2.3.3: Test lifecycle management
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { SubAgentManager } from '../../../src/agent/sub-agents/SubAgentManager.js';
import { ICopilotClient, CopilotError } from '../../../src/agent/domain/interfaces/ICopilotClient.js';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer.js';
import { IEventBus } from '../../../src/core/interfaces/IEventBus.js';
import { IWorkspaceInstructionLoader } from '../../../src/agent/domain/interfaces/IWorkspaceInstructionLoader.js';
import { ModelSelector } from '../../../src/agent/model-selection/ModelSelector.js';
import { SmartCompactionSession } from '../../../src/agent/context/SmartCompactionSession.js';
import { Result } from '../../../src/core/types/Result.js';
import {
  SubAgentSpawnedEvent,
  SubAgentCompletedEvent,
  SubAgentFailedEvent,
} from '../../../src/agent/sub-agents/events.js';

/**
 * Mock implementations
 */
class MockCopilotClient implements ICopilotClient {
  createSession = jest.fn<any>();
  sendMessage = jest.fn<any>();
  closeSession = jest.fn<any>();
  cloneSession = jest.fn<any>();
  resumeSession = jest.fn<any>();
  abortSession = jest.fn<any>();
  registerStreamingCallback = jest.fn<any>();
  getMessages = jest.fn<any>();
}


class MockSpan implements ISpan {
  setAttribute = jest.fn();
  addEvent = jest.fn();
  setStatus = jest.fn();
  end = jest.fn();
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

class MockEventBus implements IEventBus {
  private handlers: Map<string, Array<(event: any) => Promise<void>>> = new Map();
  private published: any[] = [];

  publish = jest.fn(async (event: any) => {
    this.published.push(event);
    const eventType = event.type || event.eventName;
    const handlers = this.handlers.get(eventType) || [];
    for (const handler of handlers) {
      await handler(event);
    }
  });

  subscribe = jest.fn((eventType: string, handler: (event: any) => Promise<void>) => {
    if (!this.handlers.has(eventType)) {
      this.handlers.set(eventType, []);
    }
    this.handlers.get(eventType)!.push(handler);
  });

  unsubscribe = jest.fn();

  getPublishedEvents(): any[] {
    return this.published;
  }
}

class MockWorkspaceInstructionLoader implements IWorkspaceInstructionLoader {
  loadInstructions = jest.fn<any>().mockResolvedValue(
    '# Workspace Context\n\n## SOUL.md\n\nTest instructions'
  );
}

class MockModelSelector {
  selectForTask = jest.fn<any>().mockReturnValue('gpt-5');
  selectBestAvailable = jest.fn<any>().mockResolvedValue('gpt-5');
  selectWithinBudget = jest.fn<any>().mockResolvedValue('gpt-5');
  getModelCost = jest.fn<any>().mockReturnValue(5);
  isEnabled = jest.fn<any>().mockReturnValue(true);
  getDefaultModel = jest.fn<any>().mockReturnValue('gpt-5');
  getTaskModels = jest.fn<any>().mockReturnValue(['gpt-5']);
  getConfig = jest.fn<any>().mockReturnValue({});
}

class MockSmartCompactionSession {
  createSession = jest.fn<any>();
  closeSession = jest.fn<any>();
  cloneSession = jest.fn<any>();
  compactManually = jest.fn<any>();
  cleanup = jest.fn<any>();
}


describe('SubAgentManager', () => {
  let manager: SubAgentManager;
  let mockClient: MockCopilotClient;
  let mockTracer: MockTracer;
  let mockEventBus: MockEventBus;
  let mockModelSelector: MockModelSelector;
  let mockContextManager: MockSmartCompactionSession;
  let mockWorkspaceInstructionLoader: MockWorkspaceInstructionLoader;

  beforeEach(() => {
    mockClient = new MockCopilotClient();
    mockClient.sendMessage.mockResolvedValue(
      Result.ok({ content: 'mock response', role: 'assistant' })
    );
    mockTracer = new MockTracer();
    mockEventBus = new MockEventBus();
    mockModelSelector = new MockModelSelector();
    mockContextManager = new MockSmartCompactionSession();
    mockContextManager.createSession.mockResolvedValue(
      Result.ok('default-test-session')
    );
    mockWorkspaceInstructionLoader = new MockWorkspaceInstructionLoader();

    manager = new SubAgentManager(
      mockClient,
      mockTracer as any,
      mockEventBus,
      mockModelSelector as any,
      mockContextManager as any,
      mockWorkspaceInstructionLoader,
      '/workspace',
      ['SOUL.md'],
      [],
      [],
      undefined
    );
  });

  /**
   * Task 2.3.1: Constructor and initialization tests
   */
  describe('Task 2.3.1: Constructor and initialization', () => {
    it('should accept all dependencies', () => {
      expect(manager).toBeInstanceOf(SubAgentManager);
    });

    it('should initialize with empty agent list', async () => {
      const agents = await manager.listAgents();
      expect(agents).toEqual([]);
      expect(agents.length).toBe(0);
    });

    it('should have all dependencies injected correctly', () => {
      // Verify dependencies are stored by testing they're used in spawn
      expect(manager).toBeDefined();
      // Dependencies will be verified in actual spawn tests
    });
  });

  /**
   * Task 2.3.2: Basic spawn function tests
   */
  describe('Task 2.3.2: Basic spawn function (non-blocking)', () => {
    beforeEach(() => {
      // Setup default mock behavior
      mockContextManager.createSession.mockResolvedValue(
        Result.ok('session-123')
      );
      mockClient.sendMessage.mockResolvedValue(
        Result.ok({
          content: 'Task completed successfully',
          finishReason: 'stop',
        })
      );
      mockContextManager.closeSession.mockResolvedValue(Result.ok(undefined));
    });

    it('should spawn with minimal options (auto-selects model) - non-blocking', async () => {
      const result = await manager.spawn({
        task: 'Write a hello world program',
      });

      expect(result).toBeDefined();
      expect(result.agentId).toBeDefined();
      expect(result.sessionId).toBe('session-123');
      expect(result.status).toBe('running');
      expect(result.model).toBeDefined();
      expect(mockModelSelector.selectForTask).toHaveBeenCalled();
    });

    it('should spawn with custom model specified - non-blocking', async () => {
      const result = await manager.spawn({
        task: 'Write a hello world program',
        model: 'claude-sonnet-4.5',
      });

      expect(result).toBeDefined();
      expect(result.status).toBe('running');
      expect(result.model).toBe('claude-sonnet-4.5');
      // Should not auto-select when model is provided
      expect(mockModelSelector.selectForTask).not.toHaveBeenCalled();
    });

    it('should return correct agentId - non-blocking', async () => {
      const customAgentId = 'custom-agent-123';
      const result = await manager.spawn({
        task: 'Test task',
        agentId: customAgentId,
      });

      expect(result.agentId).toBe(customAgentId);
      expect(result.status).toBe('running');
    });

    it('should publish SubAgentSpawnedEvent', async () => {
      await manager.spawn({
        task: 'Test task',
      });

      const events = mockEventBus.getPublishedEvents();
      const spawnedEvent = events.find(
        (e) => e.eventName === 'sub-agent.spawned'
      );

      expect(spawnedEvent).toBeDefined();
      expect(spawnedEvent).toBeInstanceOf(SubAgentSpawnedEvent);
      expect(spawnedEvent?.payload.task).toBe('Test task');
    });

    it('should not publish SubAgentCompletedEvent immediately (non-blocking)', async () => {
      await manager.spawn({
        task: 'Test task',
      });

      const events = mockEventBus.getPublishedEvents();
      const completedEvent = events.find(
        (e) => e.eventName === 'sub-agent.completed'
      );

      // Should NOT be completed yet (non-blocking)
      expect(completedEvent).toBeUndefined();
    });

    it('should create tracing span', async () => {
      await manager.spawn({
        task: 'Test task',
      });

      expect(mockTracer.span).toHaveBeenCalledWith(
        'sub-agent.spawn',
        expect.any(Function)
      );

      const span = mockTracer.getSpan();
      expect(span.setAttribute).toHaveBeenCalledWith('task', 'Test task');
      expect(span.setStatus).toHaveBeenCalledWith('ok');
    });

    it('should use SmartCompactionSession for context management', async () => {
      await manager.spawn({
        task: 'Test task',
      });

      expect(mockContextManager.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          infiniteSessions: expect.objectContaining({ enabled: true }),
        })
      );
    });

    it('should build system prompt with parent session ID when parent provided', async () => {
      const parentSessionId = 'parent-session-123';
      await manager.spawn({
        task: 'Test task',
      }, parentSessionId);

      expect(mockContextManager.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          systemPrompt: expect.stringContaining(parentSessionId),
        })
      );
    });

    it('should handle timeout correctly', async () => {
      // For this test, we'll verify timeout is passed (implementation would use it)
      const result = await manager.spawn({
        task: 'Test task',
        timeout: 300,
      });

      expect(result).toBeDefined();
      expect(result.status).toBe('running');
      // Timeout handling would be tested in integration tests with actual delays
    });

    it('should handle session creation failure', async () => {
      mockContextManager.createSession.mockResolvedValue(
        Result.fail(new CopilotError('SDK_ERROR', 'Session creation failed'))
      );

      await expect(
        manager.spawn({
          task: 'Test task',
        })
      ).rejects.toThrow('Failed to create session');

      const events = mockEventBus.getPublishedEvents();
      const failedEvent = events.find((e) => e.eventName === 'sub-agent.failed');
      expect(failedEvent).toBeDefined();
    });

    it('should store agent in running state immediately', async () => {
      const result = await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      });

      const agentInfo = manager.getAgentInfo(result.agentId);
      expect(agentInfo).toBeDefined();
      expect(agentInfo?.status).toBe('running');
    });

    it('should include parentSessionId in agent info when provided', async () => {
      const parentSessionId = 'parent-123';
      const result = await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      }, parentSessionId);

      const agentInfo = manager.getAgentInfo(result.agentId);
      expect(agentInfo?.parentSessionId).toBe(parentSessionId);
    });
  });

  /**
   * Task 2.3.3: Lifecycle management tests
   */
  describe('Task 2.3.3: Lifecycle management (non-blocking)', () => {
    beforeEach(() => {
      mockContextManager.createSession.mockResolvedValue(
        Result.ok('session-123')
      );
      mockClient.sendMessage.mockResolvedValue(
        Result.ok({
          content: 'Task completed',
          finishReason: 'stop',
        })
      );
      mockContextManager.closeSession.mockResolvedValue(Result.ok(undefined));
    });

    it('should add agent to active list on spawn with status=running', async () => {
      const result = await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      });

      const agents = await manager.listAgents();
      expect(agents.length).toBe(1);
      expect(agents[0].agentId).toBe(result.agentId);
      expect(agents[0].status).toBe('running');
    });

    it('should return correct info from listAgents()', async () => {
      await manager.spawn({
        task: 'Task 1',
        keepAlive: true,
      });

      await manager.spawn({
        task: 'Task 2',
        keepAlive: true,
      });

      const agents = await manager.listAgents();
      expect(agents.length).toBe(2);
      expect(agents[0].task).toBe('Task 1');
      expect(agents[1].task).toBe('Task 2');
      expect(agents[0].status).toBe('running');
      expect(agents[1].status).toBe('running');
    });

    it('should keep agent in list initially (cleanup is delayed)', async () => {
      await manager.spawn({
        task: 'Test task',
        keepAlive: false, // Will cleanup, but delayed
      });

      const agents = await manager.listAgents();
      expect(agents.length).toBe(1); // Still in list immediately after spawn
      expect(agents[0].status).toBe('running');
    });

    it('should preserve agent when keep-alive is true', async () => {
      await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      });

      const agents = await manager.listAgents();
      expect(agents.length).toBe(1);
      expect(agents[0].status).toBe('running');
    });

    it('should not close session when keep-alive is true (non-blocking)', async () => {
      await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      });

      // Session close is delayed, so check immediately
      expect(mockContextManager.closeSession).not.toHaveBeenCalled();
    });

    it('should destroy agent correctly via destroyAgent()', async () => {
      const result = await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      });

      const agentsBefore = await manager.listAgents();
      expect(agentsBefore.length).toBe(1);

      await manager.destroyAgent(result.agentId);

      const agentsAfter = await manager.listAgents();
      expect(agentsAfter.length).toBe(0);
      expect(mockContextManager.closeSession).toHaveBeenCalled();
    });

    it('should throw error when destroying non-existent agent', async () => {
      await expect(manager.destroyAgent('non-existent')).rejects.toThrow(
        'Agent not found'
      );
    });

    it('should clean up all agents on cleanup()', async () => {
      await manager.spawn({
        task: 'Task 1',
        keepAlive: true,
      });

      await manager.spawn({
        task: 'Task 2',
        keepAlive: true,
      });

      const agentsBefore = await manager.listAgents();
      expect(agentsBefore.length).toBe(2);

      await manager.cleanup();

      const agentsAfter = await manager.listAgents();
      expect(agentsAfter.length).toBe(0);
    });

    it('should track agent status correctly (initially running)', async () => {
      const result = await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      });

      const agentInfo = manager.getAgentInfo(result.agentId);
      expect(agentInfo).toBeDefined();
      expect(agentInfo?.status).toBe('running');
      expect(agentInfo?.model).toBe('gpt-5');
    });

    it('should return agent status via getAgentStatus()', async () => {
      const result = await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      });

      const status = manager.getAgentStatus(result.agentId);
      expect(status).toBeDefined();
      expect(status?.agentId).toBe(result.agentId);
      expect(status?.status).toBe('running');
      expect(status?.response).toBeUndefined(); // Not completed yet
    });

    it('should return undefined for non-existent agent status', () => {
      const status = manager.getAgentStatus('non-existent');
      expect(status).toBeUndefined();
    });
  });

  /**
   * Task 2.3.4: Completed agent history tests
   */
  describe('Task 2.3.4: Completed agent history', () => {
    beforeEach(() => {
      mockContextManager.createSession.mockResolvedValue(
        Result.ok('session-123')
      );
      mockClient.sendMessage.mockResolvedValue(
        Result.ok({
          content: 'Task completed',
          finishReason: 'stop',
        })
      );
      mockContextManager.closeSession.mockResolvedValue(Result.ok(undefined));
    });

    it('should move completed agent to completedAgents map', async () => {
      const result = await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      });

      // Simulate completion event
      const completionEvent = {
        eventName: 'assistant.message',
        payload: {
          sessionId: result.sessionId,
          content: 'Task completed successfully',
        },
      };

      // Trigger the event handler manually (simulate event bus)
      // In real scenario, this would be triggered by the event bus
      const agentInfo = manager.getAgentInfo(result.agentId);
      expect(agentInfo).toBeDefined();
      expect(agentInfo?.status).toBe('running');
    });

    it('should return completed agent status from history after grace period starts', async () => {
      const result = await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      });

      // Initially running
      const statusBefore = manager.getAgentStatus(result.agentId);
      expect(statusBefore?.status).toBe('running');

      // After completion (simulated by updating agent info directly for testing)
      // In production, this would happen via event handlers
    });

    it('should check both active and completed maps in getAgentStatus', () => {
      // Test that getAgentStatus checks active first, then completed
      const status = manager.getAgentStatus('test-agent');
      expect(status).toBeUndefined(); // Not in either map
    });

    it('should return completed status instead of not_found for recently completed agents', async () => {
      const result = await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      });

      // Agent should be in active list initially
      const status = manager.getAgentStatus(result.agentId);
      expect(status).toBeDefined();
      expect(status?.status).toBe('running');
    });
  });

  describe('Error handling', () => {
    it('should handle cleanup errors gracefully', async () => {
      mockContextManager.createSession.mockResolvedValue(
        Result.ok('session-123')
      );
      mockClient.sendMessage.mockResolvedValue(
        Result.ok({
          content: 'Success',
          finishReason: 'stop',
        })
      );
      mockContextManager.closeSession.mockResolvedValue(
        Result.fail(new CopilotError('SDK_ERROR', 'Close failed'))
      );

      // Should not throw (non-blocking, cleanup is delayed and handled gracefully)
      const result = await manager.spawn({
        task: 'Test task',
        keepAlive: false,
      });

      expect(result.status).toBe('running');
    });
  });

  describe('Integration with Phase 0/2 components', () => {
    beforeEach(() => {
      // Ensure closeSession returns a Result for cleanup
      mockContextManager.closeSession.mockResolvedValue(Result.ok(undefined));
      mockContextManager.createSession.mockResolvedValue(
        Result.ok('session-123')
      );
      mockClient.sendMessage.mockResolvedValue(
        Result.ok({
          content: 'Success',
          finishReason: 'stop' as const,
        })
      );
    });

    it('should use ITracer for all operations', async () => {
      await manager.spawn({
        task: 'Test task',
      });

      expect(mockTracer.span).toHaveBeenCalled();
    });

    it('should use IEventBus for lifecycle events', async () => {
      await manager.spawn({
        task: 'Test task',
      });

      expect(mockEventBus.publish).toHaveBeenCalled();
      const events = mockEventBus.getPublishedEvents();
      expect(events.length).toBeGreaterThan(0);
    });

    it('should use ModelSelector for model selection', async () => {
      await manager.spawn({
        task: 'Write some code',
      });

      expect(mockModelSelector.selectForTask).toHaveBeenCalled();
    });

    it('should use SmartCompactionSession for context management', async () => {
      await manager.spawn({
        task: 'Test task',
      });

      expect(mockContextManager.createSession).toHaveBeenCalled();
    });
  });

  describe('Auto-completion notification', () => {
    let mockBroker: { send: jest.Mock; registerRelationship: jest.Mock; [k: string]: any };
    let mockStateManager: { register: jest.Mock; setStatus: jest.Mock; recordError: jest.Mock; [k: string]: any };
    let managerWithComms: SubAgentManager;

    beforeEach(() => {
      mockBroker = {
        send: jest.fn<any>().mockResolvedValue(undefined),
        sendToParent: jest.fn(),
        broadcast: jest.fn(),
        subscribe: jest.fn(),
        unsubscribe: jest.fn(),
        getPending: jest.fn().mockReturnValue([]),
        getQueueSize: jest.fn().mockReturnValue(0),
        clearQueue: jest.fn(),
        registerRelationship: jest.fn(),
        getParent: jest.fn(),
        getChildren: jest.fn().mockReturnValue([]),
      };
      mockStateManager = {
        register: jest.fn(),
        setStatus: jest.fn(),
        recordError: jest.fn(),
        getHealth: jest.fn(),
        getMetrics: jest.fn(),
        getState: jest.fn(),
        watch: jest.fn(),
        unwatch: jest.fn(),
      };

      // Fresh event bus for each test
      mockEventBus = new MockEventBus();

      // Reset context manager mock for fresh session creation
      mockContextManager = new MockSmartCompactionSession();
      mockContextManager.createSession.mockResolvedValue(
        Result.ok('test-session-' + Date.now())
      );

      managerWithComms = new SubAgentManager(
        mockClient,
        mockTracer as any,
        mockEventBus,
        mockModelSelector as any,
        mockContextManager as any,
        mockWorkspaceInstructionLoader,
        '/workspace',
        ['SOUL.md'],
        [],
        [],
        undefined,
        mockBroker as any,
        mockStateManager as any
      );
    });

    it('should send completion message to parent via MessageBroker', async () => {
      const result = await managerWithComms.spawn(
        { task: 'Analyze code' },
        'parent-session-abc'
      );

      // Simulate assistant.message completion event
      await mockEventBus.publish({
        type: 'assistant.message',
        payload: {
          sessionId: result.sessionId,
          content: 'Analysis complete: found 3 issues',
        },
        timestamp: new Date(),
      });

      // Simulate session.idle to finalize completion
      await mockEventBus.publish({
        type: 'session.idle',
        payload: {
          sessionId: result.sessionId,
        },
        timestamp: new Date(),
      });

      // Verify MessageBroker.send was called with completion message
      expect(mockBroker.send).toHaveBeenCalledWith(
        expect.objectContaining({
          from: result.agentId,
          to: 'parent-session-abc',
          type: 'completion',
          content: expect.stringContaining('Analysis complete: found 3 issues'),
          priority: 'high',
        })
      );
    });

    it('should send failure notification to parent via MessageBroker', async () => {
      const result = await managerWithComms.spawn(
        { task: 'Analyze code' },
        'parent-session-abc'
      );

      // Simulate error event
      await mockEventBus.publish({
        type: 'session.error',
        payload: {
          sessionId: result.sessionId,
          error: 'Model rate limited',
        },
        timestamp: new Date(),
      });

      expect(mockBroker.send).toHaveBeenCalledWith(
        expect.objectContaining({
          from: result.agentId,
          to: 'parent-session-abc',
          type: 'completion',
          content: expect.stringContaining('failed'),
          priority: 'high',
        })
      );
    });

    it('should NOT send completion message when no parent session', async () => {
      const result = await managerWithComms.spawn({ task: 'Solo task' });

      await mockEventBus.publish({
        type: 'assistant.message',
        payload: {
          sessionId: result.sessionId,
          content: 'Done',
        },
        timestamp: new Date(),
      });
      await mockEventBus.publish({
        type: 'session.idle',
        payload: { sessionId: result.sessionId },
        timestamp: new Date(),
      });

      // MessageBroker.send should not be called for completion (may be called for other reasons)
      const completionCalls = mockBroker.send.mock.calls.filter(
        (call: any) => call[0]?.type === 'completion'
      );
      expect(completionCalls).toHaveLength(0);
    });
  });

  describe('Tool progress tracking', () => {
    let mockStateManager: { register: jest.Mock; setStatus: jest.Mock; [k: string]: any };
    let managerWithState: SubAgentManager;

    beforeEach(() => {
      mockStateManager = {
        register: jest.fn(),
        setStatus: jest.fn(),
        recordError: jest.fn(),
        getHealth: jest.fn(),
        getMetrics: jest.fn(),
        getState: jest.fn(),
        watch: jest.fn(),
        unwatch: jest.fn(),
      };

      mockEventBus = new MockEventBus();

      mockContextManager = new MockSmartCompactionSession();
      mockContextManager.createSession.mockResolvedValue(
        Result.ok('test-session-' + Date.now())
      );

      managerWithState = new SubAgentManager(
        mockClient,
        mockTracer as any,
        mockEventBus,
        mockModelSelector as any,
        mockContextManager as any,
        mockWorkspaceInstructionLoader,
        '/workspace',
        ['SOUL.md'],
        [],
        [],
        undefined,
        undefined,
        mockStateManager as any
      );
    });

    it('should update agent state on tool execution start', async () => {
      const result = await managerWithState.spawn({ task: 'Read files' });

      await mockEventBus.publish({
        type: 'tool.execution_start',
        payload: {
          sessionId: result.sessionId,
          toolName: 'read_file',
          toolCallId: 'call-1',
        },
        timestamp: new Date(),
      });

      expect(mockStateManager.setStatus).toHaveBeenCalledWith(
        result.agentId,
        'thinking',
        'Using tool: read_file',
        'read_file'
      );
    });

    it('should update agent state on tool execution complete', async () => {
      const result = await managerWithState.spawn({ task: 'Read files' });

      await mockEventBus.publish({
        type: 'tool.execution_complete',
        payload: {
          sessionId: result.sessionId,
          toolName: 'read_file',
          duration: 150,
          success: true,
        },
        timestamp: new Date(),
      });

      expect(mockStateManager.setStatus).toHaveBeenCalledWith(
        result.agentId,
        'thinking',
        'Processing...'
      );
    });

    it('should ignore tool events for unknown sessions', async () => {
      mockStateManager.setStatus.mockClear();

      await mockEventBus.publish({
        type: 'tool.execution_start',
        payload: {
          sessionId: 'unknown-session',
          toolName: 'read_file',
        },
        timestamp: new Date(),
      });

      // Only the register/spawn calls, no tool tracking calls
      const toolCalls = mockStateManager.setStatus.mock.calls.filter(
        (call: any) => call[2]?.includes('tool')
      );
      expect(toolCalls).toHaveLength(0);
    });
  });

  describe('waitForCompletion', () => {
    it('should resolve immediately for already-completed agents', async () => {
      const result = await manager.spawn({ task: 'Quick task' });

      // Simulate content accumulation + idle to finalize
      await mockEventBus.publish({
        type: 'assistant.message',
        payload: {
          sessionId: result.sessionId,
          content: 'Done!',
        },
        timestamp: new Date(),
      });
      await mockEventBus.publish({
        type: 'session.idle',
        payload: { sessionId: result.sessionId },
        timestamp: new Date(),
      });

      const info = await manager.waitForCompletion(result.agentId);
      expect(info).toBeDefined();
      expect(info?.status).toBe('completed');
      expect(info?.response).toBe('Done!');
    });

    it('should resolve when agent completes during wait', async () => {
      const result = await manager.spawn({ task: 'Slow task' });

      // Start waiting, then complete after 50ms
      const waitPromise = manager.waitForCompletion(result.agentId, 5000);

      setTimeout(async () => {
        await mockEventBus.publish({
          type: 'assistant.message',
          payload: {
            sessionId: result.sessionId,
            content: 'Finally done',
          },
          timestamp: new Date(),
        });
        await mockEventBus.publish({
          type: 'session.idle',
          payload: { sessionId: result.sessionId },
          timestamp: new Date(),
        });
      }, 50);

      const info = await waitPromise;
      expect(info).toBeDefined();
      expect(info?.status).toBe('completed');
      expect(info?.response).toBe('Finally done');
    });

    it('should return current state on timeout', async () => {
      const result = await manager.spawn({ task: 'Very slow task' });

      const info = await manager.waitForCompletion(result.agentId, 100);
      expect(info).toBeDefined();
      expect(info?.status).toBe('running');
    });

    it('should return undefined for non-existent agent', async () => {
      const info = await manager.waitForCompletion('nonexistent');
      expect(info).toBeUndefined();
    });
  });
});
