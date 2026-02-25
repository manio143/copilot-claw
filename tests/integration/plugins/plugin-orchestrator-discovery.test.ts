/**
 * PluginOrchestrator Discovery Integration Test
 * 
 * Tests the end-to-end discovery workflow with real plugin fixtures.
 */

import path from 'path';
import { PluginOrchestrator } from '../../../src/plugins/application/PluginOrchestrator.js';
import { LoadPluginHandler } from '../../../src/plugins/application/commands/LoadPluginHandler.js';
import { ListPluginsHandler } from '../../../src/plugins/application/queries/ListPluginsHandler.js';
import { PluginDiscoveryService } from '../../../src/plugins/application/PluginDiscoveryService.js';
import { PluginManifestValidator } from '../../../src/plugins/domain/PluginManifestSchema.js';
import { SkillMdParser } from '../../../src/plugins/application/SkillMdParser.js';
import { PluginConflictDetector } from '../../../src/plugins/application/PluginConflictDetector.js';
import { IPluginRepository } from '../../../src/plugins/domain/repositories/IPluginRepository.js';
import { Plugin } from '../../../src/plugins/domain/entities/Plugin.js';
import { PluginId } from '../../../src/plugins/domain/value-objects/PluginId.js';
import { Result } from '../../../src/core/types/Result.js';
import { Option } from '../../../src/core/types/Option.js';
import {
  createMockLogger,
  createMockTracer,
  createMockEventBus,
  createMockPlatformPaths,
} from '../../helpers/mockDependencies.js';

/**
 * In-memory plugin repository for testing
 */
class InMemoryPluginRepository implements IPluginRepository {
  private plugins = new Map<string, Plugin>();
  private pluginsByPath = new Map<string, Plugin>();

  async loadByPath(path: string): Promise<Result<Plugin, Error>> {
    const plugin = this.pluginsByPath.get(path);
    if (plugin) {
      return Result.ok(plugin);
    }
    return Result.fail(new Error(`Plugin not found at path: ${path}`));
  }

  async save(plugin: Plugin): Promise<Result<void, Error>> {
    this.plugins.set(plugin.id.value, plugin);
    this.pluginsByPath.set(plugin.path, plugin);
    return Result.ok(undefined);
  }

  async findById(id: PluginId): Promise<Result<Option<Plugin>, Error>> {
    const plugin = this.plugins.get(id.value);
    return Result.ok(plugin ? Option.some(plugin) : Option.none());
  }

  async getAll(): Promise<Result<Plugin[], Error>> {
    return Result.ok(Array.from(this.plugins.values()));
  }

  async discoverAll(_searchPaths: string[]): Promise<Result<Plugin[], Error>> {
    return Result.ok([]);
  }

  clear(): void {
    this.plugins.clear();
    this.pluginsByPath.clear();
  }
}

describe('PluginOrchestrator Discovery Integration', () => {
  let orchestrator: PluginOrchestrator;
  let repository: InMemoryPluginRepository;
  let mockLogger: ReturnType<typeof createMockLogger>;
  let mockTracer: ReturnType<typeof createMockTracer>;
  let mockEventBus: ReturnType<typeof createMockEventBus>;
  let mockPlatformPaths: ReturnType<typeof createMockPlatformPaths>;
  let fixturesDir: string;

  beforeEach(() => {
    repository = new InMemoryPluginRepository();
    mockLogger = createMockLogger();
    mockTracer = createMockTracer();
    mockEventBus = createMockEventBus();
    mockPlatformPaths = createMockPlatformPaths();

    // Point to test fixtures
    fixturesDir = path.join(__dirname, '../../fixtures/plugins-discovery');
    mockPlatformPaths.getSkillsDir.mockReturnValue(fixturesDir);
    mockPlatformPaths.getWorkspaceDir.mockReturnValue('/tmp/workspace');

    // Create real services
    const discoveryService = new PluginDiscoveryService(
      mockPlatformPaths,
      mockLogger,
      mockTracer
    );
    const manifestValidator = new PluginManifestValidator(mockLogger, mockTracer);
    const skillMdParser = new SkillMdParser(mockLogger, mockTracer);
    const conflictDetector = new PluginConflictDetector(mockLogger, mockTracer);

    // Create handlers
    const loadHandler = new LoadPluginHandler(
      repository,
      mockEventBus,
      mockLogger,
      mockTracer
    );
    const listHandler = new ListPluginsHandler(repository, mockLogger, mockTracer);

    // Create orchestrator with all services
    orchestrator = new PluginOrchestrator(
      loadHandler,
      listHandler,
      repository,
      discoveryService,
      manifestValidator,
      skillMdParser,
      conflictDetector,
      mockLogger,
      mockTracer,
      mockEventBus,
      mockPlatformPaths,
      undefined,
      undefined,
      [fixturesDir]
    );
  });

  afterEach(() => {
    repository.clear();
  });

  describe('discoverAndLoadAll with real fixtures', () => {
    it('should discover and load valid plugins from fixtures', async () => {
      const result = await orchestrator.discoverAndLoadAll();

      expect(result.isSuccess()).toBe(true);
      const plugins = result.getValue();

      // Should find valid plugins in fixtures directory
      expect(plugins.length).toBeGreaterThan(0);
      
      // All plugins should have manifests
      expect(plugins.every(p => p.manifest)).toBe(true);
      
      // All plugins should be saved to repository
      const allPluginsResult = await repository.getAll();
      expect(allPluginsResult.isSuccess()).toBe(true);
      expect(allPluginsResult.getValue().length).toBe(plugins.length);
    });

    it('should publish discovery event', async () => {
      await orchestrator.discoverAndLoadAll();

      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: 'plugins.discovered',
        })
      );
    });

    it('should trace discovery workflow', async () => {
      await orchestrator.discoverAndLoadAll();

      expect(mockTracer.span).toHaveBeenCalledWith('PluginOrchestrator.discoverAndLoadAll', expect.any(Function));
      expect(mockTracer.span).toHaveBeenCalledWith(
        'plugin.discovery.discoverFromConfig',
        expect.any(Function)
      );
    });

    it('should allow listing discovered plugins', async () => {
      const discoverResult = await orchestrator.discoverAndLoadAll();
      expect(discoverResult.isSuccess()).toBe(true);

      const listResult = await orchestrator.listPlugins();
      expect(listResult.isSuccess()).toBe(true);
      
      const plugins = listResult.getValue();
      expect(plugins.length).toBe(discoverResult.getValue().length);
    });

    it('should allow finding discovered plugins by ID', async () => {
      const discoverResult = await orchestrator.discoverAndLoadAll();
      expect(discoverResult.isSuccess()).toBe(true);

      const plugins = discoverResult.getValue();
      if (plugins.length > 0) {
        const firstPlugin = plugins[0];
        const findResult = await orchestrator.findPlugin(firstPlugin.id);

        expect(findResult.isSuccess()).toBe(true);
        const pluginOption = findResult.getValue();
        expect(pluginOption.isSome()).toBe(true);
        
        if (pluginOption.isSome()) {
          const foundPlugin = pluginOption.unwrap();
          expect(foundPlugin.id.value).toBe(firstPlugin.id.value);
        }
      }
    });
  });

  describe('Error handling', () => {
    it('should handle empty directories gracefully', async () => {
      // Point to non-existent directory
      mockPlatformPaths.getSkillsDir.mockReturnValue('/nonexistent/path');
      mockPlatformPaths.getWorkspaceDir.mockReturnValue('/tmp/workspace');

      // Recreate discovery service with new paths
      const discoveryService = new PluginDiscoveryService(
        mockPlatformPaths,
        mockLogger,
        mockTracer
      );
      const manifestValidator = new PluginManifestValidator(mockLogger, mockTracer);
      const skillMdParser = new SkillMdParser(mockLogger, mockTracer);
      const conflictDetector = new PluginConflictDetector(mockLogger, mockTracer);

      const loadHandler = new LoadPluginHandler(
        repository,
        mockEventBus,
        mockLogger,
        mockTracer
      );
      const listHandler = new ListPluginsHandler(repository, mockLogger, mockTracer);

      const testOrchestrator = new PluginOrchestrator(
        loadHandler,
        listHandler,
        repository,
        discoveryService,
        manifestValidator,
        skillMdParser,
        conflictDetector,
        mockLogger,
        mockTracer,
        mockEventBus,
        mockPlatformPaths,
        undefined,
        undefined,
        ['/nonexistent/path', '/tmp/workspace']
      );

      const result = await testOrchestrator.discoverAndLoadAll();

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toHaveLength(0); // No plugins found
    });
  });
});
