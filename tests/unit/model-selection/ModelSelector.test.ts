/**
 * Unit tests for ModelSelector
 */

import { ModelSelector } from '../../../src/agent/model-selection/ModelSelector.js';
import { TaskType } from '../../../src/agent/model-selection/types.js';
import { ConfigLoader } from '../../../src/core/config/ConfigLoader.js';
import { IPlatformPaths } from '../../../src/core/interfaces/IPlatformPaths.js';
import { Result } from '../../../src/core/types/Result.js';
import { AppConfig } from '../../../src/core/config/AppConfig.js';

// Mock ConfigLoader
jest.mock('../../../src/core/config/ConfigLoader.js');

describe('ModelSelector', () => {
  let mockConfigLoader: jest.Mocked<ConfigLoader>;
  let modelSelector: ModelSelector;
  let mockPlatformPaths: IPlatformPaths;

  beforeEach(() => {
    // Create mock platform paths
    mockPlatformPaths = {
      getConfigDir: jest.fn().mockReturnValue('/mock/config'),
      getDataDir: jest.fn().mockReturnValue('/mock/data'),
      getWorkspaceDir: jest.fn().mockReturnValue('/mock/workspace'),
      getSkillsDir: jest.fn().mockReturnValue('/mock/skills'),
      getTempDir: jest.fn().mockReturnValue('/mock/temp'),
      getLogsDir: jest.fn().mockReturnValue('/mock/logs'),
      getTracesDir: jest.fn().mockReturnValue('/mock/traces'),
      getSessionsDir: () => '/mock/sessions',
      ensureDirectories: jest.fn().mockResolvedValue(undefined),
    };

    // Create mock config loader
    mockConfigLoader = new ConfigLoader(mockPlatformPaths) as jest.Mocked<ConfigLoader>;
    
    modelSelector = new ModelSelector(mockConfigLoader);
  });

  describe('initialization', () => {
    it('should initialize with default config when no config file exists', async () => {
      // Mock successful load with minimal config (no modelSelection)
      const mockConfig: AppConfig = {
        logging: { level: 'info' },
        agent: { model: { defaultModel: 'gpt-5', temperature: 0.7, maxTokens: 4096, availableModels: [] } },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
      };

      mockConfigLoader.load.mockResolvedValue(Result.ok(mockConfig));

      await modelSelector.initialize();

      expect(modelSelector.getDefaultModel()).toBe('gpt-5');
      expect(modelSelector.isEnabled()).toBe(true);
    });

    it('should load custom modelSelection config when present', async () => {
      // Mock config with custom modelSelection
      const mockConfig: any = {
        logging: { level: 'info' },
        agent: {
          model: { defaultModel: 'gpt-5', temperature: 0.7, maxTokens: 4096, availableModels: [] },
          modelSelection: {
            enabled: true,
            defaultModel: 'custom-model',
            taskMappings: {
              coding: ['custom-codex'],
            },
            complexityMultipliers: {
              simple: 0.5,
              medium: 1.0,
              complex: 1.5,
            },
          },
        },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
      };

      mockConfigLoader.load.mockResolvedValue(Result.ok(mockConfig));

      await modelSelector.initialize();

      expect(modelSelector.getDefaultModel()).toBe('custom-model');
      expect(modelSelector.getTaskModels(TaskType.CODING)).toContain('custom-codex');
    });

    it('should use defaults when config load fails', async () => {
      // Mock failed config load
      mockConfigLoader.load.mockResolvedValue(Result.fail(new Error('Config load failed') as any));

      await modelSelector.initialize();

      expect(modelSelector.getDefaultModel()).toBe('gpt-5');
      expect(modelSelector.isEnabled()).toBe(true);
    });
  });

  describe('selectForTask', () => {
    beforeEach(async () => {
      // Initialize with default config
      const mockConfig: AppConfig = {
        logging: { level: 'info' },
        agent: { model: { defaultModel: 'gpt-5', temperature: 0.7, maxTokens: 4096, availableModels: [] } },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
      };

      mockConfigLoader.load.mockResolvedValue(Result.ok(mockConfig));
      await modelSelector.initialize();
    });

    it('should select appropriate model for coding tasks', () => {
      const model = modelSelector.selectForTask(TaskType.CODING);
      expect(model).toBe('gpt-codex-5.3');
    });

    it('should select appropriate model for research tasks', () => {
      const model = modelSelector.selectForTask(TaskType.RESEARCH);
      expect(model).toBe('claude-sonnet-4.5');
    });

    it('should select appropriate model for data-processing tasks', () => {
      const model = modelSelector.selectForTask(TaskType.DATA_PROCESSING);
      expect(model).toBe('gpt-5');
    });

    it('should select appropriate model for general tasks', () => {
      const model = modelSelector.selectForTask(TaskType.GENERAL);
      expect(model).toBe('gpt-5');
    });

    it('should handle complexity level parameter', () => {
      const simpleModel = modelSelector.selectForTask(TaskType.CODING, 'simple');
      const complexModel = modelSelector.selectForTask(TaskType.CODING, 'complex');
      
      // For now, complexity doesn't change selection, but method should accept it
      expect(simpleModel).toBe('gpt-codex-5.3');
      expect(complexModel).toBe('gpt-codex-5.3');
    });

    it('should return default model when disabled', async () => {
      // Reinitialize with disabled config
      const mockConfig: any = {
        logging: { level: 'info' },
        agent: {
          model: { defaultModel: 'gpt-5', temperature: 0.7, maxTokens: 4096, availableModels: [] },
          modelSelection: {
            enabled: false,
            defaultModel: 'fallback-model',
          },
        },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
      };

      mockConfigLoader.load.mockResolvedValue(Result.ok(mockConfig));
      await modelSelector.initialize();

      const model = modelSelector.selectForTask(TaskType.CODING);
      expect(model).toBe('fallback-model');
    });
  });

  describe('selectBestAvailable', () => {
    beforeEach(async () => {
      // Initialize with default config
      const mockConfig: AppConfig = {
        logging: { level: 'info' },
        agent: { model: { defaultModel: 'gpt-5', temperature: 0.7, maxTokens: 4096, availableModels: [] } },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
      };

      mockConfigLoader.load.mockResolvedValue(Result.ok(mockConfig));
      await modelSelector.initialize();
    });

    it('should return first available model from preferred list', async () => {
      const model = await modelSelector.selectBestAvailable([
        'gpt-codex-5.3',
        'claude-sonnet-4.5',
        'gpt-5',
      ]);

      expect(model).toBe('gpt-codex-5.3');
    });

    it('should fallback to second choice when first is unavailable', async () => {
      const model = await modelSelector.selectBestAvailable([
        'unknown-model-1',
        'claude-sonnet-4.5',
        'gpt-5',
      ]);

      expect(model).toBe('claude-sonnet-4.5');
    });

    it('should use ultimate fallback when all preferred models unavailable', async () => {
      const model = await modelSelector.selectBestAvailable([
        'unknown-model-1',
        'unknown-model-2',
        'unknown-model-3',
      ]);

      expect(model).toBe('gpt-4.1'); // Ultimate fallback
    });

    it('should return ultimate fallback when preferred list is empty', async () => {
      const model = await modelSelector.selectBestAvailable([]);
      expect(model).toBe('gpt-4.1'); // Ultimate fallback
    });

    it('should handle null/undefined preferred list gracefully', async () => {
      const model1 = await modelSelector.selectBestAvailable(null as any);
      const model2 = await modelSelector.selectBestAvailable(undefined as any);
      
      expect(model1).toBe('gpt-4.1');
      expect(model2).toBe('gpt-4.1');
    });

    it('should work asynchronously for availability checks', async () => {
      const promise = modelSelector.selectBestAvailable([
        'gpt-5',
        'claude-sonnet-4.5',
      ]);

      // Should return a promise
      expect(promise).toBeInstanceOf(Promise);

      const model = await promise;
      expect(model).toBe('gpt-5');
    });

    it('should return default model when disabled', async () => {
      // Reinitialize with disabled config
      const mockConfig: any = {
        logging: { level: 'info' },
        agent: {
          model: { defaultModel: 'gpt-5', temperature: 0.7, maxTokens: 4096, availableModels: [] },
          modelSelection: {
            enabled: false,
            defaultModel: 'fallback-model',
          },
        },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
      };

      mockConfigLoader.load.mockResolvedValue(Result.ok(mockConfig));
      await modelSelector.initialize();

      const model = await modelSelector.selectBestAvailable(['gpt-codex-5.3', 'claude-sonnet-4.5']);
      expect(model).toBe('fallback-model');
    });

    it('should avoid infinite loops by having ultimate fallback', async () => {
      // Even with large list of unavailable models, should complete quickly
      const largeList = Array.from({ length: 100 }, (_, i) => `unavailable-model-${i}`);
      
      const startTime = Date.now();
      const model = await modelSelector.selectBestAvailable(largeList);
      const duration = Date.now() - startTime;

      expect(model).toBe('gpt-4.1');
      expect(duration).toBeLessThan(1000); // Should complete in under 1 second
    });
  });

  describe('getConfig', () => {
    it('should return readonly copy of config', async () => {
      const mockConfig: AppConfig = {
        logging: { level: 'info' },
        agent: { model: { defaultModel: 'gpt-5', temperature: 0.7, maxTokens: 4096, availableModels: [] } },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
      };

      mockConfigLoader.load.mockResolvedValue(Result.ok(mockConfig));
      await modelSelector.initialize();

      const config = modelSelector.getConfig();
      
      expect(config.enabled).toBe(true);
      expect(config.defaultModel).toBe('gpt-5');
      
      // Verify it's a copy (modifying returned config shouldn't affect internal state)
      (config as any).defaultModel = 'modified';
      expect(modelSelector.getDefaultModel()).toBe('gpt-5');
    });
  });

  describe('getTaskModels', () => {
    beforeEach(async () => {
      const mockConfig: AppConfig = {
        logging: { level: 'info' },
        agent: { model: { defaultModel: 'gpt-5', temperature: 0.7, maxTokens: 4096, availableModels: [] } },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
      };

      mockConfigLoader.load.mockResolvedValue(Result.ok(mockConfig));
      await modelSelector.initialize();
    });

    it('should return models for valid task type', () => {
      const models = modelSelector.getTaskModels(TaskType.CODING);
      expect(models).toEqual(['gpt-codex-5.3', 'gpt-5']);
    });

    it('should return empty array for undefined task type', () => {
      const models = modelSelector.getTaskModels('invalid' as TaskType);
      expect(models).toEqual([]);
    });
  });

  describe('selectWithinBudget', () => {
    beforeEach(async () => {
      const mockConfig: AppConfig = {
        logging: { level: 'info' },
        agent: { model: { defaultModel: 'gpt-5', temperature: 0.7, maxTokens: 4096, availableModels: [] } },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
      };

      mockConfigLoader.load.mockResolvedValue(Result.ok(mockConfig));
      await modelSelector.initialize();

      // Spy on console.info to verify logging
      jest.spyOn(console, 'info').mockImplementation();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should select affordable model within budget', async () => {
      // Budget allows gpt-4.1 (cost: 2) but not gpt-5 (cost: 5)
      const model = await modelSelector.selectWithinBudget(
        TaskType.DATA_PROCESSING,
        'medium',
        3
      );

      // DATA_PROCESSING prefers ['gpt-5', 'gpt-4.1']
      // gpt-5 costs 5 (over budget), gpt-4.1 costs 2 (within budget)
      expect(model).toBe('gpt-4.1');
    });

    it('should select premium model when budget allows', async () => {
      // High budget allows premium models
      const model = await modelSelector.selectWithinBudget(
        TaskType.CODING,
        'complex',
        5
      );

      // CODING prefers ['gpt-codex-5.3', 'gpt-5']
      // Both are within budget, should select first (gpt-codex-5.3)
      expect(model).toBe('gpt-codex-5.3');
      expect(console.info).toHaveBeenCalledWith(
        expect.stringContaining('Selected model within budget: gpt-codex-5.3')
      );
    });

    it('should fallback to standard selection when over budget', async () => {
      // Very low budget excludes all specialized models
      const model = await modelSelector.selectWithinBudget(
        TaskType.CODING,
        'simple',
        1
      );

      // CODING prefers ['gpt-codex-5.3' (cost: 4), 'gpt-5' (cost: 5)]
      // Both over budget, should fall back to selectForTask
      expect(model).toBe('gpt-codex-5.3'); // Falls back to first in list
      expect(console.info).toHaveBeenCalledWith(
        expect.stringContaining('No models within budget')
      );
    });

    it('should select budget model for low-cost requirement', async () => {
      const model = await modelSelector.selectWithinBudget(
        TaskType.DATA_PROCESSING,
        'simple',
        2
      );

      // Should select gpt-4.1 (cost: 2) instead of gpt-5 (cost: 5)
      expect(model).toBe('gpt-4.1');
    });

    it('should log cost decisions', async () => {
      await modelSelector.selectWithinBudget(
        TaskType.RESEARCH,
        'medium',
        5
      );

      expect(console.info).toHaveBeenCalledWith(
        expect.stringMatching(/Selected model within budget.*cost: \d+.*maxCost: 5/)
      );
    });

    it('should handle empty task mappings gracefully', async () => {
      // GENERAL has only one model ['gpt-5']
      const model = await modelSelector.selectWithinBudget(
        TaskType.GENERAL,
        'medium',
        10
      );

      expect(model).toBe('gpt-5');
    });
  });

  describe('getModelCost', () => {
    beforeEach(async () => {
      const mockConfig: AppConfig = {
        logging: { level: 'info' },
        agent: { model: { defaultModel: 'gpt-5', temperature: 0.7, maxTokens: 4096, availableModels: [] } },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
      };

      mockConfigLoader.load.mockResolvedValue(Result.ok(mockConfig));
      await modelSelector.initialize();
    });

    it('should return correct cost for known models', () => {
      expect(modelSelector.getModelCost('gpt-5')).toBe(5);
      expect(modelSelector.getModelCost('claude-sonnet-4.5')).toBe(5);
      expect(modelSelector.getModelCost('gpt-codex-5.3')).toBe(4);
      expect(modelSelector.getModelCost('gpt-4.1')).toBe(2);
      expect(modelSelector.getModelCost('gpt-3.5')).toBe(1);
    });

    it('should return default cost for unknown models', () => {
      expect(modelSelector.getModelCost('unknown-model')).toBe(3);
    });
  });
});
