import { describe, it, expect, beforeEach } from '@jest/globals';
import { Platform } from '../../../../src/core/infrastructure/Platform.js';

describe('Platform', () => {
  let platform: Platform;

  beforeEach(() => {
    platform = new Platform();
  });

  describe('Operating System Detection', () => {
    it('should detect Windows correctly', () => {
      const originalPlatform = process.platform;
      
      // Mock Windows
      Object.defineProperty(process, 'platform', {
        value: 'win32',
        configurable: true
      });

      platform = new Platform();
      expect(platform.isWindows()).toBe(true);
      expect(platform.isLinux()).toBe(false);
      expect(platform.isMac()).toBe(false);
      expect(platform.getOS()).toBe('windows');

      // Restore
      Object.defineProperty(process, 'platform', {
        value: originalPlatform,
        configurable: true
      });
    });

    it('should detect Linux correctly', () => {
      const originalPlatform = process.platform;
      
      // Mock Linux
      Object.defineProperty(process, 'platform', {
        value: 'linux',
        configurable: true
      });

      platform = new Platform();
      expect(platform.isWindows()).toBe(false);
      expect(platform.isLinux()).toBe(true);
      expect(platform.isMac()).toBe(false);
      expect(platform.getOS()).toBe('linux');

      // Restore
      Object.defineProperty(process, 'platform', {
        value: originalPlatform,
        configurable: true
      });
    });

    it('should detect macOS correctly', () => {
      const originalPlatform = process.platform;
      
      // Mock macOS
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        configurable: true
      });

      platform = new Platform();
      expect(platform.isWindows()).toBe(false);
      expect(platform.isLinux()).toBe(false);
      expect(platform.isMac()).toBe(true);
      expect(platform.getOS()).toBe('mac');

      // Restore
      Object.defineProperty(process, 'platform', {
        value: originalPlatform,
        configurable: true
      });
    });

    it('should return unknown for unsupported platform', () => {
      const originalPlatform = process.platform;
      
      // Mock unsupported platform
      Object.defineProperty(process, 'platform', {
        value: 'freebsd',
        configurable: true
      });

      platform = new Platform();
      expect(platform.isWindows()).toBe(false);
      expect(platform.isLinux()).toBe(false);
      expect(platform.isMac()).toBe(false);
      expect(platform.getOS()).toBe('unknown');

      // Restore
      Object.defineProperty(process, 'platform', {
        value: originalPlatform,
        configurable: true
      });
    });
  });

  describe('Platform-specific Configuration', () => {
    it('should return correct path separator for Windows', () => {
      const originalPlatform = process.platform;
      
      Object.defineProperty(process, 'platform', {
        value: 'win32',
        configurable: true
      });

      platform = new Platform();
      expect(platform.getPathSeparator()).toBe(';');

      Object.defineProperty(process, 'platform', {
        value: originalPlatform,
        configurable: true
      });
    });

    it('should return correct path separator for Linux', () => {
      const originalPlatform = process.platform;
      
      Object.defineProperty(process, 'platform', {
        value: 'linux',
        configurable: true
      });

      platform = new Platform();
      expect(platform.getPathSeparator()).toBe(':');

      Object.defineProperty(process, 'platform', {
        value: originalPlatform,
        configurable: true
      });
    });

    it('should return correct shell for Windows', () => {
      const originalPlatform = process.platform;
      
      Object.defineProperty(process, 'platform', {
        value: 'win32',
        configurable: true
      });

      platform = new Platform();
      expect(platform.getShell()).toBe('cmd.exe');

      Object.defineProperty(process, 'platform', {
        value: originalPlatform,
        configurable: true
      });
    });

    it('should return correct shell for Linux/macOS', () => {
      const originalPlatform = process.platform;
      
      // Test Linux
      Object.defineProperty(process, 'platform', {
        value: 'linux',
        configurable: true
      });

      platform = new Platform();
      expect(platform.getShell()).toBe('/bin/bash');

      // Test macOS
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        configurable: true
      });

      platform = new Platform();
      expect(platform.getShell()).toBe('/bin/bash');

      Object.defineProperty(process, 'platform', {
        value: originalPlatform,
        configurable: true
      });
    });
  });

  describe('Real Platform Detection', () => {
    it('should detect actual platform', () => {
      // This test runs on the actual platform
      const os = platform.getOS();
      expect(['windows', 'linux', 'mac', 'unknown']).toContain(os);
      
      // Verify at least one detection method returns true
      const detectedSomething = platform.isWindows() || platform.isLinux() || platform.isMac();
      expect(detectedSomething || os === 'unknown').toBe(true);
    });

    it('should return valid path separator', () => {
      const separator = platform.getPathSeparator();
      expect([';', ':']).toContain(separator);
    });

    it('should return valid shell', () => {
      const shell = platform.getShell();
      expect(shell).toBeTruthy();
      expect(typeof shell).toBe('string');
    });
  });
});
