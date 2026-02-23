import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { ToolOutputFileManager } from '../../../../src/tools/infrastructure/ToolOutputFileManager.js';
import { ReadToolOutputTool } from '../../../../src/tools/builtin/ReadToolOutputTool.js';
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

  describe('exceedsThreshold', () => {
    it('should return false for content under threshold', () => {
      expect(manager.exceedsThreshold('short')).toBe(false);
    });

    it('should return true for content over threshold', () => {
      const longContent = 'x'.repeat(200);
      expect(manager.exceedsThreshold(longContent)).toBe(true);
    });

    it('should handle multi-byte characters correctly', () => {
      // 50 emoji characters = 200 bytes (4 bytes each) > 100 byte threshold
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

      // Verify file exists with correct content
      const saved = fs.readFileSync(metadata.path, 'utf-8');
      expect(saved).toBe(content);
    });

    it('should truncate preview for very long content', () => {
      const longManager = new ToolOutputFileManager(testDir, mockLogger, {
        threshold: 100,
        previewLength: 10,
      });
      const content = 'x'.repeat(200);
      const metadata = longManager.save(content, 'tool');

      expect(metadata.preview).toBe('x'.repeat(10));
      expect(metadata.truncated).toBe(true);
    });

    it('should create output directory if it does not exist', () => {
      const nestedDir = path.join(testDir, 'nested', 'outputs');
      const nestedManager = new ToolOutputFileManager(nestedDir, mockLogger, { threshold: 10 });
      const metadata = nestedManager.save('hello world content', 'test');

      expect(fs.existsSync(metadata.path)).toBe(true);
    });
  });

  describe('read', () => {
    it('should read full content from saved file', () => {
      const content = 'full content here';
      const metadata = manager.save(content, 'tool');

      const result = manager.read(metadata.path);
      expect(result).toBe(content);
    });

    it('should read partial content with offset and limit', () => {
      const content = 'abcdefghijklmnop';
      const metadata = manager.save(content, 'tool');

      const result = manager.read(metadata.path, 4, 5);
      expect(result).toBe('efghi');
    });

    it('should return null for non-existent file', () => {
      const result = manager.read(path.join(testDir, 'nonexistent.txt'));
      expect(result).toBeNull();
    });

    it('should block path traversal attempts', () => {
      // Create a file outside the output dir
      const outsideFile = path.join(os.tmpdir(), 'secret.txt');
      fs.writeFileSync(outsideFile, 'secret data');

      const result = manager.read(outsideFile);
      expect(result).toBeNull();
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Path traversal attempt blocked',
        expect.any(Object)
      );

      fs.unlinkSync(outsideFile);
    });
  });

  describe('cleanupSession', () => {
    it('should remove all tracked files', () => {
      const m1 = manager.save('content 1', 'tool1');
      const m2 = manager.save('content 2', 'tool2');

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
        ttlMs: 1, // 1ms TTL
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

describe('ReadToolOutputTool', () => {
  let testDir: string;
  let manager: ToolOutputFileManager;
  let tool: ReadToolOutputTool;
  let mockLogger: jest.Mocked<ILogger>;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'read-output-test-'));
    mockLogger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() } as any;
    manager = new ToolOutputFileManager(testDir, mockLogger, { threshold: 10 });
    tool = new ReadToolOutputTool(manager);
  });

  afterEach(() => {
    fs.rmSync(testDir, { recursive: true, force: true });
  });

  it('should have correct metadata', () => {
    expect(tool.name).toBe('read_tool_output');
    expect(tool.schema.required).toContain('path');
  });

  it('should read full content from saved output', async () => {
    const metadata = manager.save('full output content here', 'tool');

    const result = await tool.execute({ path: metadata.path });
    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.content).toBe('full output content here');
    expect(data.offset).toBe(0);
  });

  it('should read partial content with offset/limit', async () => {
    const metadata = manager.save('abcdefghijklmnop', 'tool');

    const result = await tool.execute({ path: metadata.path, offset: 3, limit: 5 });
    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.content).toBe('defgh');
    expect(data.offset).toBe(3);
  });

  it('should return error for non-existent file', async () => {
    const result = await tool.execute({ path: '/nonexistent/path.txt' });
    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.error).toContain('not found');
  });
});
