import { FileSystemPluginRepository } from '../../../src/plugins/infrastructure/FileSystemPluginRepository';
import { PluginId } from '../../../src/plugins/domain/value-objects/PluginId';
import { ILogger } from '../../../src/core/interfaces/ILogger';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

// Mock implementations
class MockLogger implements ILogger {
  debug(): void {}
  info(): void {}
  warn(): void {}
  error(): void {}
}

class MockTracer implements ITracer {
  async span<T>(_name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
    const mockSpan: ISpan = {
      setAttribute: () => {},
      addEvent: () => {},
      setStatus: () => {},
      end: () => {},
    };
    return fn(mockSpan);
  }

  async childSpan<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
    return this.span(name, fn);
  }
}

describe('FileSystemPluginRepository (Integration)', () => {
  let repository: FileSystemPluginRepository;
  let logger: ILogger;
  let tracer: ITracer;
  let tempDir: string;

  /**
   * Helper to create a temporary directory for test fixtures
   */
  const createTempDir = async (): Promise<string> => {
    const baseDir = os.tmpdir();
    const uniqueDir = path.join(
      baseDir,
      `openclaw-test-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
    );
    await fs.mkdir(uniqueDir, { recursive: true });
    return uniqueDir;
  };

  /**
   * Helper to create a plugin fixture
   */
  const createPluginFixture = async (
    dir: string,
    name: string,
    manifest: Record<string, any>,
    includeSkillMd = true
  ): Promise<string> => {
    const pluginPath = path.join(dir, name);
    await fs.mkdir(pluginPath, { recursive: true });

    // Write skill.json
    await fs.writeFile(
      path.join(pluginPath, 'skill.json'),
      JSON.stringify(manifest, null, 2),
      'utf-8'
    );

    // Write SKILL.md if requested
    if (includeSkillMd) {
      await fs.writeFile(
        path.join(pluginPath, 'SKILL.md'),
        `# ${manifest.name || name}\n\nTest plugin for integration tests.`,
        'utf-8'
      );
    }

    return pluginPath;
  };

  /**
   * Clean up temp directory
   */
  const cleanupTempDir = async (dir: string): Promise<void> => {
    try {
      await fs.rm(dir, { recursive: true, force: true });
    } catch (error) {
      // Ignore cleanup errors
    }
  };

  beforeEach(async () => {
    logger = new MockLogger();
    tracer = new MockTracer();
    repository = new FileSystemPluginRepository(logger, tracer);

    tempDir = await createTempDir();
  });

  afterEach(async () => {
    await cleanupTempDir(tempDir);
  });

  describe('discoverAll', () => {
    it('should discover all plugins in search paths', async () => {
      // Create test plugins
      await createPluginFixture(tempDir, 'plugin-a', {
        name: 'plugin-a',
        version: '1.0.0',
      });

      await createPluginFixture(tempDir, 'plugin-b', {
        name: 'plugin-b',
        version: '2.0.0',
      });

      await createPluginFixture(tempDir, 'plugin-c', {
        name: 'plugin-c',
        version: '3.0.0',
      });

      const result = await repository.discoverAll([tempDir]);

      expect(result.isSuccess()).toBe(true);

      const plugins = result.getValue();
      expect(plugins).toHaveLength(3);

      const names = plugins.map((p) => p.name).sort();
      expect(names).toEqual(['plugin-a', 'plugin-b', 'plugin-c']);
    });

    it('should discover plugins in multiple directories', async () => {
      const tempDir2 = await createTempDir();

      try {
        // Create plugins in first directory
        await createPluginFixture(tempDir, 'plugin-a', {
          name: 'plugin-a',
          version: '1.0.0',
        });

        await createPluginFixture(tempDir, 'plugin-b', {
          name: 'plugin-b',
          version: '2.0.0',
        });

        // Create plugins in second directory
        await createPluginFixture(tempDir2, 'plugin-c', {
          name: 'plugin-c',
          version: '3.0.0',
        });

        await createPluginFixture(tempDir2, 'plugin-d', {
          name: 'plugin-d',
          version: '4.0.0',
        });

        const result = await repository.discoverAll([tempDir, tempDir2]);

        expect(result.isSuccess()).toBe(true);

        const plugins = result.getValue();
        expect(plugins).toHaveLength(4);

        const names = plugins.map((p) => p.name).sort();
        expect(names).toEqual(['plugin-a', 'plugin-b', 'plugin-c', 'plugin-d']);
      } finally {
        await cleanupTempDir(tempDir2);
      }
    });

    it('should skip directories without skill.json', async () => {
      // Create valid plugin
      await createPluginFixture(tempDir, 'valid-plugin', {
        name: 'valid-plugin',
        version: '1.0.0',
      });

      // Create directory without skill.json
      const invalidDir = path.join(tempDir, 'invalid-dir');
      await fs.mkdir(invalidDir, { recursive: true });
      await fs.writeFile(path.join(invalidDir, 'README.md'), 'Not a plugin');

      const result = await repository.discoverAll([tempDir]);

      expect(result.isSuccess()).toBe(true);

      const plugins = result.getValue();
      expect(plugins).toHaveLength(1);
      expect(plugins[0].name).toBe('valid-plugin');
    });

    it('should handle non-existent search path gracefully', async () => {
      const nonExistentPath = '/nonexistent/path/that/does/not/exist';

      const result = await repository.discoverAll([nonExistentPath]);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toEqual([]);
    });

    it('should return empty array when no plugins found', async () => {
      const result = await repository.discoverAll([tempDir]);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toEqual([]);
    });

    it('should skip invalid plugins and continue discovery', async () => {
      // Create valid plugin
      await createPluginFixture(tempDir, 'valid-plugin', {
        name: 'valid-plugin',
        version: '1.0.0',
      });

      // Create plugin with invalid manifest (missing version)
      await createPluginFixture(
        tempDir,
        'invalid-plugin',
        {
          name: 'invalid-plugin',
          // missing version
        },
        false
      );

      const result = await repository.discoverAll([tempDir]);

      expect(result.isSuccess()).toBe(true);

      const plugins = result.getValue();
      expect(plugins).toHaveLength(1);
      expect(plugins[0].name).toBe('valid-plugin');
    });
  });

  describe('loadByPath', () => {
    it('should load plugin by path', async () => {
      const pluginPath = await createPluginFixture(tempDir, 'test-plugin', {
        name: 'test-plugin',
        version: '1.0.0',
        description: 'A test plugin',
        type: 'skill',
      });

      const result = await repository.loadByPath(pluginPath);

      expect(result.isSuccess()).toBe(true);

      const plugin = result.getValue();
      expect(plugin.name).toBe('test-plugin');
      expect(plugin.version).toBe('1.0.0');
      expect(plugin.description).toBe('A test plugin');
      expect(plugin.path).toBe(pluginPath);
      expect(plugin.isType('skill')).toBe(true);
    });

    it('should load plugin with tools definition', async () => {
      const pluginPath = await createPluginFixture(tempDir, 'tool-plugin', {
        name: 'tool-plugin',
        version: '1.0.0',
        tools: [
          {
            type: 'native',
            name: 'get_weather',
            module: './weather.ts',
            export: 'getWeatherTool',
          },
          {
            type: 'script',
            name: 'forecast',
            command: ['python3', 'forecast.py'],
          },
        ],
      });

      const result = await repository.loadByPath(pluginPath);

      expect(result.isSuccess()).toBe(true);

      const plugin = result.getValue();
      expect(plugin.manifest.tools).toHaveLength(2);
      expect(plugin.manifest.tools[0].name).toBe('get_weather');
      expect(plugin.manifest.tools[1].name).toBe('forecast');
    });

    it('should fail when skill.json is missing', async () => {
      const pluginPath = path.join(tempDir, 'missing-manifest');
      await fs.mkdir(pluginPath, { recursive: true });

      const result = await repository.loadByPath(pluginPath);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('not found');
    });

    it('should fail when skill.json has invalid JSON', async () => {
      const pluginPath = path.join(tempDir, 'invalid-json');
      await fs.mkdir(pluginPath, { recursive: true });

      // Write malformed JSON
      await fs.writeFile(
        path.join(pluginPath, 'skill.json'),
        '{ "name": "test", "version": "1.0.0"', // Missing closing brace
        'utf-8'
      );

      const result = await repository.loadByPath(pluginPath);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Invalid JSON');
    });

    it('should fail when manifest is missing required name', async () => {
      const pluginPath = await createPluginFixture(
        tempDir,
        'missing-name',
        {
          version: '1.0.0',
          // name is missing
        },
        false
      );

      const result = await repository.loadByPath(pluginPath);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('name');
    });

    it('should fail when manifest is missing required version', async () => {
      const pluginPath = await createPluginFixture(
        tempDir,
        'missing-version',
        {
          name: 'missing-version',
          // version is missing
        },
        false
      );

      const result = await repository.loadByPath(pluginPath);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('version');
    });
  });

  describe('findById', () => {
    it('should find plugin by ID when it exists in cache', async () => {
      const pluginPath = await createPluginFixture(tempDir, 'test-plugin', {
        name: 'test-plugin',
        version: '1.0.0',
      });

      // Load and save plugin
      const loadResult = await repository.loadByPath(pluginPath);
      const plugin = loadResult.getValue();
      await repository.save(plugin);

      // Find by ID
      const findResult = await repository.findById(plugin.id);

      expect(findResult.isSuccess()).toBe(true);

      const pluginOption = findResult.getValue();
      expect(pluginOption.isSome()).toBe(true);
      expect(pluginOption.unwrap().name).toBe('test-plugin');
    });

    it('should return Option.none when plugin not found', async () => {
      const unknownId = PluginId.create('nonexistent-plugin');

      const result = await repository.findById(unknownId);

      expect(result.isSuccess()).toBe(true);

      const pluginOption = result.getValue();
      expect(pluginOption.isNone()).toBe(true);
    });
  });

  describe('save', () => {
    it('should save plugin to cache', async () => {
      const pluginPath = await createPluginFixture(tempDir, 'test-plugin', {
        name: 'test-plugin',
        version: '1.0.0',
      });

      const loadResult = await repository.loadByPath(pluginPath);
      const plugin = loadResult.getValue();

      const saveResult = await repository.save(plugin);

      expect(saveResult.isSuccess()).toBe(true);

      // Verify it's in cache
      const findResult = await repository.findById(plugin.id);
      expect(findResult.getValue().isSome()).toBe(true);
    });

    it('should replace existing plugin with same ID', async () => {
      const pluginPath = await createPluginFixture(tempDir, 'test-plugin', {
        name: 'test-plugin',
        version: '1.0.0',
      });

      const loadResult1 = await repository.loadByPath(pluginPath);
      const plugin1 = loadResult1.getValue();

      await repository.save(plugin1);

      // Load again (simulating update)
      const loadResult2 = await repository.loadByPath(pluginPath);
      const plugin2 = loadResult2.getValue();

      await repository.save(plugin2);

      // Should only have one plugin in cache
      const allResult = await repository.getAll();
      const plugins = allResult.getValue();
      expect(plugins).toHaveLength(1);
    });
  });

  describe('getAll', () => {
    it('should return all saved plugins', async () => {
      // Load and save multiple plugins
      await createPluginFixture(tempDir, 'plugin-1', {
        name: 'plugin-1',
        version: '1.0.0',
      });

      await createPluginFixture(tempDir, 'plugin-2', {
        name: 'plugin-2',
        version: '2.0.0',
      });

      await createPluginFixture(tempDir, 'plugin-3', {
        name: 'plugin-3',
        version: '3.0.0',
      });

      // Load all plugins
      const discoverResult = await repository.discoverAll([tempDir]);
      const plugins = discoverResult.getValue();

      // Save all plugins
      for (const plugin of plugins) {
        await repository.save(plugin);
      }

      // Get all
      const getAllResult = await repository.getAll();

      expect(getAllResult.isSuccess()).toBe(true);

      const allPlugins = getAllResult.getValue();
      expect(allPlugins).toHaveLength(3);

      const names = allPlugins.map((p) => p.name).sort();
      expect(names).toEqual(['plugin-1', 'plugin-2', 'plugin-3']);
    });

    it('should return empty array when no plugins saved', async () => {
      const result = await repository.getAll();

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toEqual([]);
    });
  });

  describe('caching behavior', () => {
    it('should maintain in-memory cache across operations', async () => {
      const pluginPath = await createPluginFixture(tempDir, 'test-plugin', {
        name: 'test-plugin',
        version: '1.0.0',
      });

      // Load plugin
      const loadResult = await repository.loadByPath(pluginPath);
      const plugin = loadResult.getValue();

      // Save to cache
      await repository.save(plugin);

      // Find by ID (should hit cache)
      const findResult = await repository.findById(plugin.id);
      expect(findResult.getValue().isSome()).toBe(true);

      // Get all (should include cached plugin)
      const allResult = await repository.getAll();
      expect(allResult.getValue()).toHaveLength(1);

      // All operations should return the same plugin instance reference
      const cachedPlugin = findResult.getValue().unwrap();
      const allPlugins = allResult.getValue();
      expect(cachedPlugin).toBe(allPlugins[0]);
    });
  });
});
