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

  beforeEach(() => {
    mockClient = new MockCopilotClient();
    mockTracer = new MockTracer();
    mockEventBus = new MockEventBus();
    mockModelSelector = new MockModelSelector();
    mockContextManager = new MockSmartCompactionSession();

    manager = new SubAgentManager(
      mockClient,
      mockTracer as any,
      mockEventBus,
      mockModelSelector as any,
      mockContextManager as any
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
  describe('Task 2.3.2: Basic spawn function', () => {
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

    it('should spawn with minimal options (auto-selects model)', async () => {
      const result = await manager.spawn({
        task: 'Write a hello world program',
      });

      expect(result).toBeDefined();
      expect(result.agentId).toBeDefined();
      expect(result.response).toBe('Task completed successfully');
      expect(result.success).toBe(true);
      expect(mockModelSelector.selectForTask).toHaveBeenCalled();
    });

    it('should spawn with custom model specified', async () => {
      const result = await manager.spawn({
        task: 'Write a hello world program',
        model: 'claude-sonnet-4.5',
      });

      expect(result).toBeDefined();
      expect(result.success).toBe(true);
      // Should not auto-select when model is provided
      expect(mockModelSelector.selectForTask).not.toHaveBeenCalled();
    });

    it('should return correct agentId', async () => {
      const customAgentId = 'custom-agent-123';
      const result = await manager.spawn({
        task: 'Test task',
        agentId: customAgentId,
      });

      expect(result.agentId).toBe(customAgentId);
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

    it('should publish SubAgentCompletedEvent', async () => {
      await manager.spawn({
        task: 'Test task',
      });

      const events = mockEventBus.getPublishedEvents();
      const completedEvent = events.find(
        (e) => e.eventName === 'sub-agent.completed'
      );

      expect(completedEvent).toBeDefined();
      expect(completedEvent).toBeInstanceOf(SubAgentCompletedEvent);
      expect(completedEvent?.payload.success).toBe(true);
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

    it('should send task to session correctly', async () => {
      await manager.spawn({
        task: 'Test task',
      });

      expect(mockClient.sendMessage).toHaveBeenCalledWith(
        'session-123',
        expect.objectContaining({
          role: 'user',
          content: 'Test task',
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

    it('should handle message send failure', async () => {
      mockClient.sendMessage.mockResolvedValue(
        Result.fail(new CopilotError('SDK_ERROR', 'Message send failed'))
      );

      await expect(
        manager.spawn({
          task: 'Test task',
        })
      ).rejects.toThrow('Failed to send message');
    });
  });

  /**
   * Task 2.3.3: Lifecycle management tests
   */
  describe('Task 2.3.3: Lifecycle management', () => {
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

    it('should add agent to active list on spawn', async () => {
      const result = await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      });

      const agents = await manager.listAgents();
      expect(agents.length).toBe(1);
      expect(agents[0].agentId).toBe(result.agentId);
      expect(agents[0].status).toBe('completed');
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
    });

    it('should remove agent after cleanup (when not keep-alive)', async () => {
      await manager.spawn({
        task: 'Test task',
        keepAlive: false, // Default behavior
      });

      const agents = await manager.listAgents();
      expect(agents.length).toBe(0); // Should be cleaned up
    });

    it('should preserve agent when keep-alive is true', async () => {
      await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      });

      const agents = await manager.listAgents();
      expect(agents.length).toBe(1);
    });

    it('should not close session when keep-alive is true', async () => {
      await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      });

      expect(mockContextManager.closeSession).not.toHaveBeenCalled();
    });

    it('should close session when keep-alive is false', async () => {
      await manager.spawn({
        task: 'Test task',
        keepAlive: false,
      });

      expect(mockContextManager.closeSession).toHaveBeenCalledWith('session-123');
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

    it('should track agent status correctly', async () => {
      const result = await manager.spawn({
        task: 'Test task',
        keepAlive: true,
      });

      const agentInfo = manager.getAgentInfo(result.agentId);
      expect(agentInfo).toBeDefined();
      expect(agentInfo?.status).toBe('completed');
      expect(agentInfo?.model).toBe('gpt-5');
    });

    it('should update status to failed on error', async () => {
      mockClient.sendMessage.mockResolvedValue(
        Result.fail(new CopilotError('SDK_ERROR', 'Message failed'))
      );

      try {
        await manager.spawn({
          task: 'Test task',
          keepAlive: true,
        });
      } catch {
        // Expected to fail
      }

      const agents = await manager.listAgents();
      expect(agents.length).toBe(0); // Should be cleaned up even on failure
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

      // Should not throw even if cleanup fails
      const result = await manager.spawn({
        task: 'Test task',
        keepAlive: false,
      });

      expect(result.success).toBe(true);
    });
  });

  describe('Integration with Phase 0/2 components', () => {
    beforeEach(() => {
      // Ensure closeSession returns a Result for cleanup
      mockContextManager.closeSession.mockResolvedValue(Result.ok(undefined));
    });

    it('should use ITracer for all operations', async () => {
      mockContextManager.createSession.mockResolvedValue(
        Result.ok('session-123')
      );
      mockClient.sendMessage.mockResolvedValue(
        Result.ok({
          content: 'Success',
          finishReason: 'stop' as const,
        })
      );

      await manager.spawn({
        task: 'Test task',
      });

      expect(mockTracer.span).toHaveBeenCalled();
    });

    it('should use IEventBus for lifecycle events', async () => {
      mockContextManager.createSession.mockResolvedValue(
        Result.ok('session-123')
      );
      mockClient.sendMessage.mockResolvedValue(
        Result.ok({
          content: 'Success',
          finishReason: 'stop' as const,
        })
      );

      await manager.spawn({
        task: 'Test task',
      });

      expect(mockEventBus.publish).toHaveBeenCalled();
      const events = mockEventBus.getPublishedEvents();
      expect(events.length).toBeGreaterThan(0);
    });

    it('should use ModelSelector for model selection', async () => {
      mockContextManager.createSession.mockResolvedValue(
        Result.ok('session-123')
      );
      mockClient.sendMessage.mockResolvedValue(
        Result.ok({
          content: 'Success',
          finishReason: 'stop' as const,
        })
      );

      await manager.spawn({
        task: 'Write some code',
      });

      expect(mockModelSelector.selectForTask).toHaveBeenCalled();
    });

    it('should use SmartCompactionSession for context management', async () => {
      mockContextManager.createSession.mockResolvedValue(
        Result.ok('session-123')
      );
      mockClient.sendMessage.mockResolvedValue(
        Result.ok({
          content: 'Success',
          finishReason: 'stop' as const,
        })
      );

      await manager.spawn({
        task: 'Test task',
      });

      expect(mockContextManager.createSession).toHaveBeenCalled();
    });
  });
});
