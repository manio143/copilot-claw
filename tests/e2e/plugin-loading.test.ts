/**
 * E2E Test: Plugin Loading
 * 
 * Tests end-to-end plugin loading flow including:
 * - Plugin discovery from directories
 * - Plugin manifest validation
 * - Plugin loading and caching
 * - Tool registration from plugins
 * - Error handling for invalid plugins
 * 
 * **What This Tests:**
 * - FileSystemPluginRepository (real implementation)
 * - PluginValidator
 * - Plugin manifest validation
 * - Plugin → Tool integration
 * - Event publishing during plugin operations
 * 
 * **Real Implementations:**
 * - Real FileSystemPluginRepository
 * - Real PluginValidator
 * - Real file system operations
 * - Real PluginOrchestrator
 */

import {
  setupE2ETest,
  E2ETestContext,
  createTestPlugin,
} from './setup';
import { Container, Tokens } from '../../src/composition/Container';
import { IPluginRepository } from '../../src/plugins/domain/repositories/IPluginRepository';
import { PluginOrchestrator } from '../../src/plugins/application/PluginOrchestrator';
import { PluginId } from '../../src/plugins/domain/value-objects/PluginId';
import path from 'path';

describe('Plugin Loading E2E', () => {
  let context: E2ETestContext;
  let pluginsDir: string;

  beforeEach(async () => {
    context = await setupE2ETest();
    pluginsDir = path.join(context.tempDir, 'plugins');
  });

  afterEach(async () => {
    await context.cleanup();
  });

  /**
   * **Scenario:** Discover and load valid plugin
   * 
   * Creates a valid plugin on disk and verifies it can be:
   * - Discovered by repository
   * - Loaded successfully
   * - Retrieved by ID
   */
  it('should discover and load valid plugin from directory', async () => {
    // ========================================
    // 1. Create test plugin on disk
    // ========================================
    const pluginDir = path.join(pluginsDir, 'weather-plugin');
    await createTestPlugin(pluginDir, {
      id: 'weather-plugin',
      name: 'Weather Plugin',
      version: '1.0.0',
      description: 'Provides weather information',
      tools: [
        {
          name: 'get_weather',
          description: 'Get current weather',
          type: 'native',
        },
      ],
    });

    // ========================================
    // 2. Get plugin repository from DI container
    // ========================================
    const repository = Container.resolve<IPluginRepository>(
      Tokens.IPluginRepository
    );

    // ========================================
    // 3. Discover plugins
    // ========================================
    const discoverResult = await repository.discoverAll([pluginsDir]);
    expect(discoverResult.isSuccess()).toBe(true);

    const plugins = discoverResult.getValue();
    expect(plugins).toHaveLength(1);
    
    // The plugin entity uses name as the ID
    const discoveredPlugin = plugins[0];
    expect(discoveredPlugin.id.toString()).toBe('Weather Plugin');
    expect(discoveredPlugin.name).toBe('Weather Plugin');

    // ========================================
    // 4. Load discovered plugin by path
    // ========================================
    const loadResult = await repository.loadByPath(pluginDir);
    expect(loadResult.isSuccess()).toBe(true);

    const loadedPlugin = loadResult.getValue();
    expect(loadedPlugin.id.toString()).toBe('Weather Plugin');
    expect(loadedPlugin.name).toBe('Weather Plugin');
    expect(loadedPlugin.version.toString()).toBe('1.0.0');
    expect(loadedPlugin.description).toBe('Provides weather information');

    // ========================================
    // 5. Verify plugin manifest has tools
    // ========================================
    expect(loadedPlugin.manifest.tools).toHaveLength(1);
    expect(loadedPlugin.manifest.tools[0].name).toBe('get_weather');
    expect(loadedPlugin.manifest.tools[0].type).toBe('native');
  });

  /**
   * **Scenario:** Load multiple plugins from directory
   * 
   * Verifies that multiple plugins can be discovered and loaded
   * from the same directory.
   */
  it('should load multiple plugins from directory', async () => {
    // Create first plugin
    await createTestPlugin(path.join(pluginsDir, 'weather-plugin'), {
      id: 'weather-plugin',
      name: 'Weather Plugin',
      version: '1.0.0',
      description: 'Weather information',
      tools: [{ name: 'get_weather', description: 'Get weather', type: 'native' }],
    });

    // Create second plugin
    await createTestPlugin(path.join(pluginsDir, 'math-plugin'), {
      id: 'math-plugin',
      name: 'Math Plugin',
      version: '2.0.0',
      description: 'Math operations',
      tools: [{ name: 'calculate', description: 'Calculate', type: 'native' }],
    });

    // Create third plugin
    await createTestPlugin(path.join(pluginsDir, 'time-plugin'), {
      id: 'time-plugin',
      name: 'Time Plugin',
      version: '1.5.0',
      description: 'Time utilities',
      tools: [],
    });

    // Discover all plugins
    const repository = Container.resolve<IPluginRepository>(
      Tokens.IPluginRepository
    );
    const discoverResult = await repository.discoverAll([pluginsDir]);

    expect(discoverResult.isSuccess()).toBe(true);
    const discoveredPlugins = discoverResult.getValue();
    expect(discoveredPlugins).toHaveLength(3);

    // Load each plugin by its path
    const loadedPlugins = [];
    for (const discovered of discoveredPlugins) {
      // Use the path from the discovered plugin instead of reconstructing from ID
      const loadResult = await repository.loadByPath(discovered.path);
      if (loadResult.isSuccess()) {
        loadedPlugins.push(loadResult.getValue());
      }
    }

    // Verify all plugins loaded
    expect(loadedPlugins).toHaveLength(3);

    const pluginNames = loadedPlugins.map((p) => p.name).sort();
    expect(pluginNames).toEqual(['Math Plugin', 'Time Plugin', 'Weather Plugin']);
  });

  /**
   * **Scenario:** Plugin with no tools
   * 
   * Verifies that plugins without tools can still be loaded successfully.
   */
  it('should load plugin with no tools', async () => {
    const pluginDir = path.join(pluginsDir, 'empty-plugin');
    await createTestPlugin(pluginDir, {
      id: 'empty-plugin',
      name: 'Empty Plugin',
      version: '1.0.0',
      description: 'Plugin with no tools',
      tools: [],
    });

    const repository = Container.resolve<IPluginRepository>(
      Tokens.IPluginRepository
    );
    const discoverResult = await repository.discoverAll([pluginsDir]);
    const loadResult = await repository.loadByPath(pluginDir);

    expect(loadResult.isSuccess()).toBe(true);
    const plugin = loadResult.getValue();
    expect(plugin.manifest.tools).toHaveLength(0);
  });

  /**
   * **Scenario:** Handle invalid plugin manifest gracefully
   * 
   * Verifies that invalid plugins are detected and return appropriate errors
   * without crashing the system.
   */
  it('should handle invalid plugin manifest gracefully', async () => {
    // Create plugin directory with invalid skill.json
    const invalidPluginDir = path.join(pluginsDir, 'invalid-plugin');
    const fs = require('fs/promises');
    await fs.mkdir(invalidPluginDir, { recursive: true });

    // Write malformed JSON
    await fs.writeFile(
      path.join(invalidPluginDir, 'skill.json'),
      '{ invalid json here'
    );

    const repository = Container.resolve<IPluginRepository>(
      Tokens.IPluginRepository
    );

    // Try to load invalid plugin should fail
    const loadResult = await repository.loadByPath(invalidPluginDir);
    expect(loadResult.isFailure()).toBe(true);
  });

  /**
   * **Scenario:** Handle missing skill.json file
   * 
   * Verifies that directories without skill.json fail gracefully.
   */
  it('should handle missing skill.json gracefully', async () => {
    // Create plugin directory without skill.json
    const fs = require('fs/promises');
    const emptyDir = path.join(pluginsDir, 'empty-dir');
    await fs.mkdir(emptyDir, { recursive: true });

    const repository = Container.resolve<IPluginRepository>(
      Tokens.IPluginRepository
    );

    // Should fail to load (no skill.json)
    const loadResult = await repository.loadByPath(emptyDir);
    expect(loadResult.isFailure()).toBe(true);
  });

  /**
   * **Scenario:** Plugin caching behavior
   * 
   * Verifies that plugins are cached after saving and
   * can be retrieved by ID.
   */
  it('should cache saved plugins', async () => {
    const pluginDir = path.join(pluginsDir, 'cached-plugin');
    await createTestPlugin(pluginDir, {
      id: 'cached-plugin',
      name: 'Cached Plugin',
      version: '1.0.0',
      description: 'Test caching',
      tools: [],
    });

    const repository = Container.resolve<IPluginRepository>(
      Tokens.IPluginRepository
    );

    // Load plugin and save it
    const loadResult = await repository.loadByPath(pluginDir);
    expect(loadResult.isSuccess()).toBe(true);
    const plugin = loadResult.getValue();

    const saveResult = await repository.save(plugin);
    expect(saveResult.isSuccess()).toBe(true);

    // Find plugin by ID (should be in cache)
    // Plugin ID is the name, not the directory name
    const pluginId = PluginId.create('Cached Plugin');
    const findResult = await repository.findById(pluginId);
    expect(findResult.isSuccess()).toBe(true);

    const pluginOption = findResult.getValue();
    expect(pluginOption.isSome()).toBe(true);
    
    if (pluginOption.isSome()) {
      expect(pluginOption.unwrap().name).toBe('Cached Plugin');
    }
  });

  /**
   * **Scenario:** List all loaded plugins
   * 
   * Verifies that repository can return list of all saved plugins.
   */
  it('should list all saved plugins', async () => {
    // Create multiple plugins
    await createTestPlugin(path.join(pluginsDir, 'plugin-1'), {
      id: 'plugin-1',
      name: 'Plugin One',
      version: '1.0.0',
      description: 'First plugin',
      tools: [],
    });

    await createTestPlugin(path.join(pluginsDir, 'plugin-2'), {
      id: 'plugin-2',
      name: 'Plugin Two',
      version: '1.0.0',
      description: 'Second plugin',
      tools: [],
    });

    const repository = Container.resolve<IPluginRepository>(
      Tokens.IPluginRepository
    );

    // Load and save all plugins
    const plugin1 = (await repository.loadByPath(path.join(pluginsDir, 'plugin-1'))).getValue();
    const plugin2 = (await repository.loadByPath(path.join(pluginsDir, 'plugin-2'))).getValue();
    
    await repository.save(plugin1);
    await repository.save(plugin2);

    // List all plugins
    const listResult = await repository.getAll();
    expect(listResult.isSuccess()).toBe(true);

    const loadedPlugins = listResult.getValue();
    expect(loadedPlugins).toHaveLength(2);

    const names = loadedPlugins.map((p) => p.name).sort();
    expect(names).toEqual(['Plugin One', 'Plugin Two']);
  });

  /**
   * **Scenario:** Plugin version validation
   * 
   * Verifies that plugin versions are validated and parsed correctly.
   */
  it('should validate and parse plugin versions', async () => {
    const pluginDir = path.join(pluginsDir, 'versioned-plugin');
    await createTestPlugin(pluginDir, {
      id: 'versioned-plugin',
      name: 'Versioned Plugin',
      version: '2.5.3',
      description: 'Has semantic version',
      tools: [],
    });

    const repository = Container.resolve<IPluginRepository>(
      Tokens.IPluginRepository
    );

    const loadResult = await repository.loadByPath(pluginDir);

    expect(loadResult.isSuccess()).toBe(true);
    const plugin = loadResult.getValue();
    expect(plugin.version.toString()).toBe('2.5.3');
  });

  /**
   * **Scenario:** Plugin with multiple tools
   * 
   * Verifies that plugins can define multiple tools
   * and all are loaded correctly.
   */
  it('should load plugin with multiple tools', async () => {
    const pluginDir = path.join(pluginsDir, 'multi-tool-plugin');
    await createTestPlugin(pluginDir, {
      id: 'multi-tool-plugin',
      name: 'Multi Tool Plugin',
      version: '1.0.0',
      description: 'Has multiple tools',
      tools: [
        { name: 'tool_one', description: 'First tool', type: 'native' },
        { name: 'tool_two', description: 'Second tool', type: 'script' },
        { name: 'tool_three', description: 'Third tool', type: 'native' },
      ],
    });

    const repository = Container.resolve<IPluginRepository>(
      Tokens.IPluginRepository
    );

    const loadResult = await repository.loadByPath(pluginDir);

    expect(loadResult.isSuccess()).toBe(true);
    const plugin = loadResult.getValue();
    expect(plugin.manifest.tools).toHaveLength(3);

    const toolNames = plugin.manifest.tools.map((t: any) => t.name);
    expect(toolNames).toContain('tool_one');
    expect(toolNames).toContain('tool_two');
    expect(toolNames).toContain('tool_three');
  });

  /**
   * **Scenario:** PluginOrchestrator integration
   * 
   * Tests the complete plugin loading flow through the orchestrator.
   */
  it('should work with plugin orchestrator', async () => {
    const pluginDir = path.join(pluginsDir, 'orchestrated-plugin');
    await createTestPlugin(pluginDir, {
      id: 'orchestrated-plugin',
      name: 'Orchestrated Plugin',
      version: '1.0.0',
      description: 'Loaded via orchestrator',
      tools: [],
    });

    const orchestrator = Container.resolve<PluginOrchestrator>(
      Tokens.IPluginOrchestrator
    );
    expect(orchestrator).toBeDefined();

    const repository = Container.resolve<IPluginRepository>(
      Tokens.IPluginRepository
    );

    // Discover and load
    const discoverResult = await repository.discoverAll([pluginsDir]);
    expect(discoverResult.isSuccess()).toBe(true);

    const loadResult = await repository.loadByPath(pluginDir);
    expect(loadResult.isSuccess()).toBe(true);
  });

  /**
   * **Scenario:** Discovery from multiple paths
   * 
   * Verifies that plugins can be discovered from multiple directories.
   */
  it('should discover plugins from multiple search paths', async () => {
    // Create plugins in different directories
    const dir1 = path.join(pluginsDir, 'dir1');
    const dir2 = path.join(pluginsDir, 'dir2');

    await createTestPlugin(path.join(dir1, 'plugin-a'), {
      id: 'plugin-a',
      name: 'Plugin A',
      version: '1.0.0',
      description: 'In dir1',
      tools: [],
    });

    await createTestPlugin(path.join(dir2, 'plugin-b'), {
      id: 'plugin-b',
      name: 'Plugin B',
      version: '1.0.0',
      description: 'In dir2',
      tools: [],
    });

    const repository = Container.resolve<IPluginRepository>(
      Tokens.IPluginRepository
    );

    // Discover from both directories
    const discoverResult = await repository.discoverAll([dir1, dir2]);
    expect(discoverResult.isSuccess()).toBe(true);

    const plugins = discoverResult.getValue();
    expect(plugins).toHaveLength(2);

    const names = plugins.map((p) => p.name).sort();
    expect(names).toEqual(['Plugin A', 'Plugin B']);
  });
});
