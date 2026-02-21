/**
 * PluginOrchestrator Integration Tests
 * 
 * Tests the orchestrator's coordination of handlers and repository,
 * ensuring the full workflow operates correctly.
 */

import { PluginOrchestrator } from '../../../src/plugins/application/PluginOrchestrator.js';
import { LoadPluginHandler } from '../../../src/plugins/application/commands/LoadPluginHandler.js';
import { ListPluginsHandler } from '../../../src/plugins/application/queries/ListPluginsHandler.js';
import { IPluginRepository } from '../../../src/plugins/domain/repositories/IPluginRepository.js';
import { Plugin } from '../../../src/plugins/domain/entities/Plugin.js';
import { PluginId } from '../../../src/plugins/domain/value-objects/PluginId.js';
import { PluginManifest } from '../../../src/plugins/domain/entities/PluginManifest.js';
import { Result } from '../../../src/core/types/Result.js';
import { Option } from '../../../src/core/types/Option.js';
import {
  createMockLogger,
  createMockTracer,
  createMockEventBus,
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

  // Test helpers
  addMockPlugin(path: string, plugin: Plugin): void {
    this.pluginsByPath.set(path, plugin);
  }

  clear(): void {
    this.plugins.clear();
    this.pluginsByPath.clear();
  }
}

/**
 * Helper to create a test plugin
 */
function createTestPlugin(name: string, version = '1.0.0', path?: string): Plugin {
  const manifestData = {
    name,
    version,
    type: 'skill' as const,
    description: `Test plugin: ${name}`,
  };

  const manifestResult = PluginManifest.fromJSON(manifestData);
  const manifest = manifestResult.getValue();
  const id = PluginId.create(name);

  return Plugin.create(id, manifest, path || `/path/to/${name}`);
}

describe('PluginOrchestrator Integration Tests', () => {
  let orchestrator: PluginOrchestrator;
  let repository: InMemoryPluginRepository;
  let mockEventBus: ReturnType<typeof createMockEventBus>;
  let mockLogger: ReturnType<typeof createMockLogger>;
  let mockTracer: ReturnType<typeof createMockTracer>;

  beforeEach(() => {
    repository = new InMemoryPluginRepository();
    mockEventBus = createMockEventBus();
    mockLogger = createMockLogger();
    mockTracer = createMockTracer();

    const loadPluginHandler = new LoadPluginHandler(
      repository,
      mockEventBus,
      mockLogger,
      mockTracer
    );

    const listPluginsHandler = new ListPluginsHandler(
      repository,
      mockLogger,
      mockTracer
    );

    orchestrator = new PluginOrchestrator(
      loadPluginHandler,
      listPluginsHandler,
      repository
    );
  });

  afterEach(() => {
    repository.clear();
  });

  describe('loadPlugin', () => {
    it('should load a plugin successfully', async () => {
      const testPlugin = createTestPlugin('weather', '1.0.0', '/plugins/weather');
      repository.addMockPlugin('/plugins/weather', testPlugin);

      const result = await orchestrator.loadPlugin('/plugins/weather');

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().name).toBe('weather');
      expect(result.getValue().version).toBe('1.0.0');
    });

    it('should return error when plugin not found', async () => {
      const result = await orchestrator.loadPlugin('/nonexistent');

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('not found');
    });

    it('should publish event when plugin loaded', async () => {
      const testPlugin = createTestPlugin('email', '2.0.0', '/plugins/email');
      repository.addMockPlugin('/plugins/email', testPlugin);

      await orchestrator.loadPlugin('/plugins/email');

      expect(mockEventBus.publish).toHaveBeenCalledTimes(1);
      const event = (mockEventBus.publish as jest.Mock).mock.calls[0][0];
      expect(event.eventName).toBe('plugin.loaded');
      expect(event.payload.name).toBe('email');
    });
  });

  describe('listPlugins', () => {
    it('should return empty array when no plugins loaded', async () => {
      const result = await orchestrator.listPlugins();

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toEqual([]);
    });

    it('should return all loaded plugins', async () => {
      const plugin1 = createTestPlugin('weather', '1.0.0', '/plugins/weather');
      const plugin2 = createTestPlugin('email', '2.0.0', '/plugins/email');

      repository.addMockPlugin('/plugins/weather', plugin1);
      repository.addMockPlugin('/plugins/email', plugin2);

      await orchestrator.loadPlugin('/plugins/weather');
      await orchestrator.loadPlugin('/plugins/email');

      const result = await orchestrator.listPlugins();

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toHaveLength(2);
      
      const names = result.getValue().map(p => p.name);
      expect(names).toContain('weather');
      expect(names).toContain('email');
    });
  });

  describe('findPlugin', () => {
    it('should find a loaded plugin by ID', async () => {
      const testPlugin = createTestPlugin('calendar', '3.0.0', '/plugins/calendar');
      repository.addMockPlugin('/plugins/calendar', testPlugin);

      await orchestrator.loadPlugin('/plugins/calendar');

      const result = await orchestrator.findPlugin(testPlugin.id);

      expect(result.isSuccess()).toBe(true);
      
      const pluginOption = result.getValue();
      expect(pluginOption.isSome()).toBe(true);
      
      if (pluginOption.isSome()) {
        const plugin = pluginOption.unwrap();
        expect(plugin.name).toBe('calendar');
        expect(plugin.version).toBe('3.0.0');
      } else {
        fail('Plugin should be found');
      }
    });

    it('should find a loaded plugin by string name', async () => {
      const testPlugin = createTestPlugin('weather', '1.0.0', '/plugins/weather');
      repository.addMockPlugin('/plugins/weather', testPlugin);

      await orchestrator.loadPlugin('/plugins/weather');

      const result = await orchestrator.findPlugin('weather');

      expect(result.isSuccess()).toBe(true);
      
      const pluginOption = result.getValue();
      expect(pluginOption.isSome()).toBe(true);
    });

    it('should return none when plugin not found', async () => {
      const result = await orchestrator.findPlugin('nonexistent');

      expect(result.isSuccess()).toBe(true);
      
      const pluginOption = result.getValue();
      expect(pluginOption.isNone()).toBe(true);
    });
  });

  describe('Full Workflow', () => {
    it('should handle complete plugin lifecycle', async () => {
      // Setup test plugins
      const weather = createTestPlugin('weather', '1.0.0', '/plugins/weather');
      const email = createTestPlugin('email', '2.0.0', '/plugins/email');
      const calendar = createTestPlugin('calendar', '3.0.0', '/plugins/calendar');

      repository.addMockPlugin('/plugins/weather', weather);
      repository.addMockPlugin('/plugins/email', email);
      repository.addMockPlugin('/plugins/calendar', calendar);

      // Load plugins
      const loadResult1 = await orchestrator.loadPlugin('/plugins/weather');
      const loadResult2 = await orchestrator.loadPlugin('/plugins/email');
      const loadResult3 = await orchestrator.loadPlugin('/plugins/calendar');

      expect(loadResult1.isSuccess()).toBe(true);
      expect(loadResult2.isSuccess()).toBe(true);
      expect(loadResult3.isSuccess()).toBe(true);

      // List all plugins
      const listResult = await orchestrator.listPlugins();
      expect(listResult.isSuccess()).toBe(true);
      expect(listResult.getValue()).toHaveLength(3);

      // Find specific plugins
      const findResult1 = await orchestrator.findPlugin('weather');
      const findResult2 = await orchestrator.findPlugin(email.id);

      expect(findResult1.isSuccess()).toBe(true);
      expect(findResult1.getValue().isSome()).toBe(true);
      
      expect(findResult2.isSuccess()).toBe(true);
      expect(findResult2.getValue().isSome()).toBe(true);

      // Verify events published for all loads
      expect(mockEventBus.publish).toHaveBeenCalledTimes(3);
    });

    it('should handle mixed success and failure', async () => {
      const weather = createTestPlugin('weather', '1.0.0', '/plugins/weather');
      repository.addMockPlugin('/plugins/weather', weather);

      // Load existing plugin - success
      const result1 = await orchestrator.loadPlugin('/plugins/weather');
      expect(result1.isSuccess()).toBe(true);

      // Load non-existent plugin - failure
      const result2 = await orchestrator.loadPlugin('/plugins/nonexistent');
      expect(result2.isFailure()).toBe(true);

      // List should still return the one loaded plugin
      const listResult = await orchestrator.listPlugins();
      expect(listResult.isSuccess()).toBe(true);
      expect(listResult.getValue()).toHaveLength(1);
    });
  });

  describe('Orchestrator Delegation', () => {
    it('should delegate to LoadPluginHandler', async () => {
      const testPlugin = createTestPlugin('test', '1.0.0', '/test');
      repository.addMockPlugin('/test', testPlugin);

      const result = await orchestrator.loadPlugin('/test');

      expect(result.isSuccess()).toBe(true);
      expect(mockEventBus.publish).toHaveBeenCalled(); // Handler was executed
    });

    it('should delegate to ListPluginsHandler', async () => {
      const result = await orchestrator.listPlugins();

      expect(result.isSuccess()).toBe(true);
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'Listing all plugins'
      ); // Handler was executed
    });

    it('should delegate to repository for findPlugin', async () => {
      const testPlugin = createTestPlugin('test', '1.0.0', '/test');
      repository.addMockPlugin('/test', testPlugin);
      await orchestrator.loadPlugin('/test');

      const result = await orchestrator.findPlugin(testPlugin.id);

      expect(result.isSuccess()).toBe(true);
      // Repository method was called (verified by successful result)
    });
  });
});
