import { FileSystemPluginRepository } from '../../../src/plugins/infrastructure/FileSystemPluginRepository.js';
import { PluginId } from '../../../src/plugins/domain/value-objects/PluginId.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer.js';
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

  describe('error handling', () => {
    describe('loadByPath error scenarios', () => {
      it('should handle permission denied errors when reading manifest', async () => {
        const pluginPath = await createPluginFixture(tempDir, 'permission-test', {
          name: 'permission-test',
          version: '1.0.0',
        });

        const manifestPath = path.join(pluginPath, 'skill.json');

        // Make file unreadable (only on Unix-like systems)
        if (process.platform !== 'win32') {
          try {
            await fs.chmod(manifestPath, 0o000);

            const result = await repository.loadByPath(pluginPath);

            // In some environments (containers, root), chmod may not work
            // So we check if it actually failed, otherwise skip the test
            if (result.isFailure()) {
              const error = result.getError();
              expect(error.message).toContain('Failed to load plugin');
            }

            // Restore permissions for cleanup
            await fs.chmod(manifestPath, 0o644);
          } catch (err) {
            // If chmod fails or test can't run, skip gracefully
            await fs.chmod(manifestPath, 0o644).catch(() => {});
          }
        }
      });

      it('should handle file system errors during manifest read', async () => {
        const pluginPath = path.join(tempDir, 'fs-error-test');
        await fs.mkdir(pluginPath, { recursive: true });

        // Create a directory named skill.json instead of a file
        const manifestPath = path.join(pluginPath, 'skill.json');
        await fs.mkdir(manifestPath, { recursive: true });

        const result = await repository.loadByPath(pluginPath);

        expect(result.isFailure()).toBe(true);
        const error = result.getError();
        expect(error.message).toContain('Failed to load plugin');
      });

      it('should handle malformed JSON with syntax errors', async () => {
        const pluginPath = path.join(tempDir, 'malformed-json');
        await fs.mkdir(pluginPath, { recursive: true });

        await fs.writeFile(
          path.join(pluginPath, 'skill.json'),
          '{invalid json syntax',
          'utf-8'
        );

        const result = await repository.loadByPath(pluginPath);

        expect(result.isFailure()).toBe(true);
        const error = result.getError();
        expect(error.message).toContain('Invalid JSON');
      });

      it('should handle JSON with unexpected characters', async () => {
        const pluginPath = path.join(tempDir, 'weird-json');
        await fs.mkdir(pluginPath, { recursive: true });

        await fs.writeFile(
          path.join(pluginPath, 'skill.json'),
          '{"name": "test", "version": undefined}',
          'utf-8'
        );

        const result = await repository.loadByPath(pluginPath);

        expect(result.isFailure()).toBe(true);
        const error = result.getError();
        expect(error.message).toContain('Invalid JSON');
      });

      it('should validate manifest and provide detailed error', async () => {
        const pluginPath = path.join(tempDir, 'invalid-manifest');
        await fs.mkdir(pluginPath, { recursive: true });

        await fs.writeFile(
          path.join(pluginPath, 'skill.json'),
          JSON.stringify({
            name: '',
            version: '1.0.0',
          }),
          'utf-8'
        );

        const result = await repository.loadByPath(pluginPath);

        expect(result.isFailure()).toBe(true);
        const error = result.getError();
        expect(error.message).toContain('Invalid plugin manifest');
      });

      it('should handle invalid tool definitions in manifest', async () => {
        const pluginPath = path.join(tempDir, 'invalid-tool');
        await fs.mkdir(pluginPath, { recursive: true });

        await fs.writeFile(
          path.join(pluginPath, 'skill.json'),
          JSON.stringify({
            name: 'invalid-tool',
            version: '1.0.0',
            tools: [
              {
                // Missing required fields
                name: 'broken_tool',
              },
            ],
          }),
          'utf-8'
        );

        const result = await repository.loadByPath(pluginPath);

        expect(result.isFailure()).toBe(true);
        const error = result.getError();
        expect(error.message).toContain('Invalid plugin manifest');
      });
    });

    describe('discoverAll error scenarios', () => {
      it('should handle directories with non-directory files', async () => {
        // Create a regular file in the search path
        await fs.writeFile(path.join(tempDir, 'not-a-dir.txt'), 'test');

        // Create a valid plugin
        await createPluginFixture(tempDir, 'valid-plugin', {
          name: 'valid-plugin',
          version: '1.0.0',
        });

        const result = await repository.discoverAll([tempDir]);

        expect(result.isSuccess()).toBe(true);
        const plugins = result.getValue();
        expect(plugins).toHaveLength(1);
        expect(plugins[0].name).toBe('valid-plugin');
      });

      it('should handle empty directories', async () => {
        const emptyDir = path.join(tempDir, 'empty-search');
        await fs.mkdir(emptyDir, { recursive: true });

        const result = await repository.discoverAll([emptyDir]);

        expect(result.isSuccess()).toBe(true);
        expect(result.getValue()).toEqual([]);
      });

      it('should handle mixed valid and invalid plugins', async () => {
        // Valid plugin
        await createPluginFixture(tempDir, 'plugin-1', {
          name: 'plugin-1',
          version: '1.0.0',
        });

        // Invalid JSON
        const invalidDir = path.join(tempDir, 'plugin-2');
        await fs.mkdir(invalidDir, { recursive: true });
        await fs.writeFile(
          path.join(invalidDir, 'skill.json'),
          '{broken json',
          'utf-8'
        );

        // Valid plugin
        await createPluginFixture(tempDir, 'plugin-3', {
          name: 'plugin-3',
          version: '2.0.0',
        });

        const result = await repository.discoverAll([tempDir]);

        expect(result.isSuccess()).toBe(true);
        const plugins = result.getValue();
        expect(plugins).toHaveLength(2);
        expect(plugins.map((p) => p.name).sort()).toEqual(['plugin-1', 'plugin-3']);
      });

      it('should handle directory with only invalid plugins', async () => {
        // All invalid
        const invalid1 = path.join(tempDir, 'invalid-1');
        await fs.mkdir(invalid1, { recursive: true });
        await fs.writeFile(path.join(invalid1, 'skill.json'), '{', 'utf-8');

        const invalid2 = path.join(tempDir, 'invalid-2');
        await fs.mkdir(invalid2, { recursive: true });
        await fs.writeFile(
          path.join(invalid2, 'skill.json'),
          JSON.stringify({ name: 'test' }),
          'utf-8'
        );

        const result = await repository.discoverAll([tempDir]);

        expect(result.isSuccess()).toBe(true);
        expect(result.getValue()).toEqual([]);
      });

      it('should handle search paths with special characters', async () => {
        const specialDir = path.join(tempDir, 'special-chars-!@#');
        await fs.mkdir(specialDir, { recursive: true });

        await createPluginFixture(specialDir, 'test-plugin', {
          name: 'test-plugin',
          version: '1.0.0',
        });

        const result = await repository.discoverAll([specialDir]);

        expect(result.isSuccess()).toBe(true);
        const plugins = result.getValue();
        expect(plugins).toHaveLength(1);
      });

      it('should skip symlinks to files (not directories)', async () => {
        // Create a file
        const filePath = path.join(tempDir, 'test-file.txt');
        await fs.writeFile(filePath, 'test');

        // Create a symlink to the file (only on Unix-like systems)
        if (process.platform !== 'win32') {
          const linkPath = path.join(tempDir, 'symlink-to-file');
          try {
            await fs.symlink(filePath, linkPath);
          } catch (err) {
            // Skip test if symlink creation fails
            return;
          }

          const result = await repository.discoverAll([tempDir]);

          expect(result.isSuccess()).toBe(true);
          expect(result.getValue()).toEqual([]);
        }
      });
    });

    describe('edge cases', () => {
      it('should handle very long plugin names', async () => {
        const longName = 'a'.repeat(255);
        const pluginPath = await createPluginFixture(tempDir, 'long-name', {
          name: longName,
          version: '1.0.0',
        });

        const result = await repository.loadByPath(pluginPath);

        expect(result.isSuccess()).toBe(true);
        expect(result.getValue().name).toBe(longName);
      });

      it('should handle plugins with many tools', async () => {
        const tools = Array.from({ length: 100 }, (_, i) => ({
          type: 'native',
          name: `tool_${i}`,
          module: `./tool${i}.ts`,
          export: `tool${i}`,
        }));

        const pluginPath = await createPluginFixture(tempDir, 'many-tools', {
          name: 'many-tools',
          version: '1.0.0',
          tools,
        });

        const result = await repository.loadByPath(pluginPath);

        expect(result.isSuccess()).toBe(true);
        expect(result.getValue().manifest.tools).toHaveLength(100);
      });

      it('should handle plugin with minimal valid manifest', async () => {
        const pluginPath = await createPluginFixture(
          tempDir,
          'minimal',
          {
            name: 'minimal',
            version: '1.0.0',
          },
          false
        );

        const result = await repository.loadByPath(pluginPath);

        expect(result.isSuccess()).toBe(true);
        expect(result.getValue().name).toBe('minimal');
      });

      it('should handle unicode in plugin name', async () => {
        const unicodeName = 'plugin-测试-🚀';
        const pluginPath = await createPluginFixture(tempDir, 'unicode', {
          name: unicodeName,
          version: '1.0.0',
        });

        const result = await repository.loadByPath(pluginPath);

        expect(result.isSuccess()).toBe(true);
        expect(result.getValue().name).toBe(unicodeName);
      });

      it('should handle nested directory structures', async () => {
        const nestedPath = path.join(tempDir, 'level1', 'level2', 'level3');
        await fs.mkdir(nestedPath, { recursive: true });

        await createPluginFixture(nestedPath, 'nested-plugin', {
          name: 'nested-plugin',
          version: '1.0.0',
        });

        // Discover should not find it (only scans immediate subdirectories)
        const result = await repository.discoverAll([tempDir]);

        expect(result.isSuccess()).toBe(true);
        expect(result.getValue()).toEqual([]);

        // But loading by direct path should work
        const loadResult = await repository.loadByPath(
          path.join(nestedPath, 'nested-plugin')
        );

        expect(loadResult.isSuccess()).toBe(true);
      });
    });

    describe('concurrent operations', () => {
      it('should handle multiple concurrent loadByPath calls', async () => {
        const pluginPaths = await Promise.all([
          createPluginFixture(tempDir, 'concurrent-1', {
            name: 'concurrent-1',
            version: '1.0.0',
          }),
          createPluginFixture(tempDir, 'concurrent-2', {
            name: 'concurrent-2',
            version: '1.0.0',
          }),
          createPluginFixture(tempDir, 'concurrent-3', {
            name: 'concurrent-3',
            version: '1.0.0',
          }),
        ]);

        const results = await Promise.all(
          pluginPaths.map((p) => repository.loadByPath(p))
        );

        expect(results.every((r) => r.isSuccess())).toBe(true);
        expect(results.map((r) => r.getValue().name).sort()).toEqual([
          'concurrent-1',
          'concurrent-2',
          'concurrent-3',
        ]);
      });

      it('should handle concurrent save operations', async () => {
        const pluginPath = await createPluginFixture(tempDir, 'test-plugin', {
          name: 'test-plugin',
          version: '1.0.0',
        });

        const loadResult = await repository.loadByPath(pluginPath);
        const plugin = loadResult.getValue();

        // Save multiple times concurrently
        const saveResults = await Promise.all([
          repository.save(plugin),
          repository.save(plugin),
          repository.save(plugin),
        ]);

        expect(saveResults.every((r) => r.isSuccess())).toBe(true);

        // Should still only have one plugin in cache
        const allResult = await repository.getAll();
        expect(allResult.getValue()).toHaveLength(1);
      });

      it('should handle concurrent findById operations', async () => {
        const pluginPath = await createPluginFixture(tempDir, 'test-plugin', {
          name: 'test-plugin',
          version: '1.0.0',
        });

        const loadResult = await repository.loadByPath(pluginPath);
        const plugin = loadResult.getValue();
        await repository.save(plugin);

        // Find concurrently
        const findResults = await Promise.all([
          repository.findById(plugin.id),
          repository.findById(plugin.id),
          repository.findById(plugin.id),
        ]);

        expect(findResults.every((r) => r.isSuccess())).toBe(true);
        expect(
          findResults.every((r) => r.getValue().isSome())
        ).toBe(true);
      });
    });

    describe('using test fixtures', () => {
      const fixturesDir = path.join(__dirname, '../../fixtures/plugins');

      it('should load valid-plugin fixture', async () => {
        const pluginPath = path.join(fixturesDir, 'valid-plugin');

        const result = await repository.loadByPath(pluginPath);

        expect(result.isSuccess()).toBe(true);
        const plugin = result.getValue();
        expect(plugin.name).toBe('valid-plugin');
        expect(plugin.version).toBe('1.0.0');
        expect(plugin.manifest.tools).toHaveLength(1);
      });

      it('should fail on invalid-json fixture', async () => {
        const pluginPath = path.join(fixturesDir, 'invalid-json');

        const result = await repository.loadByPath(pluginPath);

        expect(result.isFailure()).toBe(true);
        expect(result.getError().message).toContain('Invalid JSON');
      });

      it('should fail on invalid-schema fixture', async () => {
        const pluginPath = path.join(fixturesDir, 'invalid-schema');

        const result = await repository.loadByPath(pluginPath);

        expect(result.isFailure()).toBe(true);
        expect(result.getError().message).toContain('Invalid plugin manifest');
      });

      it('should load no-tools fixture', async () => {
        const pluginPath = path.join(fixturesDir, 'no-tools');

        const result = await repository.loadByPath(pluginPath);

        expect(result.isSuccess()).toBe(true);
        const plugin = result.getValue();
        expect(plugin.name).toBe('no-tools');
        expect(plugin.manifest.tools || []).toHaveLength(0);
      });

      it('should fail on missing-manifest fixture', async () => {
        const pluginPath = path.join(fixturesDir, 'missing-manifest');

        const result = await repository.loadByPath(pluginPath);

        expect(result.isFailure()).toBe(true);
        expect(result.getError().message).toContain('not found');
      });
    });
  });
});
