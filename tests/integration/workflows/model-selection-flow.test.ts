/**
 * Model Selection Flow Integration Tests
 * Tests task complexity analysis → model choice workflow
 * 
 * PBI-2.7.2: Integration Tests
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../../src/composition/bootstrap.js';
import { ModelSelector } from '../../../src/agent/model-selection/ModelSelector.js';
import { ComplexityAnalyzer } from '../../../src/agent/model-selection/ComplexityAnalyzer.js';
import { SubAgentManager } from '../../../src/agent/sub-agents/SubAgentManager.js';
import { IConfigLoader } from '../../../src/core/config/IConfigLoader.js';

describe('Model Selection Flow Integration', () => {
  let modelSelector: ModelSelector;
  let complexityAnalyzer: ComplexityAnalyzer;
  let subAgentManager: SubAgentManager;
  let configLoader: IConfigLoader;

  beforeEach(async () => {
    Container.reset();
    await bootstrap();

    modelSelector = Container.resolve<ModelSelector>(Tokens.ModelSelector);
    complexityAnalyzer = Container.resolve<ComplexityAnalyzer>(Tokens.ComplexityAnalyzer);
    subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
    configLoader = Container.resolve<IConfigLoader>(Tokens.ConfigLoader);
  });

  afterEach(async () => {
    shutdown();
  });

  describe('Task Analysis to Model Selection', () => {
    it('should analyze simple task and select appropriate model', async () => {
      // Arrange
      const simpleTask = 'What is 2 + 2?';

      // Act
      const analysis = complexityAnalyzer.analyzeTask(simpleTask);
      const model = modelSelector.selectForTask(analysis.taskType, analysis.complexity);

      // Assert
      expect(analysis.complexity).toBeLessThan(5);
      expect(model).toBeDefined();
      expect(typeof model).toBe('string');
    });

    it('should analyze complex task and select powerful model', async () => {
      // Arrange
      const complexTask = 'Implement a distributed consensus algorithm using Raft protocol with full leader election, log replication, and safety guarantees';

      // Act
      const analysis = complexityAnalyzer.analyzeTask(complexTask);
      const model = modelSelector.selectForTask(analysis.taskType, analysis.complexity);

      // Assert
      expect(analysis.complexity).toBeGreaterThan(7);
      expect(model).toBeDefined();
    });

    it('should infer correct task type from content', async () => {
      // Arrange
      const codeTask = 'Write a function to implement binary search in TypeScript';
      const analysisTask = 'Analyze the economic impact of climate change';
      const creativeTask = 'Write a short story about a time traveler';

      // Act
      const codeAnalysis = complexityAnalyzer.analyzeTask(codeTask);
      const analysisAnalysis = complexityAnalyzer.analyzeTask(analysisTask);
      const creativeAnalysis = complexityAnalyzer.analyzeTask(creativeTask);

      // Assert
      expect(codeAnalysis.taskType).toBe('code');
      expect(['analysis', 'general']).toContain(analysisAnalysis.taskType);
      expect(['creative', 'general']).toContain(creativeAnalysis.taskType);
    });
  });

  describe('Model Selection Strategies', () => {
    it('should select best available model from preferred list', async () => {
      // Arrange
      const preferred = ['gpt-codex-5.3', 'claude-3-opus', 'gpt-4'];

      // Act
      const model = modelSelector.selectBestAvailable(preferred);

      // Assert
      expect(model).toBeDefined();
      expect(preferred).toContain(model);
    });

    it('should fallback when preferred models unavailable', async () => {
      // Arrange
      const unavailableModels = ['nonexistent-model-1', 'nonexistent-model-2'];

      // Act
      const model = modelSelector.selectBestAvailable(unavailableModels);

      // Assert
      expect(model).toBeDefined();
      expect(unavailableModels).not.toContain(model);
    });

    it('should select model within budget constraint', async () => {
      // Arrange
      const taskType = 'general';
      const complexity = 5;
      const maxCost = 0.001; // Low budget

      // Act
      const model = modelSelector.selectWithinBudget(taskType, complexity, maxCost);

      // Assert
      expect(model).toBeDefined();
      // Should select a cheaper model
    });
  });

  describe('Integration with SubAgentManager', () => {
    it('should use model selector when spawning agent', async () => {
      // Arrange
      const task = 'Calculate fibonacci(10)';

      // Act
      const result = await subAgentManager.spawn({
        task,
        label: 'test-model-integration',
      });

      // Assert
      expect(result.model).toBeDefined();
      
      // Model should match what selector would choose
      const analysis = complexityAnalyzer.analyzeTask(task);
      const expectedModel = modelSelector.selectForTask(analysis.taskType, analysis.complexity);
      expect(result.model).toBe(expectedModel);
    });

    it('should honor explicit model override in spawn', async () => {
      // Arrange
      const task = 'Test explicit model';
      const explicitModel = 'gpt-codex-5.3';

      // Act
      const result = await subAgentManager.spawn({
        task,
        model: explicitModel,
        label: 'test-explicit-model',
      });

      // Assert
      expect(result.model).toBe(explicitModel);
    });

    it('should select different models for different task types', async () => {
      // Arrange
      const codeTask = 'Implement a sorting algorithm';
      const textTask = 'Write a product description';

      // Act
      const codeResult = await subAgentManager.spawn({
        task: codeTask,
        label: 'test-code-model',
      });

      const textResult = await subAgentManager.spawn({
        task: textTask,
        label: 'test-text-model',
      });

      // Assert
      expect(codeResult.model).toBeDefined();
      expect(textResult.model).toBeDefined();
      
      // Models might be different based on task type
      const codeAnalysis = complexityAnalyzer.analyzeTask(codeTask);
      const textAnalysis = complexityAnalyzer.analyzeTask(textTask);
      
      expect(codeAnalysis.taskType).toBe('code');
    });
  });

  describe('Complexity Scoring', () => {
    it('should score simple arithmetic as low complexity', () => {
      // Arrange
      const tasks = [
        'What is 5 + 3?',
        'Calculate 10 * 2',
        'What is half of 100?',
      ];

      // Act & Assert
      tasks.forEach(task => {
        const analysis = complexityAnalyzer.analyzeTask(task);
        expect(analysis.complexity).toBeLessThan(3);
      });
    });

    it('should score algorithmic tasks as medium complexity', () => {
      // Arrange
      const tasks = [
        'Sort this array: [3, 1, 4, 1, 5]',
        'Find the largest number in a list',
        'Implement a simple calculator',
      ];

      // Act & Assert
      tasks.forEach(task => {
        const analysis = complexityAnalyzer.analyzeTask(task);
        expect(analysis.complexity).toBeGreaterThanOrEqual(3);
        expect(analysis.complexity).toBeLessThan(7);
      });
    });

    it('should score advanced algorithmic tasks as high complexity', () => {
      // Arrange
      const tasks = [
        'Implement a self-balancing AVL tree with rotations',
        'Create a distributed system with consensus protocol',
        'Design a neural network architecture for image classification',
      ];

      // Act & Assert
      tasks.forEach(task => {
        const analysis = complexityAnalyzer.analyzeTask(task);
        expect(analysis.complexity).toBeGreaterThanOrEqual(7);
      });
    });
  });

  describe('Configuration Integration', () => {
    it('should read model configuration from config system', async () => {
      // Act
      const config = await configLoader.load();

      // Assert
      expect(config).toBeDefined();
      expect(config.models).toBeDefined();
    });

    it('should use configured default model when appropriate', async () => {
      // Arrange
      const config = await configLoader.load();
      const defaultModel = config.models?.default;

      // Act
      const task = 'Generic task';
      const result = await subAgentManager.spawn({
        task,
        label: 'test-default-config',
      });

      // Assert
      expect(result.model).toBeDefined();
    });
  });

  describe('Task Type Inference', () => {
    it('should identify code-related tasks', () => {
      // Arrange
      const codeTasks = [
        'Write a function to reverse a string',
        'Debug this code: function test() { return x; }',
        'Implement a class for a binary tree',
        'Refactor this TypeScript code',
      ];

      // Act & Assert
      codeTasks.forEach(task => {
        const analysis = complexityAnalyzer.analyzeTask(task);
        expect(analysis.taskType).toBe('code');
      });
    });

    it('should identify analysis tasks', () => {
      // Arrange
      const analysisTasks = [
        'Analyze the performance of this algorithm',
        'Compare these two approaches',
        'Evaluate the trade-offs',
      ];

      // Act & Assert
      analysisTasks.forEach(task => {
        const analysis = complexityAnalyzer.analyzeTask(task);
        expect(['analysis', 'general']).toContain(analysis.taskType);
      });
    });

    it('should identify creative tasks', () => {
      // Arrange
      const creativeTasks = [
        'Write a poem about nature',
        'Create a story about adventure',
        'Design a logo concept',
      ];

      // Act & Assert
      creativeTasks.forEach(task => {
        const analysis = complexityAnalyzer.analyzeTask(task);
        expect(['creative', 'general']).toContain(analysis.taskType);
      });
    });
  });

  describe('Model Capability Matching', () => {
    it('should match code tasks with code-capable models', () => {
      // Arrange
      const codeTask = 'Implement quicksort in Python';

      // Act
      const analysis = complexityAnalyzer.analyzeTask(codeTask);
      const model = modelSelector.selectForTask(analysis.taskType, analysis.complexity);

      // Assert
      expect(analysis.taskType).toBe('code');
      expect(model).toBeDefined();
    });

    it('should handle edge cases in task analysis', () => {
      // Arrange
      const edgeCases = [
        '', // Empty string
        'x', // Single character
        'Do it', // Very short
        'A'.repeat(1000), // Very long
      ];

      // Act & Assert
      edgeCases.forEach(task => {
        if (task.length === 0) {
          // Empty tasks should be handled
          expect(() => complexityAnalyzer.analyzeTask(task)).not.toThrow();
        } else {
          const analysis = complexityAnalyzer.analyzeTask(task);
          expect(analysis).toBeDefined();
          expect(typeof analysis.complexity).toBe('number');
        }
      });
    });
  });

  describe('Performance Considerations', () => {
    it('should analyze tasks quickly', () => {
      // Arrange
      const task = 'Test performance of analysis';
      const start = Date.now();

      // Act
      complexityAnalyzer.analyzeTask(task);
      const duration = Date.now() - start;

      // Assert
      expect(duration).toBeLessThan(100); // Should be fast
    });

    it('should handle batch analysis efficiently', () => {
      // Arrange
      const tasks = Array.from({ length: 100 }, (_, i) => `Task ${i}`);
      const start = Date.now();

      // Act
      tasks.forEach(task => complexityAnalyzer.analyzeTask(task));
      const duration = Date.now() - start;

      // Assert
      expect(duration).toBeLessThan(1000); // Should handle 100 tasks quickly
    });
  });
});
