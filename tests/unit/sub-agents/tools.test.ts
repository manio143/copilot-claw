/**
 * Tests for sub-agent tool registration stubs
 */

import {
  registerSubAgentTools,
  sessionsSpawnTool,
  sessionsListTool,
  sessionsSendTool,
  sessionsHistoryTool,
  sessionsDestroyTool,
} from '../../../src/agent/sub-agents/tools';
import { OpenClawStyleOrchestrator } from '../../../src/agent/sub-agents/OpenClawStyleOrchestrator';
import { AgentInfo } from '../../../src/agent/sub-agents/types';

describe('Sub-Agent Tool Registration Stubs', () => {
  let mockOrchestrator: jest.Mocked<OpenClawStyleOrchestrator>;
  let consoleLogSpy: jest.SpyInstance;

  beforeEach(() => {
    // Mock OpenClawStyleOrchestrator
    mockOrchestrator = {
      spawn: jest.fn(),
      listAgents: jest.fn(),
      getAgentInfo: jest.fn(),
      destroyAgent: jest.fn(),
    } as any;

    // Spy on console.log
    consoleLogSpy = jest.spyOn(console, 'log').mockImplementation();
  });

  afterEach(() => {
    consoleLogSpy.mockRestore();
  });

  describe('registerSubAgentTools()', () => {
    it('should execute without error', () => {
      // Act & Assert
      expect(() => {
        registerSubAgentTools(mockOrchestrator);
      }).not.toThrow();
    });

    it('should log available tools', () => {
      // Act
      registerSubAgentTools(mockOrchestrator);

      // Assert
      expect(consoleLogSpy).toHaveBeenCalledWith(
        'Sub-agent tools ready for registration:'
      );
      expect(consoleLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('sessions_spawn')
      );
      expect(consoleLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('sessions_list')
      );
      expect(consoleLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('sessions_send')
      );
      expect(consoleLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('sessions_history')
      );
    });
  });

  describe('sessionsSpawnTool()', () => {
    it('should call orchestrator.spawn with correct params', async () => {
      // Arrange
      mockOrchestrator.spawn.mockResolvedValue('agent-123');

      // Act
      const result = await sessionsSpawnTool(mockOrchestrator, {
        task: 'Test task',
        agentId: 'custom-id',
        cleanup: 'delete',
      });

      // Assert
      expect(result).toBe('agent-123');
      expect(mockOrchestrator.spawn).toHaveBeenCalledWith({
        task: 'Test task',
        agentId: 'custom-id',
        cleanup: 'delete',
        announceBack: undefined,
        model: undefined,
      });
    });

    it('should map cleanup parameter correctly', async () => {
      // Arrange
      mockOrchestrator.spawn.mockResolvedValue('agent-456');

      // Act
      await sessionsSpawnTool(mockOrchestrator, {
        task: 'Keep alive task',
        cleanup: 'keep',
      });

      // Assert
      const spawnCall = mockOrchestrator.spawn.mock.calls[0][0];
      expect(spawnCall.cleanup).toBe('keep');
    });

    it('should default cleanup to delete for invalid values', async () => {
      // Arrange
      mockOrchestrator.spawn.mockResolvedValue('agent-789');

      // Act
      await sessionsSpawnTool(mockOrchestrator, {
        task: 'Task with invalid cleanup',
        cleanup: 'invalid' as any,
      });

      // Assert
      const spawnCall = mockOrchestrator.spawn.mock.calls[0][0];
      expect(spawnCall.cleanup).toBe('delete');
    });

    it('should pass through optional parameters', async () => {
      // Arrange
      mockOrchestrator.spawn.mockResolvedValue('agent-full');

      // Act
      await sessionsSpawnTool(mockOrchestrator, {
        task: 'Full options task',
        agentId: 'full-agent',
        cleanup: 'keep',
        announceBack: false,
        model: 'gpt-4',
      });

      // Assert
      expect(mockOrchestrator.spawn).toHaveBeenCalledWith({
        task: 'Full options task',
        agentId: 'full-agent',
        cleanup: 'keep',
        announceBack: false,
        model: 'gpt-4',
      });
    });
  });

  describe('sessionsListTool()', () => {
    it('should call orchestrator.listAgents', async () => {
      // Arrange
      const mockAgents: AgentInfo[] = [
        {
          agentId: 'agent-1',
          model: 'gpt-4',
          spawned: new Date(),
          status: 'active',
          task: 'Task 1',
        },
        {
          agentId: 'agent-2',
          model: 'gpt-3.5-turbo',
          spawned: new Date(),
          status: 'completed',
          task: 'Task 2',
        },
      ];
      mockOrchestrator.listAgents.mockResolvedValue(mockAgents);

      // Act
      const result = await sessionsListTool(mockOrchestrator);

      // Assert
      expect(result).toEqual(mockAgents);
      expect(mockOrchestrator.listAgents).toHaveBeenCalled();
    });

    it('should return empty array when no agents', async () => {
      // Arrange
      mockOrchestrator.listAgents.mockResolvedValue([]);

      // Act
      const result = await sessionsListTool(mockOrchestrator);

      // Assert
      expect(result).toEqual([]);
    });
  });

  describe('sessionsSendTool()', () => {
    it('should verify agent exists', async () => {
      // Arrange
      const mockAgentInfo: AgentInfo = {
        agentId: 'agent-1',
        model: 'gpt-4',
        spawned: new Date(),
        status: 'active',
        task: 'Task 1',
      };
      mockOrchestrator.getAgentInfo.mockReturnValue(mockAgentInfo);

      // Act
      const result = await sessionsSendTool(mockOrchestrator, {
        agentId: 'agent-1',
        message: 'Hello agent',
      });

      // Assert
      expect(mockOrchestrator.getAgentInfo).toHaveBeenCalledWith('agent-1');
      expect(result).toContain('agent-1');
      expect(result).toContain('placeholder');
    });

    it('should throw error if agent not found', async () => {
      // Arrange
      mockOrchestrator.getAgentInfo.mockReturnValue(undefined);

      // Act & Assert
      await expect(
        sessionsSendTool(mockOrchestrator, {
          agentId: 'nonexistent',
          message: 'Hello',
        })
      ).rejects.toThrow('Agent not found: nonexistent');
    });

    it('should log TODO message', async () => {
      // Arrange
      const mockAgentInfo: AgentInfo = {
        agentId: 'agent-1',
        model: 'gpt-4',
        spawned: new Date(),
        status: 'active',
        task: 'Task 1',
      };
      mockOrchestrator.getAgentInfo.mockReturnValue(mockAgentInfo);

      // Act
      await sessionsSendTool(mockOrchestrator, {
        agentId: 'agent-1',
        message: 'Test message',
      });

      // Assert
      expect(consoleLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('TODO: Send message')
      );
    });
  });

  describe('sessionsHistoryTool()', () => {
    it('should verify agent exists', async () => {
      // Arrange
      const mockAgentInfo: AgentInfo = {
        agentId: 'agent-1',
        model: 'gpt-4',
        spawned: new Date(),
        status: 'active',
        task: 'Task 1',
      };
      mockOrchestrator.getAgentInfo.mockReturnValue(mockAgentInfo);

      // Act
      const result = await sessionsHistoryTool(mockOrchestrator, {
        agentId: 'agent-1',
      });

      // Assert
      expect(mockOrchestrator.getAgentInfo).toHaveBeenCalledWith('agent-1');
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBeGreaterThan(0);
    });

    it('should throw error if agent not found', async () => {
      // Arrange
      mockOrchestrator.getAgentInfo.mockReturnValue(undefined);

      // Act & Assert
      await expect(
        sessionsHistoryTool(mockOrchestrator, {
          agentId: 'nonexistent',
        })
      ).rejects.toThrow('Agent not found: nonexistent');
    });

    it('should accept limit parameter', async () => {
      // Arrange
      const mockAgentInfo: AgentInfo = {
        agentId: 'agent-1',
        model: 'gpt-4',
        spawned: new Date(),
        status: 'active',
        task: 'Task 1',
      };
      mockOrchestrator.getAgentInfo.mockReturnValue(mockAgentInfo);

      // Act
      await sessionsHistoryTool(mockOrchestrator, {
        agentId: 'agent-1',
        limit: 10,
      });

      // Assert
      expect(consoleLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('limit: 10')
      );
    });

    it('should log TODO message', async () => {
      // Arrange
      const mockAgentInfo: AgentInfo = {
        agentId: 'agent-1',
        model: 'gpt-4',
        spawned: new Date(),
        status: 'active',
        task: 'Task 1',
      };
      mockOrchestrator.getAgentInfo.mockReturnValue(mockAgentInfo);

      // Act
      await sessionsHistoryTool(mockOrchestrator, {
        agentId: 'agent-1',
      });

      // Assert
      expect(consoleLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('TODO: Retrieve history')
      );
    });
  });

  describe('sessionsDestroyTool()', () => {
    it('should call orchestrator.destroyAgent', async () => {
      // Arrange
      mockOrchestrator.destroyAgent.mockResolvedValue(undefined);

      // Act
      const result = await sessionsDestroyTool(mockOrchestrator, {
        agentId: 'agent-1',
      });

      // Assert
      expect(mockOrchestrator.destroyAgent).toHaveBeenCalledWith('agent-1');
      expect(result).toContain('agent-1');
      expect(result).toContain('destroyed');
    });

    it('should propagate errors from destroyAgent', async () => {
      // Arrange
      mockOrchestrator.destroyAgent.mockRejectedValue(
        new Error('Agent not found')
      );

      // Act & Assert
      await expect(
        sessionsDestroyTool(mockOrchestrator, {
          agentId: 'nonexistent',
        })
      ).rejects.toThrow('Agent not found');
    });
  });
});
