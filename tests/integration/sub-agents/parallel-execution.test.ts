/**
 * Integration tests for parallel sub-agent execution
 * Tests that multiple sub-agents can be spawned in parallel with fault tolerance
 * 
 * PBI-2.6.3: Implement Parallel Execution
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../../src/composition/bootstrap.js';
import { SubAgentManager } from '../../../src/agent/sub-agents/SubAgentManager.js';
import { SpawnResult } from '../../../src/agent/sub-agents/types.js';

describe('Parallel Sub-agent Execution', () => {
  beforeEach(async () => {
    Container.reset();
    await bootstrap();
  });

  afterEach(async () => {
    shutdown();
  });

  describe('spawnMultiple() Method', () => {
    it('should exist on SubAgentManager', () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      // Assert
      expect(typeof subAgentManager.spawnMultiple).toBe('function');
    });

    it('should accept an array of spawn options', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'test-agent-1',

        sessionId: 'session-1',

        status: 'running',

        model: 'gpt-4',

        task: 'test task',

        response: 'Task completed',

        success: true,

        durationMs: 100
      });

      // Act
      const results = await subAgentManager.spawnMultiple([
        { task: 'Task 1' },
        { task: 'Task 2' },
      ]);

      // Assert
      expect(Array.isArray(results)).toBe(true);
      expect(spawnSpy).toHaveBeenCalledTimes(2);
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should return an array of spawn results', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'test-agent-1',

        sessionId: 'session-1',

        status: 'running',

        model: 'gpt-4',

        task: 'test task',

        response: 'Task completed',

        success: true,

        durationMs: 100
      });

      // Act
      const results = await subAgentManager.spawnMultiple([
        { task: 'Task 1' },
      ]);

      // Assert
      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        agentId: expect.any(String),
        response: expect.any(String),
        success: true,
        durationMs: expect.any(Number),
      });
      
      // Cleanup
      spawnSpy.mockRestore();
    });
  });

  describe('Parallel Execution - All Succeed', () => {
    it('should spawn 3 agents in parallel, all succeed', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let spawnCount = 0;
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        spawnCount++;
        const agentNum = spawnCount;
        
        // Simulate async delay
        await new Promise(resolve => setTimeout(resolve, 10));
        
        return {
          agentId: `test-agent-${agentNum}`,
          response: `Task ${agentNum} completed`,
          success: true,
          durationMs: 100,
        };
      });

      // Act
      const results = await subAgentManager.spawnMultiple([
        { task: 'Analyze file A' },
        { task: 'Analyze file B' },
        { task: 'Analyze file C' },
      ]);

      // Assert
      expect(results).toHaveLength(3);
      expect(results.every(r => r.success)).toBe(true);
      expect(results[0].agentId).toBe('test-agent-1');
      expect(results[1].agentId).toBe('test-agent-2');
      expect(results[2].agentId).toBe('test-agent-3');
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should execute spawns in parallel (not sequential)', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const timestamps: number[] = [];
      
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        timestamps.push(Date.now());
        
        // Simulate async work
        await new Promise(resolve => setTimeout(resolve, 50));
        
        return {
          agentId: `agent-${timestamps.length}`,
          response: 'Completed',
          success: true,
          durationMs: 50,
        };
      });

      // Act
      const startTime = Date.now();
      await subAgentManager.spawnMultiple([
        { task: 'Task 1' },
        { task: 'Task 2' },
        { task: 'Task 3' },
      ]);
      const endTime = Date.now();
      const totalDuration = endTime - startTime;

      // Assert - parallel execution should take ~50ms (not 150ms sequential)
      // Allow some overhead for test execution
      expect(totalDuration).toBeLessThan(150);
      
      // All spawns should start within a short time window (parallel)
      const timeDiff1 = timestamps[1] - timestamps[0];
      const timeDiff2 = timestamps[2] - timestamps[1];
      expect(timeDiff1).toBeLessThan(20); // Started almost simultaneously
      expect(timeDiff2).toBeLessThan(20);
      
      // Cleanup
      spawnSpy.mockRestore();
    });
  });

  describe('Partial Failure Handling', () => {
    it('should spawn 3 agents, 1 fails, others succeed', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let spawnCount = 0;
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        spawnCount++;
        const agentNum = spawnCount;
        
        // Second spawn fails
        if (agentNum === 2) {
          throw new Error('Spawn failed');
        }
        
        return {
          agentId: `test-agent-${agentNum}`,
          response: `Task ${agentNum} completed`,
          success: true,
          durationMs: 100,
        };
      });

      // Act
      const results = await subAgentManager.spawnMultiple([
        { task: 'Task 1' },
        { task: 'Task 2' }, // Will fail
        { task: 'Task 3' },
      ]);

      // Assert
      expect(results).toHaveLength(3);
      expect(results[0].success).toBe(true);
      expect(results[1].success).toBe(false);
      expect(results[2].success).toBe(true);
      
      // Failed result should have error info
      expect(results[1].agentId).toBe('failed');
      expect(results[1].response).toContain('Error');
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should return partial results if some fail', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let spawnCount = 0;
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        spawnCount++;
        const agentNum = spawnCount;
        
        // First and third fail
        if (agentNum === 1 || agentNum === 3) {
          throw new Error(`Spawn ${agentNum} failed`);
        }
        
        return {
          agentId: `test-agent-${agentNum}`,
          response: `Task ${agentNum} completed`,
          success: true,
          durationMs: 100,
        };
      });

      // Act
      const results = await subAgentManager.spawnMultiple([
        { task: 'Task 1' }, // Will fail
        { task: 'Task 2' },
        { task: 'Task 3' }, // Will fail
      ]);

      // Assert
      expect(results).toHaveLength(3);
      
      // Count successful vs failed
      const successCount = results.filter(r => r.success).length;
      const failCount = results.filter(r => !r.success).length;
      
      expect(successCount).toBe(1);
      expect(failCount).toBe(2);
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should not throw error if one spawn fails', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let spawnCount = 0;
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        spawnCount++;
        
        if (spawnCount === 2) {
          throw new Error('Spawn failed');
        }
        
        return {
          agentId: `test-agent-${spawnCount}`,

          sessionId: `session-${spawnCount}`,

          status: 'running',

          model: 'gpt-4',

          task: 'test task',

          response: 'Completed',

          success: true,

          durationMs: 100
        };
      });

      // Act & Assert - should not throw
      await expect(
        subAgentManager.spawnMultiple([
          { task: 'Task 1' },
          { task: 'Task 2' },
          { task: 'Task 3' },
        ])
      ).resolves.toBeDefined();
      
      // Cleanup
      spawnSpy.mockRestore();
    });
  });

  describe('Result Ordering', () => {
    it('should return results in same order as input tasks', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let spawnCount = 0;
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        spawnCount++;
        const agentNum = spawnCount;
        
        // Add variable delays to simulate out-of-order completion
        const delay = agentNum === 1 ? 30 : agentNum === 2 ? 10 : 20;
        await new Promise(resolve => setTimeout(resolve, delay));
        
        return {
          agentId: `agent-${agentNum}`,
          response: options.task,
          success: true,
          durationMs: delay,
        };
      });

      // Act
      const results = await subAgentManager.spawnMultiple([
        { task: 'Task A' },
        { task: 'Task B' },
        { task: 'Task C' },
      ]);

      // Assert - results should match input order despite variable completion times
      expect(results[0].response).toBe('Task A');
      expect(results[1].response).toBe('Task B');
      expect(results[2].response).toBe('Task C');
      
      // Cleanup
      spawnSpy.mockRestore();
    });
  });

  describe('Tracing Integration', () => {
    it('should trace parallel spawns with task count', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'test-agent-1',

        sessionId: 'session-1',

        status: 'running',

        model: 'gpt-4',

        task: 'test task',

        response: 'Completed',

        success: true,

        durationMs: 100
      });

      // Act - verify tracing doesn't throw
      await expect(
        subAgentManager.spawnMultiple([
          { task: 'Task 1' },
          { task: 'Task 2' },
          { task: 'Task 3' },
        ])
      ).resolves.toBeDefined();

      // Assert - spawns should have been called
      expect(spawnSpy).toHaveBeenCalledTimes(3);
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should show parallel spans with overlapping timestamps', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const startTimes: number[] = [];
      
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        startTimes.push(Date.now());
        await new Promise(resolve => setTimeout(resolve, 10));
        
        return {
          agentId: `agent-${startTimes.length}`,
          response: 'Completed',
          success: true,
          durationMs: 10,
        };
      });

      // Act
      await subAgentManager.spawnMultiple([
        { task: 'Task 1' },
        { task: 'Task 2' },
        { task: 'Task 3' },
      ]);

      // Assert - all should start within a short time window (overlapping)
      const maxTimeDiff = Math.max(
        startTimes[1] - startTimes[0],
        startTimes[2] - startTimes[1]
      );
      expect(maxTimeDiff).toBeLessThan(20);
      
      // Cleanup
      spawnSpy.mockRestore();
    });
  });

  describe('Performance Improvement', () => {
    it('should be faster than sequential execution', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const delay = 50;
      
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        await new Promise(resolve => setTimeout(resolve, delay));
        
        return {
          agentId: 'test-agent',
          response: 'Completed',
          success: true,
          durationMs: delay,
        };
      });

      // Act - parallel execution
      const parallelStart = Date.now();
      await subAgentManager.spawnMultiple([
        { task: 'Task 1' },
        { task: 'Task 2' },
        { task: 'Task 3' },
      ]);
      const parallelDuration = Date.now() - parallelStart;

      // Act - sequential execution
      const sequentialStart = Date.now();
      await subAgentManager.spawn({ task: 'Task 1' });
      await subAgentManager.spawn({ task: 'Task 2' });
      await subAgentManager.spawn({ task: 'Task 3' });
      const sequentialDuration = Date.now() - sequentialStart;

      // Assert - parallel should be significantly faster
      expect(parallelDuration).toBeLessThan(sequentialDuration);
      
      // Parallel should be roughly 1x delay, sequential should be 3x delay
      expect(parallelDuration).toBeLessThan(delay + 50); // Allow overhead
      expect(sequentialDuration).toBeGreaterThan(delay * 2.5); // Should be ~3x
      
      // Cleanup
      spawnSpy.mockRestore();
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty array input', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      // Act
      const results = await subAgentManager.spawnMultiple([]);

      // Assert
      expect(results).toEqual([]);
    });

    it('should handle single task (still uses parallel codepath)', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'test-agent-1',

        sessionId: 'session-1',

        status: 'running',

        model: 'gpt-4',

        task: 'test task',

        response: 'Completed',

        success: true,

        durationMs: 100
      });

      // Act
      const results = await subAgentManager.spawnMultiple([
        { task: 'Task 1' },
      ]);

      // Assert
      expect(results).toHaveLength(1);
      expect(results[0].success).toBe(true);
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should handle all spawns failing', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        throw new Error('All spawns fail');
      });

      // Act
      const results = await subAgentManager.spawnMultiple([
        { task: 'Task 1' },
        { task: 'Task 2' },
        { task: 'Task 3' },
      ]);

      // Assert
      expect(results).toHaveLength(3);
      expect(results.every(r => !r.success)).toBe(true);
      expect(results.every(r => r.agentId === 'failed')).toBe(true);
      
      // Cleanup
      spawnSpy.mockRestore();
    });
  });
});
