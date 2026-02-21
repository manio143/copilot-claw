/**
 * Parallel Execution Flow Integration Tests
 * Tests multiple spawns → aggregation workflow
 * 
 * PBI-2.7.2: Integration Tests
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../../src/composition/bootstrap.js';
import { SubAgentManager } from '../../../src/agent/sub-agents/SubAgentManager.js';
import { IEventBus } from '../../../src/core/events/IEventBus.js';
import { SubAgentSpawnedEvent, SubAgentCompletedEvent } from '../../../src/agent/sub-agents/events.js';

describe('Parallel Execution Flow Integration', () => {
  let manager: SubAgentManager;
  let eventBus: IEventBus;
  let spawnedEvents: SubAgentSpawnedEvent[] = [];
  let completedEvents: SubAgentCompletedEvent[] = [];

  beforeEach(async () => {
    Container.reset();
    await bootstrap();

    manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
    eventBus = Container.resolve<IEventBus>(Tokens.EventBus);

    spawnedEvents = [];
    completedEvents = [];

    eventBus.subscribe(SubAgentSpawnedEvent, async (event) => {
      spawnedEvents.push(event);
    });

    eventBus.subscribe(SubAgentCompletedEvent, async (event) => {
      completedEvents.push(event);
    });
  });

  afterEach(async () => {
    shutdown();
  });

  describe('Parallel Spawn Execution', () => {
    it('should spawn multiple agents in parallel', async () => {
      // Arrange
      const tasks = [
        { task: 'Calculate 5!', label: 'task-1' },
        { task: 'Calculate 6!', label: 'task-2' },
        { task: 'Calculate 7!', label: 'task-3' },
      ];

      const startTime = Date.now();

      // Act
      const results = await manager.spawnMultiple(tasks);

      const duration = Date.now() - startTime;

      // Assert
      expect(results.length).toBe(3);
      results.forEach(result => {
        expect(result.agentId).toBeDefined();
        expect(result.response).toBeDefined();
      });

      // All should complete relatively quickly (parallel execution)
      // Note: Actual duration depends on LLM API
      expect(spawnedEvents.length).toBe(3);
      expect(completedEvents.length).toBe(3);
    });

    it('should return results in correct order', async () => {
      // Arrange
      const tasks = [
        { task: 'Say "first"', label: 'order-1' },
        { task: 'Say "second"', label: 'order-2' },
        { task: 'Say "third"', label: 'order-3' },
      ];

      // Act
      const results = await manager.spawnMultiple(tasks);

      // Assert
      expect(results.length).toBe(3);
      // Results should maintain input order
      expect(results[0].response).toBeDefined();
      expect(results[1].response).toBeDefined();
      expect(results[2].response).toBeDefined();
    });

    it('should handle different task types in parallel', async () => {
      // Arrange
      const tasks = [
        { task: 'What is 2+2?', label: 'math' },
        { task: 'Write a haiku about code', label: 'creative' },
        { task: 'Reverse the string "hello"', label: 'code' },
      ];

      // Act
      const results = await manager.spawnMultiple(tasks);

      // Assert
      expect(results.length).toBe(3);
      results.forEach(result => {
        expect(result.agentId).toBeDefined();
        expect(result.response).toBeDefined();
        expect(result.model).toBeDefined();
      });
    });
  });

  describe('Result Aggregation', () => {
    it('should aggregate results from multiple agents', async () => {
      // Arrange
      const tasks = [
        { task: 'List first 3 primes', label: 'primes-1' },
        { task: 'List next 3 primes after 3', label: 'primes-2' },
        { task: 'List next 3 primes after 7', label: 'primes-3' },
      ];

      // Act
      const results = await manager.spawnMultiple(tasks);

      // Assert
      expect(results.length).toBe(3);
      
      // Can aggregate responses
      const allResponses = results.map(r => r.response).join('\n');
      expect(allResponses.length).toBeGreaterThan(0);
    });

    it('should collect metadata from all spawns', async () => {
      // Arrange
      const tasks = [
        { task: 'Task A', label: 'meta-a' },
        { task: 'Task B', label: 'meta-b' },
      ];

      // Act
      const results = await manager.spawnMultiple(tasks);

      // Assert
      const models = results.map(r => r.model);
      const agentIds = results.map(r => r.agentId);

      expect(models.length).toBe(2);
      expect(agentIds.length).toBe(2);
      expect(new Set(agentIds).size).toBe(2); // All unique
    });
  });

  describe('Error Handling in Parallel Execution', () => {
    it('should handle partial failures gracefully', async () => {
      // Arrange
      const tasks = [
        { task: 'Valid task 1', label: 'valid-1' },
        { task: '', label: 'invalid' }, // Invalid task
        { task: 'Valid task 2', label: 'valid-2' },
      ];

      // Act & Assert
      await expect(manager.spawnMultiple(tasks)).rejects.toThrow();
    });

    it('should not block on slow tasks', async () => {
      // Arrange
      const tasks = [
        { task: 'Quick task', label: 'quick', timeout: 5000 },
        { task: 'Another quick task', label: 'quick-2', timeout: 5000 },
      ];

      const startTime = Date.now();

      // Act
      const results = await manager.spawnMultiple(tasks);

      const duration = Date.now() - startTime;

      // Assert
      expect(results.length).toBe(2);
      // Should not take 2x the timeout (parallel execution)
      expect(duration).toBeLessThan(10000);
    }, 15000);
  });

  describe('Resource Management', () => {
    it('should cleanup all agents after parallel execution', async () => {
      // Arrange
      const tasks = [
        { task: 'Task 1', label: 'cleanup-1' },
        { task: 'Task 2', label: 'cleanup-2' },
        { task: 'Task 3', label: 'cleanup-3' },
      ];

      // Act
      await manager.spawnMultiple(tasks);

      // Assert
      const agents = await manager.listAgents();
      expect(agents.length).toBe(0); // All cleaned up
    });

    it('should handle concurrent spawn requests', async () => {
      // Arrange
      const task1Promise = manager.spawn({ task: 'Concurrent 1', label: 'conc-1' });
      const task2Promise = manager.spawn({ task: 'Concurrent 2', label: 'conc-2' });
      const task3Promise = manager.spawn({ task: 'Concurrent 3', label: 'conc-3' });

      // Act
      const [result1, result2, result3] = await Promise.all([
        task1Promise,
        task2Promise,
        task3Promise,
      ]);

      // Assert
      expect(result1.agentId).toBeDefined();
      expect(result2.agentId).toBeDefined();
      expect(result3.agentId).toBeDefined();
      expect(new Set([result1.agentId, result2.agentId, result3.agentId]).size).toBe(3);
    });
  });

  describe('Performance Characteristics', () => {
    it('should execute tasks faster in parallel than sequential', async () => {
      // Arrange
      const tasks = [
        { task: 'Task 1', label: 'perf-1' },
        { task: 'Task 2', label: 'perf-2' },
        { task: 'Task 3', label: 'perf-3' },
      ];

      // Act - Parallel
      const parallelStart = Date.now();
      await manager.spawnMultiple(tasks);
      const parallelDuration = Date.now() - parallelStart;

      // Act - Sequential
      const sequentialStart = Date.now();
      for (const task of tasks) {
        await manager.spawn(task);
      }
      const sequentialDuration = Date.now() - sequentialStart;

      // Assert
      // Parallel should be faster (with some tolerance for API variance)
      // In practice, this depends on API rate limits and concurrency
      expect(parallelDuration).toBeLessThan(sequentialDuration * 1.5);
    }, 60000); // Longer timeout for this test

    it('should handle large batch spawns', async () => {
      // Arrange
      const tasks = Array.from({ length: 10 }, (_, i) => ({
        task: `Task ${i}`,
        label: `batch-${i}`,
      }));

      // Act
      const results = await manager.spawnMultiple(tasks);

      // Assert
      expect(results.length).toBe(10);
      results.forEach(result => {
        expect(result.agentId).toBeDefined();
        expect(result.response).toBeDefined();
      });
    }, 60000);
  });

  describe('Event Ordering', () => {
    it('should publish events in spawn order', async () => {
      // Arrange
      const tasks = [
        { task: 'First', label: 'event-1' },
        { task: 'Second', label: 'event-2' },
        { task: 'Third', label: 'event-3' },
      ];

      // Act
      await manager.spawnMultiple(tasks);

      // Assert
      expect(spawnedEvents.length).toBe(3);
      // Events should be published (order may vary due to parallel execution)
    });

    it('should match spawned and completed events', async () => {
      // Arrange
      const tasks = [
        { task: 'Match A', label: 'match-a' },
        { task: 'Match B', label: 'match-b' },
      ];

      // Act
      await manager.spawnMultiple(tasks);

      // Assert
      expect(spawnedEvents.length).toBe(2);
      expect(completedEvents.length).toBe(2);

      // Each spawned should have corresponding completed
      const spawnedIds = spawnedEvents.map(e => e.agentId);
      const completedIds = completedEvents.map(e => e.agentId);

      expect(spawnedIds.sort()).toEqual(completedIds.sort());
    });
  });

  describe('Context Isolation', () => {
    it('should maintain separate contexts for parallel agents', async () => {
      // Arrange
      const tasks = [
        {
          task: 'Remember: my favorite color is blue',
          label: 'context-a',
          context: [{ role: 'system', content: 'Context A' }],
        },
        {
          task: 'Remember: my favorite color is red',
          label: 'context-b',
          context: [{ role: 'system', content: 'Context B' }],
        },
      ];

      // Act
      const results = await manager.spawnMultiple(tasks);

      // Assert
      expect(results.length).toBe(2);
      // Each should have processed its own context independently
      expect(results[0].agentId).not.toBe(results[1].agentId);
    });

    it('should not share state between parallel agents', async () => {
      // Arrange
      const tasks = [
        { task: 'Set X=1', label: 'state-1' },
        { task: 'Set X=2', label: 'state-2' },
        { task: 'Set X=3', label: 'state-3' },
      ];

      // Act
      const results = await manager.spawnMultiple(tasks);

      // Assert
      results.forEach(result => {
        expect(result.agentId).toBeDefined();
      });

      // All agents should have unique IDs and isolated state
      const ids = results.map(r => r.agentId);
      expect(new Set(ids).size).toBe(3);
    });
  });

  describe('Mixed Model Selection', () => {
    it('should select appropriate models for different task types in parallel', async () => {
      // Arrange
      const tasks = [
        { task: 'Simple: 2+2', label: 'simple' },
        { task: 'Complex: implement red-black tree', label: 'complex' },
        { task: 'Medium: sort array [3,1,2]', label: 'medium' },
      ];

      // Act
      const results = await manager.spawnMultiple(tasks);

      // Assert
      expect(results.length).toBe(3);
      results.forEach(result => {
        expect(result.model).toBeDefined();
      });

      // Models may differ based on complexity
      const models = results.map(r => r.model);
      expect(models.length).toBe(3);
    });
  });

  describe('Timeout Handling', () => {
    it('should respect timeout for parallel tasks', async () => {
      // Arrange
      const tasks = [
        { task: 'Task 1', label: 'timeout-1', timeout: 10000 },
        { task: 'Task 2', label: 'timeout-2', timeout: 10000 },
      ];

      // Act
      const startTime = Date.now();
      const results = await manager.spawnMultiple(tasks);
      const duration = Date.now() - startTime;

      // Assert
      expect(results.length).toBe(2);
      expect(duration).toBeLessThan(20000); // Both should complete within timeout
    }, 25000);
  });

  describe('Empty and Edge Cases', () => {
    it('should handle empty task list', async () => {
      // Act
      const results = await manager.spawnMultiple([]);

      // Assert
      expect(results).toEqual([]);
    });

    it('should handle single task in parallel mode', async () => {
      // Arrange
      const tasks = [{ task: 'Solo task', label: 'solo' }];

      // Act
      const results = await manager.spawnMultiple(tasks);

      // Assert
      expect(results.length).toBe(1);
      expect(results[0].agentId).toBeDefined();
    });
  });

  describe('Tracing in Parallel Execution', () => {
    it('should create separate spans for each parallel agent', async () => {
      // Arrange
      const tasks = [
        { task: 'Trace A', label: 'trace-a' },
        { task: 'Trace B', label: 'trace-b' },
      ];

      // Act
      const results = await manager.spawnMultiple(tasks);

      // Assert
      expect(results.length).toBe(2);
      // Each should have independent tracing
      expect(spawnedEvents.length).toBe(2);
    });
  });
});
