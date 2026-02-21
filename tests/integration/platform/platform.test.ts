/**
 * Integration tests for Platform Abstraction Layer
 * 
 * Tests the full cross-platform functionality including:
 * - Platform detection
 * - Path management across Windows/Linux/macOS
 * - Process spawning and lifecycle
 * - Copilot CLI discovery
 * - Directory creation
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { Platform } from '../../../src/core/infrastructure/Platform.js';
import { PlatformPaths } from '../../../src/core/infrastructure/PlatformPaths.js';
import { ProcessManager } from '../../../src/core/infrastructure/ProcessManager.js';
import { CopilotCLI } from '../../../src/core/infrastructure/CopilotCLI.js';
import { ConsoleLogger, LogLevel } from '../../../src/core/infrastructure/ConsoleLogger.js';
import { createMockTracer } from '../../helpers/mockDependencies.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('Platform Abstraction Layer Integration Tests', () => {
  let platform: Platform;
  let tempDir: string;

  beforeEach(() => {
    platform = new Platform();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openclaw-platform-test-'));
  });

  afterEach(() => {
    // Cleanup
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('Platform Detection Integration', () => {
    it('should correctly detect current platform', () => {
      const osType = platform.getOS();
      expect(['windows', 'linux', 'mac', 'unknown']).toContain(osType);
      
      // Verify detection consistency
      if (osType === 'windows') {
        expect(platform.isWindows()).toBe(true);
        expect(platform.getShell()).toBe('cmd.exe');
        expect(platform.getPathSeparator()).toBe(';');
      } else if (osType === 'linux') {
        expect(platform.isLinux()).toBe(true);
        expect(platform.getShell()).toBe('/bin/bash');
        expect(platform.getPathSeparator()).toBe(':');
      } else if (osType === 'mac') {
        expect(platform.isMac()).toBe(true);
        expect(platform.getShell()).toBe('/bin/bash');
        expect(platform.getPathSeparator()).toBe(':');
      }
    });

    it('should provide valid PATH separator for splitting environment variable', () => {
      const separator = platform.getPathSeparator();
      const pathEnv = process.env.PATH || '';
      const paths = pathEnv.split(separator);
      
      expect(paths.length).toBeGreaterThan(0);
      expect(paths[0]).toBeTruthy();
    });
  });

  describe('PlatformPaths Integration', () => {
    it('should create all directories on current platform', async () => {
      const platformPaths = new PlatformPaths(platform, tempDir);
      
      // Create directories
      await platformPaths.ensureDirectories();
      
      // Verify all directories exist
      expect(fs.existsSync(platformPaths.getConfigDir())).toBe(true);
      expect(fs.existsSync(platformPaths.getDataDir())).toBe(true);
      expect(fs.existsSync(platformPaths.getWorkspaceDir())).toBe(true);
      expect(fs.existsSync(platformPaths.getSkillsDir())).toBe(true);
      expect(fs.existsSync(platformPaths.getTempDir())).toBe(true);
      expect(fs.existsSync(platformPaths.getLogsDir())).toBe(true);
      expect(fs.existsSync(platformPaths.getTracesDir())).toBe(true);
    });

    it('should use platform-appropriate directory structure', async () => {
      const platformPaths = new PlatformPaths(platform, tempDir);
      
      const configDir = platformPaths.getConfigDir();
      const dataDir = platformPaths.getDataDir();
      
      // Verify platform-specific paths
      if (platform.isLinux()) {
        expect(configDir).toContain('.config');
        expect(configDir).toContain('openclaw-lite');
        expect(dataDir).toContain('.local/share');
      } else if (platform.isWindows()) {
        // Windows uses AppData
        expect(configDir).toContain('openclaw-lite');
        expect(dataDir).toContain('openclaw-lite');
      } else if (platform.isMac()) {
        expect(configDir).toContain('Library');
        expect(dataDir).toContain('Library');
      }
    });

    it('should create nested directory structure correctly', async () => {
      const platformPaths = new PlatformPaths(platform, tempDir);
      
      await platformPaths.ensureDirectories();
      
      // Verify nested directories
      const logsDir = platformPaths.getLogsDir();
      const tracesDir = platformPaths.getTracesDir();
      
      expect(fs.statSync(logsDir).isDirectory()).toBe(true);
      expect(fs.statSync(tracesDir).isDirectory()).toBe(true);
    });

    it('should be idempotent - calling ensureDirectories multiple times is safe', async () => {
      const platformPaths = new PlatformPaths(platform, tempDir);
      
      // Call multiple times
      await platformPaths.ensureDirectories();
      await platformPaths.ensureDirectories();
      await platformPaths.ensureDirectories();
      
      // Should still work
      expect(fs.existsSync(platformPaths.getConfigDir())).toBe(true);
    });
  });

  describe('ProcessManager Integration', () => {
    let processManager: ProcessManager;
    let logger: ConsoleLogger;
    let mockTracer: ReturnType<typeof createMockTracer>;

    beforeEach(() => {
      logger = new ConsoleLogger(LogLevel.ERROR);
      mockTracer = createMockTracer();
      processManager = new ProcessManager(platform, logger, mockTracer);
    });

    it('should spawn and kill a real process', async () => {
      // Spawn a long-running process
      const child = await processManager.spawn('node', ['-e', 'setInterval(() => {}, 1000)']);
      const pid = child.pid!;
      
      expect(pid).toBeGreaterThan(0);
      
      // Give it a moment to start
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Kill it
      await processManager.kill(pid);
      
      // Wait for kill to take effect
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Verify it's dead
      expect(() => process.kill(pid, 0)).toThrow();
    });

    it('should capture output from spawned process', async () => {
      const child = await processManager.spawn('node', ['--version']);
      
      let output = '';
      child.stdout?.on('data', (data) => {
        output += data.toString();
      });

      await new Promise<void>((resolve) => {
        child.on('exit', (code: number | null) => {
          expect(code).toBe(0);
          expect(output).toContain('v');
          expect(output.trim().length).toBeGreaterThan(0);
          resolve();
        });
      });
    });

    it('should handle process lifecycle gracefully', async () => {
      const child = await processManager.spawn('node', ['-e', 'setTimeout(() => {}, 2000)']);
      const pid = child.pid!;
      
      // Kill gracefully
      await processManager.killGracefully(pid, 1000);
      
      // Wait a bit
      await new Promise(resolve => setTimeout(resolve, 200));
      
      // Verify it's dead
      expect(() => process.kill(pid, 0)).toThrow();
    });

    it('should use correct shell for platform', () => {
      const shell = processManager.getShell();
      
      if (platform.isWindows()) {
        expect(shell).toBe('cmd.exe');
      } else {
        expect(shell).toBe('/bin/bash');
      }
    });
  });

  describe('CopilotCLI Integration', () => {
    let copilotCLI: CopilotCLI;

    beforeEach(() => {
      copilotCLI = new CopilotCLI(platform);
    });

    it('should use correct binary name for platform', () => {
      const binaryName = copilotCLI.getBinaryName();
      
      if (platform.isWindows()) {
        expect(binaryName).toBe('copilot-cli.exe');
      } else {
        expect(binaryName).toBe('copilot-cli');
      }
    });

    it('should search for CLI in PATH', () => {
      // This test will fail if copilot-cli is not installed, which is expected
      try {
        const cliPath = copilotCLI.findCLI();
        expect(cliPath).toBeTruthy();
        expect(fs.existsSync(cliPath)).toBe(true);
      } catch (error) {
        // CLI not installed, that's okay for this test
        expect(error).toBeInstanceOf(Error);
        if (error instanceof Error) {
          expect(error.message).toContain('Copilot CLI not found');
        }
      }
    });

    it('should verify CLI if installed', async () => {
      try {
        const status = await copilotCLI.verify();
        
        // If we get here, CLI is installed
        expect(status.version).toBeTruthy();
        expect(typeof status.authenticated).toBe('boolean');
        expect(status.path).toBeTruthy();
      } catch (error) {
        // CLI not installed, skip verification
        expect(error).toBeInstanceOf(Error);
      }
    });
  });

  describe('End-to-End Platform Workflow', () => {
    it('should initialize complete platform infrastructure', async () => {
      // Step 1: Platform detection
      const detectedOS = platform.getOS();
      expect(['windows', 'linux', 'mac', 'unknown']).toContain(detectedOS);
      
      // Step 2: Create platform paths
      const platformPaths = new PlatformPaths(platform, tempDir);
      await platformPaths.ensureDirectories();
      
      // Step 3: Verify directories exist
      expect(fs.existsSync(platformPaths.getConfigDir())).toBe(true);
      expect(fs.existsSync(platformPaths.getLogsDir())).toBe(true);
      
      // Step 4: Process management works
      const logger = new ConsoleLogger(LogLevel.ERROR);
      const mockTracer = createMockTracer();
      const processManager = new ProcessManager(platform, logger, mockTracer);
      const child = await processManager.spawn('node', ['--version']);
      expect(child.pid).toBeGreaterThan(0);
      child.kill();
      
      // Step 5: CLI discovery attempts (may fail if not installed)
      const copilotCLI = new CopilotCLI(platform);
      const binaryName = copilotCLI.getBinaryName();
      expect(binaryName).toBeTruthy();
    });

    it('should handle platform-specific configuration', () => {
      // Verify platform detection
      const os = platform.getOS();
      
      // Verify platform-specific values
      const shell = platform.getShell();
      const separator = platform.getPathSeparator();
      
      // Verify consistency
      if (os === 'windows') {
        expect(shell).toBe('cmd.exe');
        expect(separator).toBe(';');
      } else {
        expect(shell).toBe('/bin/bash');
        expect(separator).toBe(':');
      }
    });
  });

  describe('Cross-Platform File Operations', () => {
    it('should handle file paths correctly on current platform', async () => {
      const platformPaths = new PlatformPaths(platform, tempDir);
      await platformPaths.ensureDirectories();
      
      // Create a test file
      const testFilePath = path.join(platformPaths.getDataDir(), 'test.txt');
      fs.writeFileSync(testFilePath, 'test content');
      
      // Verify file exists
      expect(fs.existsSync(testFilePath)).toBe(true);
      
      // Read file back
      const content = fs.readFileSync(testFilePath, 'utf-8');
      expect(content).toBe('test content');
      
      // Cleanup
      fs.unlinkSync(testFilePath);
    });

    it('should use correct path separators in generated paths', async () => {
      const platformPaths = new PlatformPaths(platform, tempDir);
      const dataDir = platformPaths.getDataDir();
      
      // Verify path uses correct separator
      const expectedSeparator = path.sep;
      expect(dataDir).toContain(expectedSeparator);
      
      // Verify no mixed separators
      if (expectedSeparator === '\\') {
        // Windows - should not have forward slashes
        const forwardSlashCount = (dataDir.match(/\//g) || []).length;
        expect(forwardSlashCount).toBe(0);
      }
    });
  });
});
