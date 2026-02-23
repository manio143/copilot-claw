import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { ToolOutputFileManager } from '../../../../src/tools/infrastructure/ToolOutputFileManager.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';

describe('ToolOutputFileManager', () => {
  let testDir: string;
  let manager: ToolOutputFileManager;
  let mockLogger: jest.Mocked<ILogger>;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tool-output-test-'));
    mockLogger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    } as any;
    manager = new ToolOutputFileManager(testDir, mockLogger, { threshold: 100 });
  });

  afterEach(() => {
    fs.rmSync(testDir, { recursive: true, force: true });
  });

  describe('isPassthrough', () => {
    it('should return true for read_file', () => {
      expect(manager.isPassthrough('read_file')).toBe(true);
    });

    it('should return true for list_files', () => {
      expect(manager.isPassthrough('list_files')).toBe(true);
    });

    it('should return true for search_memory', () => {
      expect(manager.isPassthrough('search_memory')).toBe(true);
    });

    it('should return false for exec', () => {
      expect(manager.isPassthrough('exec')).toBe(false);
    });

    it('should return false for plugin tools', () => {
      expect(manager.isPassthrough('some_plugin_tool')).toBe(false);
    });
  });

  describe('exceedsThreshold', () => {
    it('should return false for content under threshold', () => {
      expect(manager.exceedsThreshold('short')).toBe(false);
    });

    it('should return true for content over threshold', () => {
      const longContent = 'x'.repeat(200);
      expect(manager.exceedsThreshold(longContent)).toBe(true);
    });

    it('should handle multi-byte characters correctly', () => {
      // 50 emoji = 200 bytes > 100 byte threshold
      const emoji = '🎉'.repeat(50);
      expect(manager.exceedsThreshold(emoji)).toBe(true);
    });
  });

  describe('save', () => {
    it('should save content to file and return metadata', () => {
      const content = 'x'.repeat(200);
      const metadata = manager.save(content, 'test-tool');

      expect(metadata.type).toBe('large_output');
      expect(metadata.size).toBe(200);
      expect(metadata.path).toContain('test-tool');
      expect(metadata.path).toContain(testDir);
      expect(metadata.preview).toBe(content.substring(0, 500));
      expect(metadata.truncated).toBe(false);
      expect(metadata.hint).toContain('read_file');

      // Verify file exists with correct content
      const saved = fs.readFileSync(metadata.path, 'utf-8');
      expect(saved).toBe(content);
    });

    it('should truncate preview for very long content', () => {
      const m = new ToolOutputFileManager(testDir, mockLogger, {
        threshold: 100,
        previewLength: 10,
      });
      const content = 'x'.repeat(200);
      const metadata = m.save(content, 'tool');

      expect(metadata.preview).toBe('x'.repeat(10));
      expect(metadata.truncated).toBe(true);
    });

    it('should create output directory if it does not exist', () => {
      const nestedDir = path.join(testDir, 'nested', 'outputs');
      const m = new ToolOutputFileManager(nestedDir, mockLogger, { threshold: 10 });
      const metadata = m.save('hello world content', 'test');

      expect(fs.existsSync(metadata.path)).toBe(true);
    });
  });

  describe('cleanupSession', () => {
    it('should remove all tracked files', () => {
      const m1 = manager.save('content 1'.repeat(20), 'tool1');
      const m2 = manager.save('content 2'.repeat(20), 'tool2');

      expect(fs.existsSync(m1.path)).toBe(true);
      expect(fs.existsSync(m2.path)).toBe(true);

      manager.cleanupSession();

      expect(fs.existsSync(m1.path)).toBe(false);
      expect(fs.existsSync(m2.path)).toBe(false);
    });
  });

  describe('cleanupStale', () => {
    it('should remove files older than TTL', () => {
      const shortTTL = new ToolOutputFileManager(testDir, mockLogger, {
        threshold: 10,
        ttlMs: 1,
      });

      const metadata = shortTTL.save('old content that is over threshold', 'tool');

      // Wait a tiny bit so the file is "stale"
      const start = Date.now();
      while (Date.now() - start < 10) { /* busy wait */ }

      shortTTL.cleanupStale();

      expect(fs.existsSync(metadata.path)).toBe(false);
    });
  });
});
