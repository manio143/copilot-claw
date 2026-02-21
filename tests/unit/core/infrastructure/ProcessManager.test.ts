import { describe, it, expect, beforeEach } from '@jest/globals';
import { ProcessManager } from '../../../../src/core/infrastructure/ProcessManager.js';
import { Platform } from '../../../../src/core/infrastructure/Platform.js';
import { ConsoleLogger, LogLevel } from '../../../../src/core/infrastructure/ConsoleLogger.js';
import { createMockTracer } from '../../../helpers/mockDependencies.js';
import { ChildProcess } from 'child_process';

describe('ProcessManager', () => {
  let processManager: ProcessManager;
  let platform: Platform;
  let logger: ConsoleLogger;
  let mockTracer: ReturnType<typeof createMockTracer>;

  beforeEach(() => {
    platform = new Platform();
    logger = new ConsoleLogger(LogLevel.ERROR);
    mockTracer = createMockTracer();
    processManager = new ProcessManager(platform, logger, mockTracer);
  });

  describe('spawn', () => {
    it('should spawn a process successfully', async () => {
      const child = await processManager.spawn('node', ['--version']);
      
      expect(child).toBeDefined();
      expect(child.pid).toBeGreaterThan(0);
      
      // Clean up
      child.kill();
    });

    it('should spawn process with stdio pipes by default', async () => {
      const child = await processManager.spawn('node', ['--version']);
      
      expect(child.stdin).toBeDefined();
      expect(child.stdout).toBeDefined();
      expect(child.stderr).toBeDefined();
      
      child.kill();
    });

    it('should spawn process with custom options', async () => {
      const child = await processManager.spawn('node', ['--version'], {
        stdio: 'pipe',
        env: { ...process.env, TEST_VAR: 'test' }
      });
      
      expect(child).toBeDefined();
      
      // Consume stdout/stderr to prevent pipe buffer from filling and causing deadlock
      child.stdout?.resume();
      child.stderr?.resume();
      
      // Wait for process to exit
      await new Promise<void>((resolve) => {
        child.on('exit', () => resolve());
      });
    }, 10000); // 10 second timeout for process spawning

    it('should capture stdout from spawned process', async () => {
      const child = await processManager.spawn('node', ['--version']);
      
      let output = '';
      child.stdout?.on('data', (data) => {
        output += data.toString();
      });

      await new Promise<void>((resolve) => {
        child.on('exit', () => {
          expect(output).toContain('v');
          expect(output.trim().length).toBeGreaterThan(0);
          resolve();
        });
      });
    }, 10000); // 10 second timeout for process spawning

    it('should handle spawn errors gracefully', async () => {
      // Try to spawn a non-existent command
      const child = await processManager.spawn('this-command-does-not-exist-xyz', []);
      
      child.on('error', (error) => {
        expect(error).toBeDefined();
      });

      // Clean up if somehow it succeeded
      setTimeout(() => {
        try {
          child.kill();
        } catch {}
      }, 100);
    });
  });

  describe('getShell', () => {
    it('should return cmd.exe on Windows', async () => {
      const originalPlatform = process.platform;
      
      Object.defineProperty(process, 'platform', {
        value: 'win32',
        configurable: true
      });

      const winPlatform = new Platform();
      const winLogger = new ConsoleLogger(LogLevel.ERROR);
      const winTracer = createMockTracer();
      const winProcessManager = new ProcessManager(winPlatform, winLogger, winTracer);
      
      expect(winProcessManager.getShell()).toBe('cmd.exe');

      Object.defineProperty(process, 'platform', {
        value: originalPlatform,
        configurable: true
      });
    });

    it('should return /bin/bash on Linux', async () => {
      const originalPlatform = process.platform;
      
      Object.defineProperty(process, 'platform', {
        value: 'linux',
        configurable: true
      });

      const linuxPlatform = new Platform();
      const linuxLogger = new ConsoleLogger(LogLevel.ERROR);
      const linuxTracer = createMockTracer();
      const linuxProcessManager = new ProcessManager(linuxPlatform, linuxLogger, linuxTracer);
      
      expect(linuxProcessManager.getShell()).toBe('/bin/bash');

      Object.defineProperty(process, 'platform', {
        value: originalPlatform,
        configurable: true
      });
    });
  });

  describe('kill', () => {
    it('should kill a spawned process', async () => {
      // Spawn a long-running process
      const child = await processManager.spawn('node', ['-e', 'setInterval(() => {}, 1000)']);
      const pid = child.pid!;
      
      expect(pid).toBeGreaterThan(0);
      
      // Kill the process
      await processManager.kill(pid);
      
      // Wait a bit for the kill to take effect
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Verify process is dead (this should throw)
      expect(() => process.kill(pid, 0)).toThrow();
    });

    it('should throw error for invalid PID', async () => {
      await expect(processManager.kill(-1)).rejects.toThrow('Invalid PID');
      await expect(processManager.kill(0)).rejects.toThrow('Invalid PID');
      await expect(processManager.kill(1.5)).rejects.toThrow('Invalid PID');
    });
  });

  describe('killGracefully', () => {
    it('should kill process gracefully with SIGTERM first', async () => {
      // Spawn a process that can handle SIGTERM
      const child = await processManager.spawn('node', ['-e', 'setInterval(() => {}, 1000)']);
      const pid = child.pid!;
      
      expect(pid).toBeGreaterThan(0);
      
      // Kill gracefully
      await processManager.killGracefully(pid, 2000);
      
      // Wait a bit
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Verify process is dead
      expect(() => process.kill(pid, 0)).toThrow();
    });

    it('should force kill if process does not exit within timeout', async () => {
      // Spawn a process
      const child = await processManager.spawn('node', ['-e', 'setInterval(() => {}, 1000)']);
      const pid = child.pid!;
      
      // Kill with short timeout (should fallback to force kill)
      await processManager.killGracefully(pid, 100);
      
      // Wait a bit
      await new Promise(resolve => setTimeout(resolve, 200));
      
      // Verify process is dead
      expect(() => process.kill(pid, 0)).toThrow();
    });

    it('should not throw when killing non-existent process', async () => {
      // Try to kill a PID that doesn't exist
      const fakePid = 999999;
      
      // Should not throw (process already gone is success)
      await expect(processManager.killGracefully(fakePid, 1000)).resolves.not.toThrow();
    });

    it('should throw error for invalid PID', async () => {
      await expect(processManager.killGracefully(-1)).rejects.toThrow('Invalid PID');
      await expect(processManager.killGracefully(0)).rejects.toThrow('Invalid PID');
    });
  });

  describe('Cross-Platform Integration', () => {
    it('should work on current platform', async () => {
      // This test verifies the process manager works on the actual platform
      const child = await processManager.spawn('node', ['--version']);
      
      expect(child).toBeDefined();
      expect(child.pid).toBeGreaterThan(0);
      
      child.kill();
    });

    it('should provide platform-appropriate shell', async () => {
      const shell = processManager.getShell();
      
      expect(shell).toBeTruthy();
      expect(typeof shell).toBe('string');
      
      if (platform.isWindows()) {
        expect(shell).toBe('cmd.exe');
      } else {
        expect(shell).toBe('/bin/bash');
      }
    });
  });
});
