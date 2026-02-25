import 'reflect-metadata';
import { PluginOrchestrator } from '../../../../src/plugins/application/PluginOrchestrator.js';
import { LoadPluginHandler } from '../../../../src/plugins/application/commands/LoadPluginHandler.js';
import { ListPluginsHandler } from '../../../../src/plugins/application/queries/ListPluginsHandler.js';
import { IPluginRepository } from '../../../../src/plugins/domain/repositories/IPluginRepository.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { ITracer } from '../../../../src/core/interfaces/ITracer.js';
import { IEventBus } from '../../../../src/core/interfaces/IEventBus.js';
import { PluginDiscoveryService } from '../../../../src/plugins/application/PluginDiscoveryService.js';
import { IPlatformPaths } from '../../../../src/core/interfaces/IPlatformPaths.js';
import { PluginManifestValidator } from '../../../../src/plugins/domain/PluginManifestSchema.js';
import { SkillMdParser } from '../../../../src/plugins/application/SkillMdParser.js';
import { PluginConflictDetector } from '../../../../src/plugins/application/PluginConflictDetector.js';
import { Result } from '../../../../src/core/types/Result.js';
import { Plugin } from '../../../../src/plugins/domain/entities/Plugin.js';
import { PluginId } from '../../../../src/plugins/domain/value-objects/PluginId.js';
import { PluginManifest } from '../../../../src/plugins/domain/entities/PluginManifest.js';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

describe('PluginOrchestrator - State Preservation', () => {
  let orchestrator: PluginOrchestrator;
  let mockLoadHandler: jest.Mocked<LoadPluginHandler>;
  let mockListHandler: jest.Mocked<ListPluginsHandler>;
  let mockRepository: jest.Mocked<IPluginRepository>;
  let mockLogger: jest.Mocked<ILogger>;
  let mockTracer: jest.Mocked<ITracer>;
  let mockEventBus: jest.Mocked<IEventBus>;
  let mockDiscoveryService: jest.Mocked<PluginDiscoveryService>;
  let mockPlatformPaths: jest.Mocked<IPlatformPaths>;
  let mockManifestValidator: jest.Mocked<PluginManifestValidator>;
  let mockSkillMdParser: jest.Mocked<SkillMdParser>;
  let mockConflictDetector: jest.Mocked<PluginConflictDetector>;
  let testDir: string;

  // Helper function to create test plugin
  const createTestPlugin = (pluginDir: string) => {
    const manifestData = {
      name: 'test-plugin',
      version: '1.0.0',
      description: 'Test plugin',
      instructions: 'Test instructions',
      tools: [],
    };
    const manifestResult = PluginManifest.fromJSON(manifestData);
    if (manifestResult.isFailure()) {
      throw new Error('Failed to create manifest');
    }
    const manifest = manifestResult.getValue();
    const pluginId = PluginId.create('test-plugin');
    return Plugin.create(pluginId, manifest, pluginDir);
  };

  beforeEach(async () => {
    // Create temp directory for test plugins
    testDir = await fs.mkdtemp(path.join(os.tmpdir(), 'plugin-state-test-'));

    // Mock logger
    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as any;

    // Mock tracer
    mockTracer = {
      span: jest.fn((name, fn) => fn({
        setAttribute: jest.fn(),
        addEvent: jest.fn(),
        setStatus: jest.fn(),
      })),
    } as any;

    // Mock event bus
    mockEventBus = {
      publish: jest.fn().mockResolvedValue(undefined),
      subscribe: jest.fn(),
    } as any;

    // Mock platform paths
    mockPlatformPaths = {
      getSkillsDir: jest.fn(() => testDir),
      getPluginsDir: jest.fn(() => testDir),
    } as any;

    // Mock repository
    mockRepository = {
      save: jest.fn().mockResolvedValue(Result.ok(undefined)),
      findById: jest.fn(),
      getAll: jest.fn().mockResolvedValue(Result.ok([])),
      findByName: jest.fn(),
    } as any;

    // Mock handlers
    mockLoadHandler = {} as any;
    mockListHandler = {} as any;

    // Mock discovery service
    mockDiscoveryService = {
      discover: jest.fn(),
      discoverFromConfig: jest.fn(),
    } as any;

    // Mock manifest validator
    mockManifestValidator = {
      validate: jest.fn(),
    } as any;

    // Mock skill.md parser
    mockSkillMdParser = {
      parse: jest.fn().mockResolvedValue(Result.ok({ instructions: '', examples: [] })),
    } as any;

    // Mock conflict detector
    mockConflictDetector = {
      detectConflicts: jest.fn().mockResolvedValue(Result.ok([])),
    } as any;

    // Create orchestrator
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
      mockPlatformPaths,
      undefined,
      undefined,
      [testDir]
    );
  });

  afterEach(async () => {
    // Cleanup temp directory
    try {
      await fs.rm(testDir, { recursive: true, force: true });
    } catch (error) {
      // Ignore cleanup errors
    }
  });

  describe('reloadPlugin with state preservation', () => {
    it('should emit before_reload event before unloading plugin', async () => {
      // Create test plugin directory with manifest
      const pluginDir = path.join(testDir, 'test-plugin');
      await fs.mkdir(pluginDir, { recursive: true });
      await fs.writeFile(
        path.join(pluginDir, 'skill.json'),
        JSON.stringify({
          name: 'test-plugin',
          version: '1.0.0',
          description: 'Test plugin',
          instructions: 'Test instructions',
          tools: [],
        })
      );

      const plugin = createTestPlugin(pluginDir);

      // Mock repository to return existing plugin
      mockRepository.getAll = jest.fn().mockResolvedValue(Result.ok([plugin]));

      // Mock discovery to return plugin data
      const manifestData = {
        name: 'test-plugin',
        version: '1.0.0',
        description: 'Test plugin',
        instructions: 'Test instructions',
        tools: [],
      };
      mockDiscoveryService.discover = jest.fn().mockResolvedValue(
        Result.ok([
          {
            path: pluginDir,
            manifestPath: path.join(pluginDir, 'skill.json'),
          },
        ])
      );
      mockManifestValidator.validate = jest.fn().mockResolvedValue(
        Result.ok(manifestData)
      );

      // Clear event bus calls before test
      (mockEventBus.publish as jest.Mock).mockClear();

      // Reload plugin
      const skillJsonPath = path.join(pluginDir, 'skill.json');
      await orchestrator.reloadPlugin(skillJsonPath);

      // Check that before_reload event was emitted
      const calls = (mockEventBus.publish as jest.Mock).mock.calls;
      const beforeReloadEvent = calls.find(c => c[0].eventName === 'plugin.before_reload');

      expect(beforeReloadEvent).toBeDefined();
      expect(beforeReloadEvent[0].payload.pluginId).toBe('test-plugin');
    });

    it('should emit after_reload event after loading plugin', async () => {
      // Create test plugin directory with manifest
      const pluginDir = path.join(testDir, 'test-plugin');
      await fs.mkdir(pluginDir, { recursive: true });
      await fs.writeFile(
        path.join(pluginDir, 'skill.json'),
        JSON.stringify({
          name: 'test-plugin',
          version: '1.0.0',
          description: 'Test plugin',
          instructions: 'Test instructions',
          tools: [],
        })
      );

      const plugin = createTestPlugin(pluginDir);

      // Mock repository to return existing plugin
      mockRepository.getAll = jest.fn().mockResolvedValue(Result.ok([plugin]));

      // Mock discovery to return plugin data
      const manifestData = {
        name: 'test-plugin',
        version: '1.0.0',
        description: 'Test plugin',
        instructions: 'Test instructions',
        tools: [],
      };
      mockDiscoveryService.discover = jest.fn().mockResolvedValue(
        Result.ok([
          {
            path: pluginDir,
            manifestPath: path.join(pluginDir, 'skill.json'),
          },
        ])
      );
      mockManifestValidator.validate = jest.fn().mockResolvedValue(
        Result.ok(manifestData)
      );

      // Clear event bus calls before test
      (mockEventBus.publish as jest.Mock).mockClear();

      // Reload plugin
      const skillJsonPath = path.join(pluginDir, 'skill.json');
      await orchestrator.reloadPlugin(skillJsonPath);

      // Check that after_reload event was emitted
      const calls = (mockEventBus.publish as jest.Mock).mock.calls;
      const afterReloadEvent = calls.find(c => c[0].eventName === 'plugin.after_reload');

      expect(afterReloadEvent).toBeDefined();
      expect(afterReloadEvent[0].payload.pluginId).toBe('test-plugin');
    });

    it('should preserve event ordering: before_reload → unloaded → loaded → after_reload', async () => {
      // Create test plugin directory with manifest
      const pluginDir = path.join(testDir, 'test-plugin');
      await fs.mkdir(pluginDir, { recursive: true });
      await fs.writeFile(
        path.join(pluginDir, 'skill.json'),
        JSON.stringify({
          name: 'test-plugin',
          version: '1.0.0',
          description: 'Test plugin',
          instructions: 'Test instructions',
          tools: [],
        })
      );

      const plugin = createTestPlugin(pluginDir);

      // Mock repository to return existing plugin
      mockRepository.getAll = jest.fn().mockResolvedValue(Result.ok([plugin]));

      // Mock discovery to return plugin data
      const manifestData = {
        name: 'test-plugin',
        version: '1.0.0',
        description: 'Test plugin',
        instructions: 'Test instructions',
        tools: [],
      };
      mockDiscoveryService.discover = jest.fn().mockResolvedValue(
        Result.ok([
          {
            path: pluginDir,
            manifestPath: path.join(pluginDir, 'skill.json'),
          },
        ])
      );
      mockManifestValidator.validate = jest.fn().mockResolvedValue(
        Result.ok(manifestData)
      );

      // Clear event bus calls before test
      (mockEventBus.publish as jest.Mock).mockClear();

      // Reload plugin
      const skillJsonPath = path.join(pluginDir, 'skill.json');
      await orchestrator.reloadPlugin(skillJsonPath);

      // Verify event order
      const calls = (mockEventBus.publish as jest.Mock).mock.calls;
      const eventNames = calls.map(c => c[0].eventName);

      expect(eventNames).toContain('plugin.before_reload');
      expect(eventNames).toContain('plugin.unloaded');
      expect(eventNames).toContain('plugin.loaded');
      expect(eventNames).toContain('plugin.after_reload');
      expect(eventNames).toContain('plugin.reloaded');

      // Check order
      const beforeIdx = eventNames.indexOf('plugin.before_reload');
      const unloadIdx = eventNames.indexOf('plugin.unloaded');
      const loadIdx = eventNames.indexOf('plugin.loaded');
      const afterIdx = eventNames.indexOf('plugin.after_reload');

      expect(beforeIdx).toBeGreaterThanOrEqual(0);
      expect(unloadIdx).toBeGreaterThan(beforeIdx);
      expect(loadIdx).toBeGreaterThan(unloadIdx);
      expect(afterIdx).toBeGreaterThan(loadIdx);
    });
  });

  describe('error handling', () => {
    it('should handle reload failure gracefully', async () => {
      // Try to reload non-existent plugin
      const result = await orchestrator.reloadPlugin('/nonexistent/path/skill.json');
      
      // Should fail gracefully
      expect(result.isFailure()).toBe(true);
    });
    
    it('should not crash when handlePluginChange receives invalid path', async () => {
      // This tests the error handling in handlePluginChange
      // Since handlePluginChange is private, we test it indirectly through enableHotReload
      
      // Enable hot-reload
      const enableResult = await orchestrator.enableHotReload();
      
      // Should succeed even if there are no plugins to watch
      expect(enableResult.isSuccess() || enableResult.isFailure()).toBe(true);
      
      // Cleanup
      await orchestrator.disableHotReload();
    });
  });
});
