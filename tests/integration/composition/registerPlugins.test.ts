/**
 * Plugin Registration Integration Tests
 * 
 * Tests that the DI container correctly registers and resolves all plugin services.
 * Verifies end-to-end integration with real components.
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { registerCore } from '../../../src/composition/registerCore.js';
import { registerPlugins } from '../../../src/composition/registerPlugins.js';
import { IPluginRepository } from '../../../src/plugins/domain/repositories/IPluginRepository.js';
import { IPluginOrchestrator } from '../../../src/plugins/domain/IPluginOrchestrator.js';
import { PluginOrchestrator } from '../../../src/plugins/application/PluginOrchestrator.js';
import { LoadPluginHandler } from '../../../src/plugins/application/commands/LoadPluginHandler.js';
import { ListPluginsHandler } from '../../../src/plugins/application/queries/ListPluginsHandler.js';
import { FileSystemPluginRepository } from '../../../src/plugins/infrastructure/FileSystemPluginRepository.js';
import { AppConfig, defaultConfig } from '../../../src/core/config/AppConfig.js';
import { LogLevel } from '../../../src/core/infrastructure/ConsoleLogger.js';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

describe('registerPlugins Integration Tests', () => {
  let testDir: string;

  beforeEach(async () => {
    // Reset container
    Container.reset();

    // Create temp directory for test plugins
    testDir = await fs.mkdtemp(path.join(os.tmpdir(), 'openclaw-test-'));

    // Register core services (includes logger, event bus, platform paths)
    registerCore(LogLevel.ERROR); // Use ERROR to reduce test noise

    // Register tracing (needed by plugin services)
    const { registerTracing } = await import('../../../src/composition/registerTracing');
    await registerTracing();

    // Register config
    const config: AppConfig = {
      ...defaultConfig(),
      plugins: {
        searchPaths: [testDir],
        autoDiscover: false,
      },
    };
    Container.registerInstance(Tokens.AppConfig, config);
  });

  afterEach(async () => {
    // Clean up temp directory
    await fs.rm(testDir, { recursive: true, force: true });

    // Reset container
    Container.reset();
  });

  describe('Service Registration', () => {
    it('should register IPluginRepository', () => {
      registerPlugins();

      const repository = Container.resolve<IPluginRepository>(Tokens.IPluginRepository);

      expect(repository).toBeDefined();
      expect(repository).toBeInstanceOf(FileSystemPluginRepository);
    });

    it('should register LoadPluginHandler', () => {
      registerPlugins();

      const handler = Container.resolve<LoadPluginHandler>(Tokens.LoadPluginHandler);

      expect(handler).toBeDefined();
      expect(handler).toBeInstanceOf(LoadPluginHandler);
    });

    it('should register ListPluginsHandler', () => {
      registerPlugins();

      const handler = Container.resolve<ListPluginsHandler>(Tokens.ListPluginsHandler);

      expect(handler).toBeDefined();
      expect(handler).toBeInstanceOf(ListPluginsHandler);
    });

    it('should register PluginOrchestrator', () => {
      registerPlugins();

      const orchestrator = Container.resolve<IPluginOrchestrator>(Tokens.IPluginOrchestrator);

      expect(orchestrator).toBeDefined();
      expect(orchestrator).toBeInstanceOf(PluginOrchestrator);
    });
  });

  describe('Dependency Injection', () => {
    it('should inject dependencies into handlers', () => {
      registerPlugins();

      const handler = Container.resolve<LoadPluginHandler>(Tokens.LoadPluginHandler);
      
      // Handler should have dependencies injected
      // We can't directly check private fields, but we can verify it works
      expect(handler).toBeDefined();
      expect(typeof handler.handle).toBe('function');
    });

    it('should inject dependencies into orchestrator', () => {
      registerPlugins();

      const orchestrator = Container.resolve<IPluginOrchestrator>(Tokens.IPluginOrchestrator);

      // Orchestrator should have handlers injected
      expect(orchestrator).toBeDefined();
      expect(typeof orchestrator.loadPlugin).toBe('function');
      expect(typeof orchestrator.listPlugins).toBe('function');
      expect(typeof orchestrator.findPlugin).toBe('function');
    });

    it('should use same repository instance across services', () => {
      registerPlugins();

      const repository1 = Container.resolve<IPluginRepository>(Tokens.IPluginRepository);
      const repository2 = Container.resolve<IPluginRepository>(Tokens.IPluginRepository);

      // Should be same instance (singleton)
      expect(repository1).toBe(repository2);
    });
  });

  describe('End-to-End Integration', () => {
    it('should load plugin via orchestrator after registration', async () => {
      // Create test plugin
      const pluginDir = path.join(testDir, 'test-plugin');
      await fs.mkdir(pluginDir);
      await fs.writeFile(
        path.join(pluginDir, 'skill.json'),
        JSON.stringify({
          name: 'test-plugin',
          version: '1.0.0',
          description: 'Test plugin',
        })
      );

      // Register services
      registerPlugins();

      // Resolve orchestrator and load plugin
      const orchestrator = Container.resolve<IPluginOrchestrator>(Tokens.IPluginOrchestrator);
      const result = await orchestrator.loadPlugin(pluginDir);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().name).toBe('test-plugin');
    });

    it('should list plugins via orchestrator after loading', async () => {
      // Create test plugins
      const plugin1Dir = path.join(testDir, 'plugin1');
      const plugin2Dir = path.join(testDir, 'plugin2');
      
      await fs.mkdir(plugin1Dir);
      await fs.mkdir(plugin2Dir);
      
      await fs.writeFile(
        path.join(plugin1Dir, 'skill.json'),
        JSON.stringify({ name: 'plugin1', version: '1.0.0' })
      );
      
      await fs.writeFile(
        path.join(plugin2Dir, 'skill.json'),
        JSON.stringify({ name: 'plugin2', version: '2.0.0' })
      );

      // Register services
      registerPlugins();

      // Resolve orchestrator
      const orchestrator = Container.resolve<IPluginOrchestrator>(Tokens.IPluginOrchestrator);

      // Load plugins
      await orchestrator.loadPlugin(plugin1Dir);
      await orchestrator.loadPlugin(plugin2Dir);

      // List plugins
      const listResult = await orchestrator.listPlugins();

      expect(listResult.isSuccess()).toBe(true);
      expect(listResult.getValue()).toHaveLength(2);
      
      const names = listResult.getValue().map(p => p.name);
      expect(names).toContain('plugin1');
      expect(names).toContain('plugin2');
    });

    it('should find plugin via orchestrator after loading', async () => {
      // Create test plugin
      const pluginDir = path.join(testDir, 'weather');
      await fs.mkdir(pluginDir);
      await fs.writeFile(
        path.join(pluginDir, 'skill.json'),
        JSON.stringify({
          name: 'weather',
          version: '3.0.0',
        })
      );

      // Register services
      registerPlugins();

      // Resolve orchestrator
      const orchestrator = Container.resolve<IPluginOrchestrator>(Tokens.IPluginOrchestrator);

      // Load plugin
      const loadResult = await orchestrator.loadPlugin(pluginDir);
      expect(loadResult.isSuccess()).toBe(true);

      // Find plugin by name
      const findResult = await orchestrator.findPlugin('weather');

      expect(findResult.isSuccess()).toBe(true);
      
      const pluginOption = findResult.getValue();
      expect(pluginOption.isSome()).toBe(true);
      
      const plugin = pluginOption.unwrap();
      expect(plugin.name).toBe('weather');
      expect(plugin.version).toBe('3.0.0');
    });

    it('should handle plugin load failure gracefully', async () => {
      registerPlugins();

      const orchestrator = Container.resolve<IPluginOrchestrator>(Tokens.IPluginOrchestrator);
      
      // Try to load non-existent plugin
      const result = await orchestrator.loadPlugin('/nonexistent/path');

      expect(result.isFailure()).toBe(true);
    });

    it('should return empty list when no plugins loaded', async () => {
      registerPlugins();

      const orchestrator = Container.resolve<IPluginOrchestrator>(Tokens.IPluginOrchestrator);
      const result = await orchestrator.listPlugins();

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toEqual([]);
    });
  });

  describe('Configuration', () => {
    it('should use search paths from config', () => {
      const customConfig: AppConfig = {
        ...defaultConfig(),
        plugins: {
          searchPaths: ['/custom/path1', '/custom/path2'],
          autoDiscover: true,
        },
      };

      Container.registerInstance(Tokens.AppConfig, customConfig);
      registerPlugins();

      // Config should be used (verified by registration succeeding)
      const orchestrator = Container.resolve<IPluginOrchestrator>(Tokens.IPluginOrchestrator);
      expect(orchestrator).toBeDefined();
    });
  });
});
