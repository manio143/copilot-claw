/**
 * Windows-specific path handling tests
 * 
 * Tests Windows path edge cases using path.win32 API to simulate Windows behavior.
 * Ensures cross-platform path handling is robust.
 * 
 * Test scenarios:
 * - Windows absolute paths (C:\Users\...)
 * - UNC network paths (\\server\share\...)
 * - Mixed separators (C:/Users\Documents\file.txt)
 * - Relative paths (..\folder\file.txt)
 * - Drive letters (case insensitivity)
 * - Long paths (260+ chars, \\?\C:\...)
 */

import { describe, it, expect, beforeEach } from '@jest/globals';
import { PlatformPaths } from '../../../../src/core/infrastructure/PlatformPaths.js';
import { Platform } from '../../../../src/core/infrastructure/Platform.js';
import * as path from 'path';

describe('PlatformPaths - Windows Compatibility', () => {
  let mockPlatform: Platform;
  
  beforeEach(() => {
    mockPlatform = new Platform();
  });

  describe('Windows Absolute Paths', () => {
    it('should handle standard Windows absolute paths', () => {
      // Test that path.join handles Windows paths correctly
      const basePath = 'C:\\Users\\TestUser';
      const subPath = 'AppData\\Local\\openclaw-lite';
      
      // path.win32.join simulates Windows behavior
      const result = path.win32.join(basePath, subPath);
      
      expect(result).toBe('C:\\Users\\TestUser\\AppData\\Local\\openclaw-lite');
    });

    it('should normalize mixed separators in Windows paths', () => {
      // Real-world scenario: copy-paste from Unix to Windows
      const mixedPath = 'C:/Users/TestUser\\Documents/openclaw-lite';
      
      // path.win32.normalize handles mixed separators
      const normalized = path.win32.normalize(mixedPath);
      
      expect(normalized).toBe('C:\\Users\\TestUser\\Documents\\openclaw-lite');
    });

    it('should handle Windows paths with forward slashes', () => {
      // Many Windows APIs accept forward slashes
      const forwardSlashPath = 'C:/Users/TestUser/Documents';
      const subPath = 'workspace';
      
      const result = path.win32.join(forwardSlashPath, subPath);
      
      // Result uses backslashes (Windows native)
      expect(result).toBe('C:\\Users\\TestUser\\Documents\\workspace');
    });

    it('should handle uppercase and lowercase drive letters', () => {
      const lowerPath = path.win32.join('c:\\Users', 'TestUser');
      const upperPath = path.win32.join('C:\\Users', 'TestUser');
      
      // Both are valid, path.join preserves the drive letter case
      expect(lowerPath).toContain('TestUser');
      expect(upperPath).toContain('TestUser');
      
      // On Windows, paths are case-insensitive (c:\ === C:\)
      // path.win32.normalize preserves case but treats them as equal
      expect(path.win32.normalize(lowerPath)).toContain('Users\\TestUser');
      expect(path.win32.normalize(upperPath)).toContain('Users\\TestUser');
    });
  });

  describe('UNC Network Paths', () => {
    it('should handle UNC paths (\\\\server\\share)', () => {
      const uncPath = '\\\\server\\share\\folder';
      const subPath = 'file.txt';
      
      const result = path.win32.join(uncPath, subPath);
      
      expect(result).toBe('\\\\server\\share\\folder\\file.txt');
    });

    it('should normalize UNC paths with mixed separators', () => {
      const uncPath = '//server/share/folder';
      
      // path.win32.normalize converts to backslashes
      const normalized = path.win32.normalize(uncPath);
      
      // Leading slashes preserved for UNC, but using backslashes
      expect(normalized).toMatch(/^[\\\/]{2}server[\\\/]share[\\\/]folder$/);
    });

    it('should handle UNC paths with trailing slashes', () => {
      const uncPath = '\\\\server\\share\\';
      const subPath = 'folder\\file.txt';
      
      const result = path.win32.join(uncPath, subPath);
      
      expect(result).toBe('\\\\server\\share\\folder\\file.txt');
    });
  });

  describe('Relative Paths', () => {
    it('should handle Windows relative paths with ..', () => {
      const basePath = 'C:\\Users\\TestUser\\Documents';
      const relativePath = '..\\Downloads\\file.txt';
      
      const result = path.win32.join(basePath, relativePath);
      
      expect(result).toBe('C:\\Users\\TestUser\\Downloads\\file.txt');
    });

    it('should handle multiple parent directory references', () => {
      const basePath = 'C:\\Users\\TestUser\\Documents\\Work\\Project';
      const relativePath = '..\\..\\..\\Downloads';
      
      const result = path.win32.join(basePath, relativePath);
      
      expect(result).toBe('C:\\Users\\TestUser\\Downloads');
    });

    it('should handle current directory references', () => {
      const basePath = 'C:\\Users\\TestUser';
      const relativePath = '.\\Documents\\.\\file.txt';
      
      const result = path.win32.normalize(path.win32.join(basePath, relativePath));
      
      expect(result).toBe('C:\\Users\\TestUser\\Documents\\file.txt');
    });
  });

  describe('Long Paths (260+ characters)', () => {
    it('should handle long Windows paths', () => {
      // Windows MAX_PATH is typically 260 characters
      // Long path prefix: \\?\C:\...
      const longPathPrefix = '\\\\?\\C:\\';
      const longPath = 'Users\\TestUser\\VeryLongFolderName'.repeat(10);
      
      const result = path.win32.join(longPathPrefix, longPath);
      
      // Should preserve long path prefix
      expect(result.startsWith('\\\\?\\')).toBe(true);
      expect(result.length).toBeGreaterThan(260);
    });

    it('should handle extended-length UNC paths', () => {
      // Extended-length UNC: \\?\UNC\server\share\...
      const extendedUNC = '\\\\?\\UNC\\server\\share';
      const subPath = 'folder\\file.txt';
      
      const result = path.win32.join(extendedUNC, subPath);
      
      expect(result).toContain('UNC\\server\\share\\folder\\file.txt');
    });

    it('should normalize very long paths correctly', () => {
      const basePath = 'C:\\Users\\TestUser';
      const deepPath = Array(50).fill('folder').join('\\');
      
      const result = path.win32.join(basePath, deepPath);
      
      // Should handle deep nesting without issues
      expect(result).toContain('TestUser');
      expect(result.split('\\').length).toBeGreaterThan(50);
    });
  });

  describe('Path Resolution', () => {
    it('should resolve absolute Windows paths', () => {
      const paths = [
        'C:\\Users',
        'TestUser',
        'Documents\\workspace'
      ];
      
      // path.win32.resolve simulates Windows resolution
      const result = path.win32.resolve(...paths);
      
      // Should produce absolute path
      expect(result).toMatch(/^[A-Z]:\\/);
      expect(result).toContain('workspace');
    });

    it('should handle path.resolve with mixed absolute and relative', () => {
      const result = path.win32.resolve(
        'C:\\Users\\TestUser',
        '..\\..\\Windows',
        'System32'
      );
      
      // Should resolve relative paths correctly
      expect(result).toBe('C:\\Windows\\System32');
    });

    it('should handle path.resolve with no absolute path', () => {
      // When no absolute path given, uses current working directory
      // In tests, we just verify it doesn't throw
      const result = path.win32.resolve('folder', 'subfolder');
      
      expect(result).toContain('subfolder');
    });
  });

  describe('Path Parsing and Formatting', () => {
    it('should parse Windows path components correctly', () => {
      const windowsPath = 'C:\\Users\\TestUser\\Documents\\file.txt';
      
      const parsed = path.win32.parse(windowsPath);
      
      expect(parsed.root).toBe('C:\\');
      expect(parsed.dir).toBe('C:\\Users\\TestUser\\Documents');
      expect(parsed.base).toBe('file.txt');
      expect(parsed.name).toBe('file');
      expect(parsed.ext).toBe('.txt');
    });

    it('should format Windows path from components', () => {
      const pathObj = {
        root: 'C:\\',
        dir: 'C:\\Users\\TestUser',
        base: 'file.txt',
        name: 'file',
        ext: '.txt'
      };
      
      const formatted = path.win32.format(pathObj);
      
      expect(formatted).toBe('C:\\Users\\TestUser\\file.txt');
    });

    it('should parse UNC path components', () => {
      const uncPath = '\\\\server\\share\\folder\\file.txt';
      
      const parsed = path.win32.parse(uncPath);
      
      expect(parsed.root).toBe('\\\\server\\share\\');
      expect(parsed.base).toBe('file.txt');
    });
  });

  describe('PlatformPaths Windows Integration', () => {
    it('should generate Windows paths when platform is Windows', () => {
      // Mock Windows platform
      const windowsPlatform = {
        isWindows: () => true,
        isMac: () => false,
        isLinux: () => false,
      } as Platform;

      const homeDir = 'C:\\Users\\TestUser';
      const platformPaths = new PlatformPaths(windowsPlatform, homeDir);

      // Test getConfigDir (should use APPDATA or fallback to homeDir)
      const configDir = platformPaths.getConfigDir();
      
      // Should contain Windows path separators
      expect(configDir).toMatch(/[\\\/]/);
      expect(configDir).toContain('openclaw-lite');
    });

    it('should handle Windows environment variables in paths', () => {
      const windowsPlatform = {
        isWindows: () => true,
        isMac: () => false,
        isLinux: () => false,
      } as Platform;

      // Set mock environment variables
      const originalAppData = process.env.APPDATA;
      const originalLocalAppData = process.env.LOCALAPPDATA;
      
      process.env.APPDATA = 'C:\\Users\\TestUser\\AppData\\Roaming';
      process.env.LOCALAPPDATA = 'C:\\Users\\TestUser\\AppData\\Local';

      try {
        const homeDir = 'C:\\Users\\TestUser';
        const platformPaths = new PlatformPaths(windowsPlatform, homeDir);

        const configDir = platformPaths.getConfigDir();
        const dataDir = platformPaths.getDataDir();

        // Should use environment variables
        expect(configDir).toContain('AppData\\Roaming');
        expect(dataDir).toContain('AppData\\Local');
      } finally {
        // Restore environment variables
        if (originalAppData !== undefined) {
          process.env.APPDATA = originalAppData;
        } else {
          delete process.env.APPDATA;
        }
        if (originalLocalAppData !== undefined) {
          process.env.LOCALAPPDATA = originalLocalAppData;
        } else {
          delete process.env.LOCALAPPDATA;
        }
      }
    });

    it('should handle Windows Documents folder correctly', () => {
      const windowsPlatform = {
        isWindows: () => true,
        isMac: () => false,
        isLinux: () => false,
      } as Platform;

      const homeDir = 'C:\\Users\\TestUser';
      const platformPaths = new PlatformPaths(windowsPlatform, homeDir);

      const workspaceDir = platformPaths.getWorkspaceDir();

      // On Windows, workspace should be in Documents
      expect(workspaceDir).toContain('Documents');
      expect(workspaceDir).toContain('workspace');
      expect(workspaceDir).toMatch(/^C:[\\\/]/);
    });
  });

  describe('Edge Cases and Error Handling', () => {
    it('should handle empty path components', () => {
      const result = path.win32.join('C:\\Users', '', 'TestUser', '', 'Documents');
      
      // Empty components should be ignored
      expect(result).toBe('C:\\Users\\TestUser\\Documents');
    });

    it('should handle paths with trailing separators', () => {
      const result1 = path.win32.join('C:\\Users\\', 'TestUser');
      const result2 = path.win32.join('C:\\Users', 'TestUser');
      
      // Both should produce same result
      expect(result1).toBe(result2);
      expect(result1).toBe('C:\\Users\\TestUser');
    });

    it('should handle paths with special characters', () => {
      const pathWithSpaces = 'C:\\Program Files\\OpenClaw Lite';
      const subPath = 'config files';
      
      const result = path.win32.join(pathWithSpaces, subPath);
      
      expect(result).toBe('C:\\Program Files\\OpenClaw Lite\\config files');
    });

    it('should handle paths with dots in directory names', () => {
      const result = path.win32.join('C:\\Users', 'test.user', 'folder.name', 'file.txt');
      
      expect(result).toBe('C:\\Users\\test.user\\folder.name\\file.txt');
    });

    it('should distinguish between path.sep on different platforms', () => {
      // Verify that path.sep is platform-specific
      expect(path.posix.sep).toBe('/');
      expect(path.win32.sep).toBe('\\');
      
      // Our code should use path.sep (platform-aware)
      // In tests on Unix, path.sep will be '/'
      // On Windows, path.sep will be '\\'
      expect(path.sep).toMatch(/[\\\/]/);
    });
  });

  describe('Cross-Platform Path Utilities', () => {
    it('should convert posix paths to Windows paths', () => {
      const posixPath = '/home/user/documents/file.txt';
      
      // Can't directly convert, but can demonstrate path handling
      const windowsStyle = posixPath.split('/').join('\\');
      
      expect(windowsStyle).toBe('\\home\\user\\documents\\file.txt');
    });

    it('should handle path.normalize on Windows paths', () => {
      const messyPath = 'C:\\Users\\..\\Users\\TestUser\\.\\Documents\\..\\Documents\\file.txt';
      
      const normalized = path.win32.normalize(messyPath);
      
      expect(normalized).toBe('C:\\Users\\TestUser\\Documents\\file.txt');
    });

    it('should handle path.relative on Windows paths', () => {
      const from = 'C:\\Users\\TestUser\\Documents';
      const to = 'C:\\Users\\TestUser\\Downloads\\file.txt';
      
      const relative = path.win32.relative(from, to);
      
      expect(relative).toBe('..\\Downloads\\file.txt');
    });

    it('should handle path.dirname correctly', () => {
      const filePath = 'C:\\Users\\TestUser\\Documents\\file.txt';
      
      const dirname = path.win32.dirname(filePath);
      
      expect(dirname).toBe('C:\\Users\\TestUser\\Documents');
    });

    it('should handle path.basename correctly', () => {
      const filePath = 'C:\\Users\\TestUser\\Documents\\file.txt';
      
      const basename = path.win32.basename(filePath);
      
      expect(basename).toBe('file.txt');
    });

    it('should handle path.extname correctly', () => {
      const filePath = 'C:\\Users\\TestUser\\Documents\\file.txt';
      
      const extname = path.win32.extname(filePath);
      
      expect(extname).toBe('.txt');
    });
  });
});
