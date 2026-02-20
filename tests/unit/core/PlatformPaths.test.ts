import { PlatformPaths } from '../../../src/core/infrastructure/PlatformPaths';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('PlatformPaths', () => {
  let tempDir: string;
  let originalHome: string | undefined;

  beforeEach(() => {
    // Create a temporary directory for testing
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openclaw-test-'));
    // Mock home directory
    originalHome = process.env.HOME;
    process.env.HOME = tempDir;
  });

  afterEach(() => {
    // Restore original home
    if (originalHome) {
      process.env.HOME = originalHome;
    } else {
      delete process.env.HOME;
    }
    // Clean up temp directory
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('Path Generation', () => {
    it('should return config directory path in home directory', () => {
      const paths = new PlatformPaths(tempDir);
      const configDir = paths.getConfigDir();

      expect(configDir).toBe(path.join(tempDir, '.openclaw-lite'));
      expect(path.isAbsolute(configDir)).toBe(true);
    });

    it('should return data directory as subdirectory of config', () => {
      const paths = new PlatformPaths(tempDir);
      const dataDir = paths.getDataDir();
      const configDir = paths.getConfigDir();

      expect(dataDir).toBe(path.join(configDir, 'data'));
      expect(dataDir.startsWith(configDir)).toBe(true);
    });

    it('should return skills directory as subdirectory of config', () => {
      const paths = new PlatformPaths(tempDir);
      const skillsDir = paths.getSkillsDir();
      const configDir = paths.getConfigDir();

      expect(skillsDir).toBe(path.join(configDir, 'skills'));
      expect(skillsDir.startsWith(configDir)).toBe(true);
    });

    it('should return traces directory as subdirectory of config', () => {
      const paths = new PlatformPaths(tempDir);
      const tracesDir = paths.getTracesDir();
      const configDir = paths.getConfigDir();

      expect(tracesDir).toBe(path.join(configDir, 'traces'));
      expect(tracesDir.startsWith(configDir)).toBe(true);
    });
  });

  describe('Directory Creation', () => {
    it('should create all directories when they do not exist', async () => {
      const paths = new PlatformPaths(tempDir);
      
      // Ensure directories don't exist yet
      expect(fs.existsSync(paths.getConfigDir())).toBe(false);
      
      await paths.ensureDirectories();

      // Verify all directories were created
      expect(fs.existsSync(paths.getConfigDir())).toBe(true);
      expect(fs.existsSync(paths.getDataDir())).toBe(true);
      expect(fs.existsSync(paths.getSkillsDir())).toBe(true);
      expect(fs.existsSync(paths.getTracesDir())).toBe(true);

      // Verify they are directories
      expect(fs.statSync(paths.getConfigDir()).isDirectory()).toBe(true);
      expect(fs.statSync(paths.getDataDir()).isDirectory()).toBe(true);
      expect(fs.statSync(paths.getSkillsDir()).isDirectory()).toBe(true);
      expect(fs.statSync(paths.getTracesDir()).isDirectory()).toBe(true);
    });

    it('should be idempotent (calling twice does not fail)', async () => {
      const paths = new PlatformPaths(tempDir);

      // Create directories first time
      await paths.ensureDirectories();
      expect(fs.existsSync(paths.getConfigDir())).toBe(true);

      // Create directories second time (should not fail)
      await expect(paths.ensureDirectories()).resolves.not.toThrow();
      
      // Verify directories still exist
      expect(fs.existsSync(paths.getConfigDir())).toBe(true);
      expect(fs.existsSync(paths.getDataDir())).toBe(true);
    });

    it('should create parent directories recursively', async () => {
      const paths = new PlatformPaths(tempDir);

      // Ensure parent (config dir) doesn't exist
      expect(fs.existsSync(paths.getConfigDir())).toBe(false);

      // Create all directories (including nested ones)
      await paths.ensureDirectories();

      // Verify nested directories were created
      expect(fs.existsSync(paths.getDataDir())).toBe(true);
      expect(fs.existsSync(paths.getSkillsDir())).toBe(true);
      expect(fs.existsSync(paths.getTracesDir())).toBe(true);
    });
  });

  describe('Cross-Platform Compatibility', () => {
    it('should use correct path separators', () => {
      const paths = new PlatformPaths(tempDir);
      const dataDir = paths.getDataDir();

      // Path should not have mixed separators
      expect(dataDir).not.toContain('\\\\');
      expect(dataDir).not.toMatch(/\\\\|\\/);
      
      // Path should use platform-appropriate separator
      const expectedSeparator = path.sep;
      const parts = dataDir.split(expectedSeparator);
      expect(parts.length).toBeGreaterThan(1);
    });

    it('should return absolute paths on all platforms', () => {
      const paths = new PlatformPaths(tempDir);

      expect(path.isAbsolute(paths.getConfigDir())).toBe(true);
      expect(path.isAbsolute(paths.getDataDir())).toBe(true);
      expect(path.isAbsolute(paths.getSkillsDir())).toBe(true);
      expect(path.isAbsolute(paths.getTracesDir())).toBe(true);
    });
  });
});
