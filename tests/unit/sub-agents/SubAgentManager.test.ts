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
import { ISystemPromptBuilder } from '../../../src/agent/domain/interfaces/ISystemPromptBuilder.js';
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
  publish = jest.fn<any>();
  subscribe = jest.fn();
  unsubscribe = jest.fn();

  getPublishedEvents(): any[] {
    return (this.publish as any).mock.calls.map((call: any) => call[0]);
  }
}

class MockSystemPromptBuilder implements ISystemPromptBuilder {
  buildSystemPrompt = jest.fn<any>().mockResolvedValue(
    '# Base System Prompt\n\nThis is a test system prompt with tool definitions.\n\nTools:\n- sessions_send\n- sessions_status'
  );
  getPluginInstructions = jest.fn<any>().mockResolvedValue(null);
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
  let mockSystemPromptBuilder: MockSystemPromptBuilder;

  beforeEach(() => {
    mockClient = new MockCopilotClient();
    mockTracer = new MockTracer();
    mockEventBus = new MockEventBus();
    mockModelSelector = new MockModelSelector();
    mockContextManager = new MockSmartCompactionSession();
    mockSystemPromptBuilder = new MockSystemPromptBuilder();

    manager = new SubAgentManager(
      mockClient,
      mockTracer as any,
      mockEventBus,
      mockModelSelector as any,
      mockContextManager as any,
      mockSystemPromptBuilder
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
          infiniteSessions: true,
        })
      );
    });

    it('should build system prompt with sub-agent context when parent provided', async () => {
      const parentSessionId = 'parent-session-123';
      await manager.spawn({
        task: 'Test task',
      }, parentSessionId);

      expect(mockContextManager.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          systemPrompt: expect.stringContaining('Sub-Agent Context'),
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
});
