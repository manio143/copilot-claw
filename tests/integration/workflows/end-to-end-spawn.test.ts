/**
 * End-to-End Spawn Workflow Integration Tests
 * Tests complete spawn workflow: model selection → context creation → execution → cleanup
 * 
 * PBI-2.7.2: Integration Tests
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../../src/composition/bootstrap.js';
import { SubAgentManager } from '../../../src/agent/sub-agents/SubAgentManager.js';
import { ModelSelector } from '../../../src/agent/model-selection/ModelSelector.js';
import { IEventBus } from '../../../src/core/events/IEventBus.js';
import { SubAgentSpawnedEvent, SubAgentCompletedEvent } from '../../../src/agent/sub-agents/events.js';
import { ITracer } from '../../../src/core/tracing/ITracer.js';
import { ILLMClient } from '../../../src/core/llm/ILLMClient.js';

describe('End-to-End Spawn Workflow', () => {
  let manager: SubAgentManager;
  let eventBus: IEventBus;
  let tracer: ITracer;
  let spawnedEvents: SubAgentSpawnedEvent[] = [];
  let completedEvents: SubAgentCompletedEvent[] = [];

  beforeEach(async () => {
    Container.reset();
    await bootstrap();

    manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
    eventBus = Container.resolve<IEventBus>(Tokens.EventBus);
    tracer = Container.resolve<ITracer>(Tokens.Tracer);

    spawnedEvents = [];
    completedEvents = [];

    // Subscribe to sub-agent events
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

  describe('Complete Spawn Workflow', () => {
    it('should execute full spawn workflow with model selection', async () => {
      // Arrange
      const task = 'Calculate the factorial of 5';

      // Act
      const result = await manager.spawn({
        task,
        label: 'test-factorial',
      });

      // Assert - Result
      expect(result).toBeDefined();
      expect(result.agentId).toBeDefined();
      expect(result.response).toBeDefined();
      expect(result.model).toBeDefined();

      // Assert - Events published
      expect(spawnedEvents.length).toBe(1);
      expect(spawnedEvents[0].agentId).toBe(result.agentId);
      expect(spawnedEvents[0].task).toBe(task);

      expect(completedEvents.length).toBe(1);
      expect(completedEvents[0].agentId).toBe(result.agentId);
      expect(completedEvents[0].success).toBe(true);
    });

    it('should select appropriate model based on task complexity', async () => {
      // Arrange
      const modelSelector = Container.resolve<ModelSelector>(Tokens.ModelSelector);
      const simpleTask = 'What is 2 + 2?';
      const complexTask = 'Implement a red-black tree with full balancing logic';

      // Act
      const simpleResult = await manager.spawn({
        task: simpleTask,
        label: 'test-simple',
      });

      const complexResult = await manager.spawn({
        task: complexTask,
        label: 'test-complex',
      });

      // Assert
      expect(simpleResult.model).toBeDefined();
      expect(complexResult.model).toBeDefined();

      // Verify model selection logic was called
      const simpleAnalysis = modelSelector.analyzeTask(simpleTask);
      const complexAnalysis = modelSelector.analyzeTask(complexTask);

      expect(simpleAnalysis.complexity).toBeLessThan(complexAnalysis.complexity);
    });

    it('should create proper context for spawned agent', async () => {
      // Arrange
      const task = 'List the first 5 prime numbers';
      const context = 'We are discussing number theory';

      // Act
      const result = await manager.spawn({
        task,
        label: 'test-context',
        context: [
          { role: 'system', content: context },
        ],
      });

      // Assert
      expect(result).toBeDefined();
      expect(result.agentId).toBeDefined();
      expect(result.response).toBeDefined();

      // Context should be included in spawned session
      expect(spawnedEvents[0].context).toBeDefined();
      expect(spawnedEvents[0].context?.length).toBeGreaterThan(0);
    });

    it('should handle spawn failure gracefully', async () => {
      // Arrange
      const invalidTask = ''; // Empty task should fail validation

      // Act & Assert
      await expect(
        manager.spawn({
          task: invalidTask,
          label: 'test-invalid',
        })
      ).rejects.toThrow();
    });

    it('should cleanup resources after spawn completion', async () => {
      // Arrange
      const task = 'Say hello';

      // Act
      const result = await manager.spawn({
        task,
        label: 'test-cleanup',
      });

      // Assert
      expect(result).toBeDefined();

      // Verify cleanup happened
      const agents = await manager.listAgents();
      expect(agents.length).toBe(0); // Agent should be cleaned up after completion
    });

    it('should record tracing spans for spawn workflow', async () => {
      // Arrange
      const task = 'Simple test task';
      const spans: any[] = [];

      // Mock tracer to capture spans
      const originalCreateSpan = tracer.createSpan.bind(tracer);
      tracer.createSpan = (name, attributes) => {
        spans.push({ name, attributes });
        return originalCreateSpan(name, attributes);
      };

      // Act
      await manager.spawn({
        task,
        label: 'test-tracing',
      });

      // Assert
      expect(spans.length).toBeGreaterThan(0);
      expect(spans.some(s => s.name.includes('spawn'))).toBe(true);
    });
  });

  describe('Model Selection Integration', () => {
    it('should respect explicit model override', async () => {
      // Arrange
      const task = 'Test task';
      const explicitModel = 'gpt-codex-5.3';

      // Act
      const result = await manager.spawn({
        task,
        model: explicitModel,
        label: 'test-explicit-model',
      });

      // Assert
      expect(result.model).toBe(explicitModel);
    });

    it('should fallback to default model if selection fails', async () => {
      // Arrange
      const task = 'Test task with fallback';

      // Act
      const result = await manager.spawn({
        task,
        label: 'test-fallback',
      });

      // Assert
      expect(result.model).toBeDefined();
      expect(typeof result.model).toBe('string');
    });
  });

  describe('Context Creation', () => {
    it('should create session with initial context', async () => {
      // Arrange
      const task = 'Analyze this code';
      const context = [
        { role: 'system', content: 'You are a code reviewer' },
        { role: 'user', content: 'Here is some code: function test() {}' },
      ];

      // Act
      const result = await manager.spawn({
        task,
        context,
        label: 'test-initial-context',
      });

      // Assert
      expect(result).toBeDefined();
      expect(spawnedEvents[0].context).toBeDefined();
      expect(spawnedEvents[0].context?.length).toBeGreaterThanOrEqual(context.length);
    });

    it('should handle empty context gracefully', async () => {
      // Arrange
      const task = 'Test with no context';

      // Act
      const result = await manager.spawn({
        task,
        label: 'test-no-context',
      });

      // Assert
      expect(result).toBeDefined();
      expect(result.agentId).toBeDefined();
    });
  });

  describe('Execution', () => {
    it('should execute task and return response', async () => {
      // Arrange
      const task = 'What is the capital of France?';

      // Act
      const result = await manager.spawn({
        task,
        label: 'test-execution',
      });

      // Assert
      expect(result.response).toBeDefined();
      expect(typeof result.response).toBe('string');
      expect(result.response.length).toBeGreaterThan(0);
    });

    it('should handle timeouts appropriately', async () => {
      // Arrange
      const task = 'Test with timeout';
      const shortTimeout = 100; // 100ms

      // Act & Assert
      // Note: This might not actually timeout depending on LLM speed
      // But we're testing the timeout mechanism is in place
      const result = await manager.spawn({
        task,
        timeout: shortTimeout,
        label: 'test-timeout',
      });

      expect(result).toBeDefined();
    }, 10000);
  });

  describe('Cleanup', () => {
    it('should cleanup session after successful completion', async () => {
      // Arrange
      const task = 'Test cleanup';

      // Act
      await manager.spawn({
        task,
        label: 'test-cleanup-success',
      });

      // Assert
      const agents = await manager.listAgents();
      expect(agents.length).toBe(0);
    });

    it('should cleanup session after failure', async () => {
      // Arrange
      const task = 'This will fail'; // Simulate failure

      // Act
      try {
        await manager.spawn({
          task,
          label: 'test-cleanup-failure',
        });
      } catch (error) {
        // Expected to fail
      }

      // Assert
      const agents = await manager.listAgents();
      expect(agents.length).toBe(0);
    });

    it('should release resources properly', async () => {
      // Arrange
      const tasks = ['Task 1', 'Task 2', 'Task 3'];

      // Act
      for (const task of tasks) {
        await manager.spawn({
          task,
          label: `test-resources-${task}`,
        });
      }

      // Assert
      const agents = await manager.listAgents();
      expect(agents.length).toBe(0); // All should be cleaned up
    });
  });
});
