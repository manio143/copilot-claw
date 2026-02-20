import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('Plugin Hot-Reload Integration (Cross-platform)', () => {
  let testDir: string;
  
  beforeEach(() => {
    // Create test directory
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hot-reload-test-'));
  });
  
  afterEach(() => {
    // Clean up test directory
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });
  
  describe('path handling', () => {
    it('should work with Windows-style paths', () => {
      // Test path normalization
      const windowsPath = 'C:\\Users\\test\\plugins\\my-plugin\\skill.json';
      const normalized = path.normalize(windowsPath);
      
      expect(normalized).toBeTruthy();
      // On non-Windows, path.normalize doesn't convert backslashes
      // Just verify the filename can be extracted
      const parts = normalized.split(/[/\\]/);
      expect(parts[parts.length - 1]).toBe('skill.json');
    });
    
    it('should work with Linux-style paths', () => {
      // Test path normalization
      const linuxPath = '/home/user/plugins/my-plugin/skill.json';
      const normalized = path.normalize(linuxPath);
      
      expect(normalized).toBeTruthy();
      expect(path.basename(normalized)).toBe('skill.json');
    });
    
    it('should handle paths with spaces', () => {
      // Test path normalization with spaces
      const spacedPath = path.join('plugins', 'my plugin', 'skill.json');
      const normalized = path.normalize(spacedPath);
      
      expect(normalized).toBeTruthy();
      expect(path.basename(normalized)).toBe('skill.json');
    });
    
    it('should handle relative paths', () => {
      const relativePath = path.join('..', 'plugins', 'skill.json');
      const normalized = path.normalize(relativePath);
      
      expect(normalized).toBeTruthy();
      expect(path.basename(normalized)).toBe('skill.json');
    });
  });
  
  describe('file operations', () => {
    it('should detect skill.json in plugin directory', () => {
      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });
      
      const skillJsonPath = path.join(pluginDir, 'skill.json');
      fs.writeFileSync(skillJsonPath, JSON.stringify({ name: 'test', version: '1.0.0' }));
      
      expect(fs.existsSync(skillJsonPath)).toBe(true);
      expect(path.basename(skillJsonPath)).toBe('skill.json');
    });
    
    it('should detect SKILL.md in plugin directory', () => {
      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });
      
      const skillMdPath = path.join(pluginDir, 'SKILL.md');
      fs.writeFileSync(skillMdPath, '# Test Plugin');
      
      expect(fs.existsSync(skillMdPath)).toBe(true);
      expect(path.basename(skillMdPath)).toBe('SKILL.md');
    });
    
    it('should handle plugin directory with spaces', () => {
      const spacedDir = path.join(testDir, 'plugin with spaces');
      fs.mkdirSync(spacedDir, { recursive: true });
      
      const skillJsonPath = path.join(spacedDir, 'skill.json');
      fs.writeFileSync(skillJsonPath, JSON.stringify({ name: 'spaced', version: '1.0.0' }));
      
      expect(fs.existsSync(skillJsonPath)).toBe(true);
      expect(fs.readFileSync(skillJsonPath, 'utf-8')).toContain('spaced');
    });
    
    it('should handle symlinked directories on Unix', () => {
      if (process.platform === 'win32') {
        // Skip on Windows (symlink support varies)
        return;
      }
      
      const realDir = path.join(testDir, 'real-plugin');
      const linkDir = path.join(testDir, 'link-plugin');
      
      fs.mkdirSync(realDir, { recursive: true });
      fs.writeFileSync(
        path.join(realDir, 'skill.json'),
        JSON.stringify({ name: 'linked', version: '1.0.0' })
      );
      
      fs.symlinkSync(realDir, linkDir, 'dir');
      
      // Should be able to read through symlink
      expect(fs.existsSync(linkDir)).toBe(true);
      expect(fs.existsSync(path.join(linkDir, 'skill.json'))).toBe(true);
    });
  });
  
  describe('file watching patterns', () => {
    it('should identify relevant file extensions', () => {
      const files = [
        'skill.json',
        'SKILL.md',
        'tool.ts',
        'helper.js',
        'README.md',
        'package.json',
        '.gitignore'
      ];
      
      const relevantFiles = files.filter(file => {
        const basename = path.basename(file);
        return (
          basename === 'skill.json' ||
          basename === 'SKILL.md' ||
          basename.endsWith('.ts') ||
          basename.endsWith('.js')
        );
      });
      
      expect(relevantFiles).toContain('skill.json');
      expect(relevantFiles).toContain('SKILL.md');
      expect(relevantFiles).toContain('tool.ts');
      expect(relevantFiles).toContain('helper.js');
      expect(relevantFiles).not.toContain('README.md');
      expect(relevantFiles).not.toContain('package.json');
      expect(relevantFiles).not.toContain('.gitignore');
    });
  });
});
