import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { PlatformPaths } from '../../../../src/core/infrastructure/PlatformPaths.js';
import { Platform } from '../../../../src/core/infrastructure/Platform.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('PlatformPaths', () => {
  let tempDir: string;
  let platform: Platform;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openclaw-test-'));
    platform = new Platform();
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('Path Generation', () => {
    it('should root everything under {root}/.claw/ with subdirectories', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const clawDir = path.join(tempDir, '.claw');

      expect(paths.getConfigDir()).toBe(path.join(clawDir, 'config'));
      expect(paths.getDataDir()).toBe(path.join(clawDir, 'data'));
    });

    it('should return workspace as the root directory itself', () => {
      const paths = new PlatformPaths(platform, tempDir);
      expect(paths.getWorkspaceDir()).toBe(tempDir);
    });

    it('should nest subdirectories under .claw/', () => {
      const paths = new PlatformPaths(platform, tempDir);
      const clawDir = path.join(tempDir, '.claw');

      expect(paths.getSkillsDir()).toBe(path.join(clawDir, 'skills'));
      expect(paths.getTempDir()).toBe(path.join(clawDir, 'tmp'));
      expect(paths.getLogsDir()).toBe(path.join(clawDir, 'logs'));
      expect(paths.getTracesDir()).toBe(path.join(clawDir, 'traces'));
      expect(paths.getSessionsDir()).toBe(path.join(clawDir, 'sessions'));
    });

    it('should default to process.cwd() when no customRoot given', () => {
      const paths = new PlatformPaths(platform);
      expect(paths.getConfigDir()).toBe(path.join(process.cwd(), '.claw', 'config'));
    });

    it('should return absolute paths', () => {
      const paths = new PlatformPaths(platform, tempDir);

      expect(path.isAbsolute(paths.getConfigDir())).toBe(true);
      expect(path.isAbsolute(paths.getDataDir())).toBe(true);
      expect(path.isAbsolute(paths.getWorkspaceDir())).toBe(true);
      expect(path.isAbsolute(paths.getSkillsDir())).toBe(true);
      expect(path.isAbsolute(paths.getTempDir())).toBe(true);
      expect(path.isAbsolute(paths.getLogsDir())).toBe(true);
      expect(path.isAbsolute(paths.getTracesDir())).toBe(true);
    });
  });

  describe('Directory Creation', () => {
    it('should create all directories when they do not exist', async () => {
      const paths = new PlatformPaths(platform, tempDir);
      
      expect(fs.existsSync(paths.getConfigDir())).toBe(false);
      
      await paths.ensureDirectories();

      expect(fs.existsSync(paths.getConfigDir())).toBe(true);
      expect(fs.existsSync(paths.getDataDir())).toBe(true);
      expect(fs.existsSync(paths.getSkillsDir())).toBe(true);
      expect(fs.existsSync(paths.getTempDir())).toBe(true);
      expect(fs.existsSync(paths.getLogsDir())).toBe(true);
      expect(fs.existsSync(paths.getTracesDir())).toBe(true);
      expect(fs.existsSync(paths.getSessionsDir())).toBe(true);
    });

    it('should be idempotent', async () => {
      const paths = new PlatformPaths(platform, tempDir);
      await paths.ensureDirectories();
      await expect(paths.ensureDirectories()).resolves.not.toThrow();
      expect(fs.existsSync(paths.getConfigDir())).toBe(true);
    });
  });
});
