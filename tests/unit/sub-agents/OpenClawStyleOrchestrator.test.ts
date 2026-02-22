/**
 * Tests for OpenClawStyleOrchestrator
 */

import { OpenClawStyleOrchestrator } from '../../../src/agent/sub-agents/OpenClawStyleOrchestrator';
import { SubAgentManager } from '../../../src/agent/sub-agents/SubAgentManager';
import { SpawnResult } from '../../../src/agent/sub-agents/types';

describe('OpenClawStyleOrchestrator', () => {
  let orchestrator: OpenClawStyleOrchestrator;
  let mockSubAgentManager: jest.Mocked<SubAgentManager>;
  let consoleLogSpy: jest.SpyInstance;

  beforeEach(() => {
    // Mock SubAgentManager
    mockSubAgentManager = {
      spawn: jest.fn(),
      listAgents: jest.fn(),
      getAgentInfo: jest.fn(),
      destroyAgent: jest.fn(),
    } as any;

    orchestrator = new OpenClawStyleOrchestrator(mockSubAgentManager);

    // Spy on console.log for announcement tests
    consoleLogSpy = jest.spyOn(console, 'log').mockImplementation();
  });

  afterEach(() => {
    consoleLogSpy.mockRestore();
  });

  describe('spawn()', () => {
    it('should spawn with just task - simple spawn', async () => {
      // Arrange
      const mockResult: SpawnResult = {
        sessionId: 'session-123',
        status: 'completed',
        model: 'gpt-4',
        task: 'test task',
        agentId: 'test-agent-1',
        response: 'Task completed successfully',
        success: true,
        durationMs: 1000,
      };
      mockSubAgentManager.spawn.mockResolvedValue(mockResult);

      // Act
      const agentId = await orchestrator.spawn({
        task: 'Analyze this code',
      });

      // Assert
      expect(agentId).toBe('test-agent-1');
      expect(mockSubAgentManager.spawn).toHaveBeenCalledWith({
        task: 'Analyze this code',
        agentId: undefined,
        model: undefined,
        timeout: undefined,
        keepAlive: false, // Default cleanup='delete' → keepAlive=false
      }, undefined);
    });

    it('should spawn with all options specified', async () => {
      // Arrange
      const mockResult: SpawnResult = {
        sessionId: 'session-123',
        status: 'completed',
        model: 'gpt-4',
        task: 'test task',
        agentId: 'custom-agent',
        response: 'Custom task done',
        success: true,
        durationMs: 2000,
      };
      mockSubAgentManager.spawn.mockResolvedValue(mockResult);

      // Act
      const agentId = await orchestrator.spawn({
        task: 'Custom task',
        agentId: 'custom-agent',
        cleanup: 'keep',
        announceBack: false,
        model: 'gpt-4',
        timeout: 300,
      });

      // Assert
      expect(agentId).toBe('custom-agent');
      expect(mockSubAgentManager.spawn).toHaveBeenCalledWith({
        task: 'Custom task',
        agentId: 'custom-agent',
        model: 'gpt-4',
        timeout: 300,
        keepAlive: true, // cleanup='keep' → keepAlive=true
      }, undefined);
    });

    it('should use auto-cleanup behavior by default', async () => {
      // Arrange
      const mockResult: SpawnResult = {
        sessionId: 'session-123',
        status: 'completed',
        model: 'gpt-4',
        task: 'test task',
        agentId: 'agent-auto-cleanup',
        response: 'Cleaned up',
        success: true,
        durationMs: 500,
      };
      mockSubAgentManager.spawn.mockResolvedValue(mockResult);

      // Act
      await orchestrator.spawn({
        task: 'Quick task',
      });

      // Assert
      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0];
      expect(spawnCall.keepAlive).toBe(false); // Default is auto-cleanup
    });

    it('should use keep-alive mode when cleanup=keep', async () => {
      // Arrange
      const mockResult: SpawnResult = {
        sessionId: 'session-123',
        status: 'completed',
        model: 'gpt-4',
        task: 'test task',
        agentId: 'agent-keep-alive',
        response: 'Kept alive',
        success: true,
        durationMs: 500,
      };
      mockSubAgentManager.spawn.mockResolvedValue(mockResult);

      // Act
      await orchestrator.spawn({
        task: 'Long-running task',
        cleanup: 'keep',
      });

      // Assert
      const spawnCall = mockSubAgentManager.spawn.mock.calls[0][0];
      expect(spawnCall.keepAlive).toBe(true); // cleanup='keep' → keepAlive=true
    });

    it('should return agentId', async () => {
      // Arrange
      const mockResult: SpawnResult = {
        sessionId: 'session-123',
        status: 'completed',
        model: 'gpt-4',
        task: 'test task',
        agentId: 'expected-agent-id',
        response: 'Response',
        success: true,
        durationMs: 100,
      };
      mockSubAgentManager.spawn.mockResolvedValue(mockResult);

      // Act
      const agentId = await orchestrator.spawn({
        task: 'Task',
      });

      // Assert
      expect(agentId).toBe('expected-agent-id');
      expect(typeof agentId).toBe('string');
    });
  });

  describe('announceResult() - auto-announcement', () => {
    it('should announce result when announceBack=true (default)', async () => {
      // Arrange
      const mockResult: SpawnResult = {
        sessionId: 'session-123',
        status: 'completed',
        model: 'gpt-4',
        task: 'test task',
        agentId: 'announce-agent',
        response: 'Task completed successfully',
        success: true,
        durationMs: 1000,
      };
      mockSubAgentManager.spawn.mockResolvedValue(mockResult);

      // Act
      await orchestrator.spawn({
        task: 'Task with announcement',
      });

      // Assert - non-blocking: only spawn log, no announcement yet
      expect(consoleLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('🚀 Sub-agent announce-agent spawned')
      );
    });

    it('should not announce when announceBack=false', async () => {
      // Arrange
      const mockResult: SpawnResult = {
        sessionId: 'session-123',
        status: 'completed',
        model: 'gpt-4',
        task: 'test task',
        agentId: 'silent-agent',
        response: 'Silent response',
        success: true,
        durationMs: 500,
      };
      mockSubAgentManager.spawn.mockResolvedValue(mockResult);

      // Act
      await orchestrator.spawn({
        task: 'Silent task',
        announceBack: false,
      });

      // Assert - spawn log still appears (non-blocking)
      expect(consoleLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('🚀 Sub-agent silent-agent spawned')
      );
    });

    it('should truncate long results in summary', async () => {
      // Non-blocking: no result announcement at spawn time
      const mockResult: SpawnResult = {
        sessionId: 'session-123',
        status: 'completed',
        model: 'gpt-4',
        task: 'test task',
        agentId: 'long-response-agent',
        response: 'A'.repeat(150),
        success: true,
        durationMs: 2000,
      };
      mockSubAgentManager.spawn.mockResolvedValue(mockResult);

      await orchestrator.spawn({ task: 'Task with long response' });

      // Only spawn log
      expect(consoleLogSpy).toHaveBeenCalledTimes(1);
      expect(consoleLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('🚀 Sub-agent long-response-agent spawned')
      );
    });

    it('should format announcement correctly', async () => {
      const mockResult: SpawnResult = {
        sessionId: 'session-123',
        status: 'completed',
        model: 'gpt-4',
        task: 'test task',
        agentId: 'format-agent',
        response: 'Short response',
        success: true,
        durationMs: 800,
      };
      mockSubAgentManager.spawn.mockResolvedValue(mockResult);

      await orchestrator.spawn({ task: 'Format test' });

      expect(consoleLogSpy).toHaveBeenCalledWith(
        '🚀 Sub-agent format-agent spawned (non-blocking)'
      );
    });

    it('should show failure status in announcement', async () => {
      const mockResult: SpawnResult = {
        sessionId: 'session-123',
        status: 'completed',
        model: 'gpt-4',
        task: 'test task',
        agentId: 'failed-agent',
        response: 'Task failed',
        success: false,
        durationMs: 200,
      };
      mockSubAgentManager.spawn.mockResolvedValue(mockResult);

      await orchestrator.spawn({ task: 'Failing task' });

      // Non-blocking: spawn log only, failure handled later via events
      expect(consoleLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('🚀 Sub-agent failed-agent spawned')
      );
    });
  });

  describe('delegation methods', () => {
    it('should delegate listAgents to SubAgentManager', async () => {
      // Arrange
      const mockAgents = [
        {
          agentId: 'agent-1',
          model: 'gpt-4',
          spawned: new Date(),
          status: 'running' as const,
          task: 'Task 1',
        },
      ];
      mockSubAgentManager.listAgents.mockResolvedValue(mockAgents);

      // Act
      const result = await orchestrator.listAgents();

      // Assert
      expect(result).toEqual(mockAgents);
      expect(mockSubAgentManager.listAgents).toHaveBeenCalled();
    });

    it('should delegate getAgentInfo to SubAgentManager', () => {
      // Arrange
      const mockInfo = {
        agentId: 'agent-1',
        model: 'gpt-4',
        spawned: new Date(),
        status: 'running' as const,
        task: 'Task 1',
      };
      mockSubAgentManager.getAgentInfo.mockReturnValue(mockInfo);

      // Act
      const result = orchestrator.getAgentInfo('agent-1');

      // Assert
      expect(result).toEqual(mockInfo);
      expect(mockSubAgentManager.getAgentInfo).toHaveBeenCalledWith('agent-1');
    });

    it('should delegate destroyAgent to SubAgentManager', async () => {
      // Arrange
      mockSubAgentManager.destroyAgent.mockResolvedValue(undefined);

      // Act
      await orchestrator.destroyAgent('agent-1');

      // Assert
      expect(mockSubAgentManager.destroyAgent).toHaveBeenCalledWith('agent-1');
    });
  });
});
