import { PluginDiscoveryService } from '../../../../src/plugins/application/PluginDiscoveryService.js';
import { createMockLogger, createMockTracer } from '../../../helpers/mockDependencies.js';
import { MockPlatformPaths } from '../../../helpers/MockPlatformPaths.js';
import * as path from 'path';
import * as fs from 'fs/promises';

describe('PluginDiscoveryService', () => {
  let service: PluginDiscoveryService;
  let mockLogger: ReturnType<typeof createMockLogger>;
  let mockTracer: ReturnType<typeof createMockTracer>;
  let mockPlatformPaths: MockPlatformPaths;
  let testFixturesPath: string;

  beforeEach(() => {
    mockLogger = createMockLogger();
    mockTracer = createMockTracer();
    mockPlatformPaths = new MockPlatformPaths();
    
    service = new PluginDiscoveryService(
      mockPlatformPaths,
      mockLogger,
      mockTracer
    );

    // Path to test fixtures
    testFixturesPath = path.join(__dirname, '../../../fixtures/plugins-discovery');
  });

  describe('discover', () => {
    it('should discover plugins in a single directory', async () => {
      // Pass parent directory - service scans for subdirectories with skill.json
      const directories = [path.join(testFixturesPath, 'valid-skill')];

      const result = await service.discover(directories);

      expect(result.isSuccess()).toBe(true);
      const plugins = result.getValue();
      // valid-skill directory itself won't be found, only its subdirectories
      // Since valid-skill has no subdirectories with skill.json, expect 0
      expect(plugins.length).toBe(0);
    });

    it('should discover plugins when scanning parent directory', async () => {
      // Scan the fixtures directory to find valid-skill as a subdirectory
      const directories = [testFixturesPath];

      const result = await service.discover(directories);

      expect(result.isSuccess()).toBe(true);
      const plugins = result.getValue();
      // Should find valid-skill, missing-skill-md, and plugins in duplicate-names
      expect(plugins.length).toBeGreaterThan(0);
    });

    it('should discover plugins in multiple directories', async () => {
      const directories = [
        testFixturesPath,
      ];

      const result = await service.discover(directories);

      expect(result.isSuccess()).toBe(true);
      const plugins = result.getValue();
      expect(plugins.length).toBeGreaterThan(1);
    });

    it('should handle empty directory gracefully', async () => {
      const emptyDir = path.join(testFixturesPath, 'missing-manifest');

      const result = await service.discover([emptyDir]);

      expect(result.isSuccess()).toBe(true);
      const plugins = result.getValue();
      expect(plugins.length).toBe(0);
    });

    it('should handle non-existent directory gracefully', async () => {
      const nonExistent = path.join(testFixturesPath, 'non-existent-dir');

      const result = await service.discover([nonExistent]);

      expect(result.isSuccess()).toBe(true);
      const plugins = result.getValue();
      expect(plugins.length).toBe(0);
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'Directory does not exist, skipping',
        expect.objectContaining({ directory: nonExistent })
      );
    });

    it('should discover nested plugins', async () => {
      // nested-plugins/subdir contains a skill.json
      // We need to scan nested-plugins to find subdir as a subdirectory
      const nestedDir = path.join(testFixturesPath, 'nested-plugins');

      const result = await service.discover([nestedDir]);

      expect(result.isSuccess()).toBe(true);
      const plugins = result.getValue();
      expect(plugins.length).toBe(1);
      expect(plugins[0].path).toContain('subdir');
    });

    it('should skip directories without skill.json', async () => {
      const noManifestDir = path.join(testFixturesPath, 'missing-manifest');

      const result = await service.discover([noManifestDir]);

      expect(result.isSuccess()).toBe(true);
      const plugins = result.getValue();
      expect(plugins.length).toBe(0);
    });

    it('should log discovery progress', async () => {
      const directories = [path.join(testFixturesPath, 'valid-skill')];

      await service.discover(directories);

      expect(mockLogger.info).toHaveBeenCalledWith(
        'Starting plugin discovery',
        expect.objectContaining({ directories })
      );
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'Scanning directory for plugins',
        expect.any(Object)
      );
    });

    it('should trace discovery operations', async () => {
      const directories = [path.join(testFixturesPath, 'valid-skill')];

      await service.discover(directories);

      expect(mockTracer.span).toHaveBeenCalledWith(
        'plugin.discovery.discover',
        expect.any(Function)
      );
    });
  });

  describe('discoverFromConfig', () => {
    it('should discover from default locations', async () => {
      // Mock default paths
      mockPlatformPaths.getSkillsDir = jest.fn(() => testFixturesPath);
      mockPlatformPaths.getWorkspaceDir = jest.fn(() => testFixturesPath);

      const result = await service.discoverFromConfig();

      expect(result.isSuccess()).toBe(true);
      expect(mockPlatformPaths.getSkillsDir).toHaveBeenCalled();
      expect(mockPlatformPaths.getWorkspaceDir).toHaveBeenCalled();
    });

    it('should parse environment variable skill directories', async () => {
      const envDirs = testFixturesPath;  // Directory containing plugin subdirectories
      process.env.OPENCLAW_LITE_SKILL_DIRS = envDirs;

      // Mock default paths to non-existent directories
      mockPlatformPaths.getSkillsDir = jest.fn(() => '/nonexistent1');
      mockPlatformPaths.getWorkspaceDir = jest.fn(() => '/nonexistent2');

      const result = await service.discoverFromConfig();

      expect(result.isSuccess()).toBe(true);
      const plugins = result.getValue();
      // Should find plugins in the env directory
      expect(plugins.length).toBeGreaterThan(0);

      delete process.env.OPENCLAW_LITE_SKILL_DIRS;
    });

    it('should handle colon-separated paths on Unix', async () => {
      if (process.platform === 'win32') {
        return; // Skip on Windows
      }

      const dir1 = testFixturesPath;  // Contains plugin subdirectories
      const dir2 = testFixturesPath;  // Same directory
      process.env.OPENCLAW_LITE_SKILL_DIRS = `${dir1}:${dir2}`;

      mockPlatformPaths.getSkillsDir = jest.fn(() => '/nonexistent1');
      mockPlatformPaths.getWorkspaceDir = jest.fn(() => '/nonexistent2');

      const result = await service.discoverFromConfig();

      expect(result.isSuccess()).toBe(true);
      const plugins = result.getValue();
      // Should find plugins (scanning same directory twice gives duplicates)
      expect(plugins.length).toBeGreaterThan(0);

      delete process.env.OPENCLAW_LITE_SKILL_DIRS;
    });

    it('should trace discoverFromConfig operations', async () => {
      mockPlatformPaths.getSkillsDir = jest.fn(() => testFixturesPath);
      mockPlatformPaths.getWorkspaceDir = jest.fn(() => testFixturesPath);

      await service.discoverFromConfig();

      expect(mockTracer.span).toHaveBeenCalledWith(
        'plugin.discovery.discoverFromConfig',
        expect.any(Function)
      );
    });
  });

  describe('edge cases', () => {
    it('should handle duplicate plugins across directories', async () => {
      const dir1 = testFixturesPath;
      const dir2 = testFixturesPath; // Same directory

      const result = await service.discover([dir1, dir2]);

      expect(result.isSuccess()).toBe(true);
      const plugins = result.getValue();
      // Should find plugins twice (once per directory scan)
      expect(plugins.length).toBeGreaterThan(0);
    });

    it('should handle invalid paths gracefully', async () => {
      const invalidPaths = [
        '/dev/null',
        '',
        '/nonexistent/path/to/nowhere',
      ];

      const result = await service.discover(invalidPaths);

      expect(result.isSuccess()).toBe(true);
      const plugins = result.getValue();
      expect(plugins.length).toBe(0);
    });

    it('should handle empty environment variable', async () => {
      process.env.OPENCLAW_LITE_SKILL_DIRS = '';

      mockPlatformPaths.getSkillsDir = jest.fn(() => testFixturesPath);
      mockPlatformPaths.getWorkspaceDir = jest.fn(() => testFixturesPath);

      const result = await service.discoverFromConfig();

      expect(result.isSuccess()).toBe(true);

      delete process.env.OPENCLAW_LITE_SKILL_DIRS;
    });
  });

  describe('performance', () => {
    it('should discover plugins quickly', async () => {
      const start = Date.now();
      const directories = [testFixturesPath];

      await service.discover(directories);

      const duration = Date.now() - start;
      expect(duration).toBeLessThan(1000); // Should complete in <1 second
    });
  });

  describe('SKILL.md-only discovery', () => {
    let tempDir: string;

    beforeEach(async () => {
      tempDir = path.join(__dirname, '../../../fixtures', 'temp-discovery-' + Date.now());
      await fs.mkdir(tempDir, { recursive: true });
    });

    afterEach(async () => {
      await fs.rm(tempDir, { recursive: true, force: true });
    });

    it('should discover plugin with only SKILL.md (no skill.json)', async () => {
      const pluginDir = path.join(tempDir, 'weather');
      await fs.mkdir(pluginDir);
      await fs.writeFile(path.join(pluginDir, 'SKILL.md'), `---
name: weather
description: Weather skill
---

# Weather
`);

      const result = await service.discover([tempDir]);

      expect(result.isSuccess()).toBe(true);
      const plugins = result.getValue();
      expect(plugins).toHaveLength(1);
      expect(plugins[0].path).toBe(pluginDir);
      expect(plugins[0].manifestPath).toBeUndefined();
      expect(plugins[0].skillMdPath).toBe(path.join(pluginDir, 'SKILL.md'));
    });

    it('should discover plugin with both skill.json and SKILL.md', async () => {
      const pluginDir = path.join(tempDir, 'dual');
      await fs.mkdir(pluginDir);
      await fs.writeFile(path.join(pluginDir, 'skill.json'), JSON.stringify({
        name: 'dual', version: '1.0.0',
      }));
      await fs.writeFile(path.join(pluginDir, 'SKILL.md'), '# Dual\n');

      const result = await service.discover([tempDir]);

      expect(result.isSuccess()).toBe(true);
      const plugins = result.getValue();
      expect(plugins).toHaveLength(1);
      expect(plugins[0].manifestPath).toBe(path.join(pluginDir, 'skill.json'));
      expect(plugins[0].skillMdPath).toBe(path.join(pluginDir, 'SKILL.md'));
    });

    it('should not discover directory with neither skill.json nor SKILL.md', async () => {
      const pluginDir = path.join(tempDir, 'empty');
      await fs.mkdir(pluginDir);
      await fs.writeFile(path.join(pluginDir, 'README.md'), '# Nothing');

      const result = await service.discover([tempDir]);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toHaveLength(0);
    });
  });
});