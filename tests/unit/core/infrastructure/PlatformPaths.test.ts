import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { PlatformPaths } from '../../../../src/core/infrastructure/PlatformPaths.js';
import { Platform } from '../../../../src/core/infrastructure/Platform.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('PlatformPaths', () => {
  let tempDir: string;
  let originalHome: string | undefined;
  let originalAppData: string | undefined;
  let originalLocalAppData: string | undefined;
  let platform: Platform;

  beforeEach(() => {
    // Create a temporary directory for testing
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openclaw-test-'));
    
    // Mock environment variables
    originalHome = process.env.HOME;
    originalAppData = process.env.APPDATA;
    originalLocalAppData = process.env.LOCALAPPDATA;
    
    process.env.HOME = tempDir;
    process.env.APPDATA = path.join(tempDir, 'AppData', 'Roaming');
    process.env.LOCALAPPDATA = path.join(tempDir, 'AppData', 'Local');
    
    platform = new Platform();
  });

  afterEach(() => {
    // Restore original environment
    if (originalHome) {
      process.env.HOME = originalHome;
    } else {
      delete process.env.HOME;
    }
    
    if (originalAppData) {
      process.env.APPDATA = originalAppData;
    } else {
      delete process.env.APPDATA;
    }
    
    if (originalLocalAppData) {
      process.env.LOCALAPPDATA = originalLocalAppData;
    } else {
      delete process.env.LOCALAPPDATA;
    }
    
    // Clean up temp directory
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('Path Generation - Linux', () => {
    beforeEach(() => {
      // Mock Linux platform
      Object.defineProperty(process, 'platform', {
        value: 'linux',
        configurable: true
      });
      platform = new Platform();
    });

    it('should return XDG config directory on Linux', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const configDir = paths.getConfigDir();
      
      expect(configDir).toBe(path.join(tempDir, '.config', 'openclaw-lite'));
    });

    it('should return XDG data directory on Linux', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const dataDir = paths.getDataDir();
      
      expect(dataDir).toBe(path.join(tempDir, '.local', 'share', 'openclaw-lite'));
    });

    it('should return workspace in home directory on Linux', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const workspaceDir = paths.getWorkspaceDir();
      
      expect(workspaceDir).toBe(path.join(tempDir, 'workspace'));
    });

    it('should return cache directory on Linux', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const tempDirPath = paths.getTempDir();
      
      expect(tempDirPath).toBe(path.join(tempDir, '.cache', 'openclaw-lite'));
    });

    it('should return skills directory in data on Linux', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const skillsDir = paths.getSkillsDir();
      
      expect(skillsDir).toBe(path.join(tempDir, '.local', 'share', 'openclaw-lite', 'skills'));
    });

    it('should return logs directory in data on Linux', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const logsDir = paths.getLogsDir();
      
      expect(logsDir).toBe(path.join(tempDir, '.local', 'share', 'openclaw-lite', 'logs'));
    });

    it('should return traces directory in data on Linux', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const tracesDir = paths.getTracesDir();
      
      expect(tracesDir).toBe(path.join(tempDir, '.local', 'share', 'openclaw-lite', 'traces'));
    });
  });

  describe('Path Generation - Windows', () => {
    beforeEach(() => {
      // Mock Windows platform
      Object.defineProperty(process, 'platform', {
        value: 'win32',
        configurable: true
      });
      platform = new Platform();
    });

    it('should return APPDATA config directory on Windows', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const configDir = paths.getConfigDir();
      
      expect(configDir).toBe(path.join(tempDir, 'AppData', 'Roaming', 'openclaw-lite'));
    });

    it('should return LOCALAPPDATA data directory on Windows', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const dataDir = paths.getDataDir();
      
      expect(dataDir).toBe(path.join(tempDir, 'AppData', 'Local', 'openclaw-lite'));
    });

    it('should return Documents/workspace on Windows', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const workspaceDir = paths.getWorkspaceDir();
      
      expect(workspaceDir).toBe(path.join(tempDir, 'Documents', 'workspace'));
    });

    it('should return TEMP directory on Windows', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const tempDirPath = paths.getTempDir();
      
      // Should use TEMP env var
      expect(tempDirPath).toContain('openclaw-lite');
    });
  });

  describe('Path Generation - macOS', () => {
    beforeEach(() => {
      // Mock macOS platform
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        configurable: true
      });
      platform = new Platform();
    });

    it('should return Library/Application Support for config on macOS', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const configDir = paths.getConfigDir();
      
      expect(configDir).toBe(path.join(tempDir, 'Library', 'Application Support', 'openclaw-lite'));
    });

    it('should return Library/Application Support for data on macOS', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const dataDir = paths.getDataDir();
      
      expect(dataDir).toBe(path.join(tempDir, 'Library', 'Application Support', 'openclaw-lite'));
    });

    it('should return workspace in home directory on macOS', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const workspaceDir = paths.getWorkspaceDir();
      
      expect(workspaceDir).toBe(path.join(tempDir, 'workspace'));
    });

    it('should return Library/Caches for temp on macOS', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const tempDirPath = paths.getTempDir();
      
      expect(tempDirPath).toBe(path.join(tempDir, 'Library', 'Caches', 'openclaw-lite'));
    });
  });

  describe('Directory Creation', () => {
    it('should create all directories when they do not exist', async () => {
      const paths = new PlatformPaths(platform, tempDir);
      
      // Ensure directories don't exist yet
      expect(fs.existsSync(paths.getConfigDir())).toBe(false);
      
      await paths.ensureDirectories();

      // Verify all directories were created
      expect(fs.existsSync(paths.getConfigDir())).toBe(true);
      expect(fs.existsSync(paths.getDataDir())).toBe(true);
      expect(fs.existsSync(paths.getWorkspaceDir())).toBe(true);
      expect(fs.existsSync(paths.getSkillsDir())).toBe(true);
      expect(fs.existsSync(paths.getTempDir())).toBe(true);
      expect(fs.existsSync(paths.getLogsDir())).toBe(true);
      expect(fs.existsSync(paths.getTracesDir())).toBe(true);

      // Verify they are directories
      expect(fs.statSync(paths.getConfigDir()).isDirectory()).toBe(true);
      expect(fs.statSync(paths.getDataDir()).isDirectory()).toBe(true);
      expect(fs.statSync(paths.getWorkspaceDir()).isDirectory()).toBe(true);
      expect(fs.statSync(paths.getSkillsDir()).isDirectory()).toBe(true);
      expect(fs.statSync(paths.getTempDir()).isDirectory()).toBe(true);
      expect(fs.statSync(paths.getLogsDir()).isDirectory()).toBe(true);
      expect(fs.statSync(paths.getTracesDir()).isDirectory()).toBe(true);
    });

    it('should be idempotent (calling twice does not fail)', async () => {
      const paths = new PlatformPaths(platform, tempDir);

      // Create directories first time
      await paths.ensureDirectories();
      expect(fs.existsSync(paths.getConfigDir())).toBe(true);

      // Create directories second time (should not fail)
      await expect(paths.ensureDirectories()).resolves.not.toThrow();
      
      // Verify directories still exist
      expect(fs.existsSync(paths.getConfigDir())).toBe(true);
      expect(fs.existsSync(paths.getDataDir())).toBe(true);
      expect(fs.existsSync(paths.getWorkspaceDir())).toBe(true);
    });

    it('should create parent directories recursively', async () => {
      const paths = new PlatformPaths(platform, tempDir);

      // Ensure parent (config dir) doesn't exist
      expect(fs.existsSync(paths.getConfigDir())).toBe(false);

      // Create all directories (including nested ones)
      await paths.ensureDirectories();

      // Verify nested directories were created
      expect(fs.existsSync(paths.getDataDir())).toBe(true);
      expect(fs.existsSync(paths.getSkillsDir())).toBe(true);
      expect(fs.existsSync(paths.getLogsDir())).toBe(true);
      expect(fs.existsSync(paths.getTracesDir())).toBe(true);
    });
  });

  describe('Cross-Platform Compatibility', () => {
    it('should return absolute paths on all platforms', () => {
      const paths = new PlatformPaths(platform, tempDir);

      expect(path.isAbsolute(paths.getConfigDir())).toBe(true);
      expect(path.isAbsolute(paths.getDataDir())).toBe(true);
      expect(path.isAbsolute(paths.getWorkspaceDir())).toBe(true);
      expect(path.isAbsolute(paths.getSkillsDir())).toBe(true);
      expect(path.isAbsolute(paths.getTempDir())).toBe(true);
      expect(path.isAbsolute(paths.getLogsDir())).toBe(true);
      expect(path.isAbsolute(paths.getTracesDir())).toBe(true);
    });

    it('should use platform-appropriate path separators', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const dataDir = paths.getDataDir();

      // Path should use platform-appropriate separator
      const expectedSeparator = path.sep;
      const parts = dataDir.split(expectedSeparator);
      expect(parts.length).toBeGreaterThan(1);
    });
  });
});
