/**
 * PluginOrchestrator Discovery Unit Tests
 * 
 * Tests the new discoverAndLoadAll workflow with mocked dependencies.
 */

import { PluginOrchestrator } from '../../../../src/plugins/application/PluginOrchestrator.js';
import { LoadPluginHandler } from '../../../../src/plugins/application/commands/LoadPluginHandler.js';
import { ListPluginsHandler } from '../../../../src/plugins/application/queries/ListPluginsHandler.js';
import { IPluginRepository } from '../../../../src/plugins/domain/repositories/IPluginRepository.js';
import { IPluginDiscoveryService, DiscoveredPlugin } from '../../../../src/plugins/application/PluginDiscoveryService.js';
import { PluginManifestValidator } from '../../../../src/plugins/domain/PluginManifestSchema.js';
import { ISkillMdParser } from '../../../../src/plugins/application/SkillMdParser.js';
import { IPluginConflictDetector } from '../../../../src/plugins/application/PluginConflictDetector.js';
import { Plugin } from '../../../../src/plugins/domain/entities/Plugin.js';
import { Result } from '../../../../src/core/types/Result.js';
import { ValidationError } from '../../../../src/core/errors/ValidationError.js';
import { PluginError } from '../../../../src/core/errors/PluginError.js';
import {
  createMockLogger,
  createMockTracer,
  createMockEventBus,
} from '../../../helpers/mockDependencies.js';

// Mock dependencies
const createMockRepository = (): jest.Mocked<IPluginRepository> => ({
  loadByPath: jest.fn(),
  save: jest.fn().mockResolvedValue(Result.ok(undefined)),
  findById: jest.fn(),
  getAll: jest.fn(),
  discoverAll: jest.fn(),
});

const createMockDiscoveryService = (): jest.Mocked<IPluginDiscoveryService> => ({
  discover: jest.fn(),
  discoverFromConfig: jest.fn(),
});

const createMockConflictDetector = (): jest.Mocked<IPluginConflictDetector> => ({
  detectConflicts: jest.fn(),
});

const createMockSkillMdParser = (): jest.Mocked<ISkillMdParser> => ({
  parse: jest.fn().mockResolvedValue(
    Result.ok({
      rawContent: '',
      instructions: undefined,
      examples: undefined,
    })
  ),
});

describe('PluginOrchestrator - Discovery Integration', () => {
  let orchestrator: PluginOrchestrator;
  let mockRepository: jest.Mocked<IPluginRepository>;
  let mockDiscoveryService: jest.Mocked<IPluginDiscoveryService>;
  let mockManifestValidator: PluginManifestValidator;
  let mockSkillMdParser: jest.Mocked<ISkillMdParser>;
  let mockConflictDetector: jest.Mocked<IPluginConflictDetector>;
  let mockLogger: ReturnType<typeof createMockLogger>;
  let mockTracer: ReturnType<typeof createMockTracer>;
  let mockEventBus: ReturnType<typeof createMockEventBus>;
  let mockLoadHandler: LoadPluginHandler;
  let mockListHandler: ListPluginsHandler;

  beforeEach(() => {
    mockRepository = createMockRepository();
    mockDiscoveryService = createMockDiscoveryService();
    mockLogger = createMockLogger();
    mockTracer = createMockTracer();
    mockManifestValidator = new PluginManifestValidator(mockLogger, mockTracer);
    mockSkillMdParser = createMockSkillMdParser();
    mockConflictDetector = createMockConflictDetector();
    mockEventBus = createMockEventBus();

    // Create handlers
    mockLoadHandler = new LoadPluginHandler(
      mockRepository,
      mockEventBus,
      mockLogger,
      mockTracer
    );
    mockListHandler = new ListPluginsHandler(
      mockRepository,
      mockLogger,
      mockTracer
    );

    const trustedRoots = ['/path', '/valid', '/invalid', '/plugin', '/plugin1', '/plugin2'];

    orchestrator = new PluginOrchestrator(
      mockLoadHandler,
      mockListHandler,
      mockRepository,
      mockDiscoveryService,
      mockManifestValidator,
      mockSkillMdParser,
      mockConflictDetector,
      mockLogger,
      mockTracer,
      mockEventBus,
      undefined,
      undefined,
      undefined,
      trustedRoots
    );
  });

  describe('discoverAndLoadAll', () => {
    it('should discover and load all valid plugins', async () => {
      // Mock discovery service to return 2 plugins
      const discovered: DiscoveredPlugin[] = [
        { path: '/path/plugin1', manifestPath: '/path/plugin1/skill.json' },
        { path: '/path/plugin2', manifestPath: '/path/plugin2/skill.json' },
      ];
      mockDiscoveryService.discoverFromConfig.mockResolvedValue(Result.ok(discovered));

      // Mock file system to return valid manifests
      const fs = require('fs/promises');
      jest.spyOn(fs, 'readFile')
        .mockResolvedValueOnce('{"name":"plugin1","version":"1.0.0","type":"skill"}')
        .mockResolvedValueOnce('{"name":"plugin2","version":"1.0.0","type":"skill"}');

      // Mock conflict detector to return no conflicts
      mockConflictDetector.detectConflicts.mockResolvedValue(Result.ok([]));

      const result = await orchestrator.discoverAndLoadAll();

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toHaveLength(2);
      expect(mockRepository.save).toHaveBeenCalledTimes(2);
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: 'plugins.discovered',
          payload: expect.objectContaining({ count: 2 }),
        })
      );
    });

    it('should handle partial failures gracefully', async () => {
      // One valid, one invalid plugin
      const discovered: DiscoveredPlugin[] = [
        { path: '/valid', manifestPath: '/valid/skill.json' },
        { path: '/invalid', manifestPath: '/invalid/skill.json' },
      ];
      mockDiscoveryService.discoverFromConfig.mockResolvedValue(Result.ok(discovered));

      const fs = require('fs/promises');
      jest.spyOn(fs, 'readFile')
        .mockResolvedValueOnce('{"name":"valid","version":"1.0.0","type":"skill"}')
        .mockRejectedValueOnce(new Error('File not found'));

      // Mock conflict detector to return no conflicts
      mockConflictDetector.detectConflicts.mockResolvedValue(Result.ok([]));

      const result = await orchestrator.discoverAndLoadAll();

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toHaveLength(1); // Only valid plugin loaded
      expect(mockLogger.warn).toHaveBeenCalled(); // Warning logged for invalid
    });

    it('should fail when conflicts are detected', async () => {
      const discovered: DiscoveredPlugin[] = [
        { path: '/path/plugin1', manifestPath: '/path/plugin1/skill.json' },
      ];
      mockDiscoveryService.discoverFromConfig.mockResolvedValue(Result.ok(discovered));

      const fs = require('fs/promises');
      jest.spyOn(fs, 'readFile').mockResolvedValue('{"name":"plugin1","version":"1.0.0","type":"skill"}');

      // Mock conflicts detected
      mockConflictDetector.detectConflicts.mockResolvedValue(
        Result.ok([
          {
            type: 'duplicate_name',
            plugins: ['p1', 'p2'],
            conflictingValue: 'test',
          },
        ])
      );

      const result = await orchestrator.discoverAndLoadAll();

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('conflicts detected');
    });

    it('should trace the entire workflow', async () => {
      const discovered: DiscoveredPlugin[] = [
        { path: '/plugin', manifestPath: '/plugin/skill.json' },
      ];
      mockDiscoveryService.discoverFromConfig.mockResolvedValue(Result.ok(discovered));

      const fs = require('fs/promises');
      jest.spyOn(fs, 'readFile').mockResolvedValue('{"name":"plugin","version":"1.0.0","type":"skill"}');

      mockConflictDetector.detectConflicts.mockResolvedValue(Result.ok([]));

      await orchestrator.discoverAndLoadAll();

      expect(mockTracer.span).toHaveBeenCalledWith('PluginOrchestrator.discoverAndLoadAll', expect.any(Function));
      expect(mockTracer.span).toHaveBeenCalledWith(
        'PluginOrchestrator.loadAndValidatePlugin',
        expect.any(Function)
      );
    });

    it('should fail when discovery service fails', async () => {
      mockDiscoveryService.discoverFromConfig.mockResolvedValue(
        Result.fail(new PluginError('DISCOVERY_FAILED', 'Discovery failed'))
      );

      const result = await orchestrator.discoverAndLoadAll();

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Discovery failed');
    });

    it('should reject plugins outside trusted directories', async () => {
      const discovered: DiscoveredPlugin[] = [
        { path: '/untrusted/plugin', manifestPath: '/untrusted/plugin/skill.json' },
      ];
      mockDiscoveryService.discoverFromConfig.mockResolvedValue(Result.ok(discovered));

      const fs = require('fs/promises');
      jest.spyOn(fs, 'readFile').mockResolvedValue('{"name":"plugin","version":"1.0.0","type":"skill"}');

      mockConflictDetector.detectConflicts.mockResolvedValue(Result.ok([]));

      const result = await orchestrator.discoverAndLoadAll();

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toHaveLength(0);
      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Failed to load plugin'),
        expect.objectContaining({
          error: expect.stringContaining('trusted plugin directories'),
        })
      );
    });

    it('should fail when discovery services are not configured', async () => {
      // Create orchestrator without discovery services
      const bareOrchestrator = new PluginOrchestrator(
        mockLoadHandler,
        mockListHandler,
        mockRepository
      );

      const result = await bareOrchestrator.discoverAndLoadAll();

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('not configured');
    });

    it('should log discovery progress', async () => {
      const discovered: DiscoveredPlugin[] = [
        { path: '/plugin1', manifestPath: '/plugin1/skill.json' },
        { path: '/plugin2', manifestPath: '/plugin2/skill.json' },
      ];
      mockDiscoveryService.discoverFromConfig.mockResolvedValue(Result.ok(discovered));

      const fs = require('fs/promises');
      jest.spyOn(fs, 'readFile')
        .mockResolvedValueOnce('{"name":"plugin1","version":"1.0.0","type":"skill"}')
        .mockResolvedValueOnce('{"name":"plugin2","version":"1.0.0","type":"skill"}');

      mockConflictDetector.detectConflicts.mockResolvedValue(Result.ok([]));

      await orchestrator.discoverAndLoadAll();

      expect(mockLogger.info).toHaveBeenCalledWith('Starting plugin discovery...');
      expect(mockLogger.info).toHaveBeenCalledWith('Discovered 2 potential plugins');
      expect(mockLogger.info).toHaveBeenCalledWith('Successfully loaded 2/2 plugins');
      expect(mockLogger.info).toHaveBeenCalledWith('Plugin discovery and loading complete');
    });

    it('should publish event with correct plugin IDs', async () => {
      const discovered: DiscoveredPlugin[] = [
        { path: '/plugin1', manifestPath: '/plugin1/skill.json' },
      ];
      mockDiscoveryService.discoverFromConfig.mockResolvedValue(Result.ok(discovered));

      const fs = require('fs/promises');
      jest.spyOn(fs, 'readFile').mockResolvedValue('{"name":"my-plugin","version":"1.0.0","type":"skill"}');

      mockConflictDetector.detectConflicts.mockResolvedValue(Result.ok([]));

      await orchestrator.discoverAndLoadAll();

      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: 'plugins.discovered',
          payload: expect.objectContaining({
            count: 1,
            plugins: ['my-plugin'],
          }),
        })
      );
    });

    it('should validate manifests using PluginManifestValidator', async () => {
      const discovered: DiscoveredPlugin[] = [
        { path: '/plugin', manifestPath: '/plugin/skill.json' },
      ];
      mockDiscoveryService.discoverFromConfig.mockResolvedValue(Result.ok(discovered));

      const fs = require('fs/promises');
      // Invalid manifest: missing name
      jest.spyOn(fs, 'readFile').mockResolvedValue('{"version":"1.0.0","type":"skill"}');

      mockConflictDetector.detectConflicts.mockResolvedValue(Result.ok([]));

      const result = await orchestrator.discoverAndLoadAll();

      // Should handle validation failure gracefully
      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toHaveLength(0); // No plugins loaded
      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Failed to load plugin'),
        expect.objectContaining({
          error: expect.any(String),
        })
      );
    });
  });

  describe('loadAndValidatePlugin (private method via discoverAndLoadAll)', () => {
    it('should parse SKILL.md when available', async () => {
      const discovered: DiscoveredPlugin[] = [
        { path: '/plugin', manifestPath: '/plugin/skill.json' },
      ];
      mockDiscoveryService.discoverFromConfig.mockResolvedValue(Result.ok(discovered));

      const fs = require('fs/promises');
      jest.spyOn(fs, 'readFile').mockResolvedValue('{"name":"plugin","version":"1.0.0","type":"skill"}');

      mockSkillMdParser.parse.mockResolvedValue(
        Result.ok({
          rawContent: '# My Plugin',
          instructions: 'Use this plugin for...',
          examples: ['Example 1'],
        })
      );

      mockConflictDetector.detectConflicts.mockResolvedValue(Result.ok([]));

      await orchestrator.discoverAndLoadAll();

      expect(mockSkillMdParser.parse).toHaveBeenCalledWith('/plugin');
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'SKILL.md parsed',
        expect.objectContaining({
          path: '/plugin',
          hasInstructions: true,
        })
      );
    });
  });
});
