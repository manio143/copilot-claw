/**
 * Tests for memory extraction/compaction
 */

import { ExtractionPrompt } from '../../../../src/memory/compaction/ExtractionPrompt.js';
import { MemoryWriter } from '../../../../src/memory/compaction/MemoryWriter.js';
import { MemoryExtractor } from '../../../../src/memory/compaction/MemoryExtractor.js';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

const mockLogger = {
  info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn(),
};

describe('ExtractionPrompt', () => {
  it('should build prompt from messages', () => {
    const prompt = ExtractionPrompt.build([
      { role: 'user', content: 'Lets use DuckDB' },
      { role: 'assistant', content: 'Good choice for vector search' },
    ]);

    expect(prompt).toContain('[user]: Lets use DuckDB');
    expect(prompt).toContain('[assistant]: Good choice');
    expect(prompt).toContain('EXTRACTED MEMORIES:');
  });

  it('should parse extraction response', () => {
    const response = `
- [Decision] Chose DuckDB for storage
- [Preference] User prefers strict TypeScript
- [Action Item] Set up CI pipeline
- Invalid line without brackets
- [Fact] Project deadline is March 15
`;

    const items = ExtractionPrompt.parse(response);

    expect(items).toHaveLength(4);
    expect(items[0].category).toBe('decision');
    expect(items[0].content).toBe('Chose DuckDB for storage');
    expect(items[2].category).toBe('action item');
  });

  it('should handle empty response', () => {
    expect(ExtractionPrompt.parse('')).toHaveLength(0);
    expect(ExtractionPrompt.parse('No memories found.')).toHaveLength(0);
  });
});

describe('MemoryWriter', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'writer-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('should write memories to daily file', async () => {
    const writer = new MemoryWriter(tmpDir, mockLogger as any);

    const count = await writer.writeMemories(
      [
        { category: 'decision', content: 'Chose DuckDB' },
        { category: 'preference', content: 'Prefers TypeScript' },
      ],
      new Date('2026-02-22T14:00:00Z')
    );

    expect(count).toBe(2);

    const content = await fs.readFile(
      path.join(tmpDir, 'memory', '2026-02-22.md'),
      'utf-8'
    );
    expect(content).toContain('[decision] Chose DuckDB');
    expect(content).toContain('[preference] Prefers TypeScript');
    expect(content).toContain('Extracted (14:00:00)');
  });

  it('should skip duplicates', async () => {
    const writer = new MemoryWriter(tmpDir, mockLogger as any);
    const date = new Date('2026-02-22T14:00:00Z');

    await writer.writeMemories(
      [{ category: 'decision', content: 'Chose DuckDB' }],
      date
    );

    const count = await writer.writeMemories(
      [{ category: 'decision', content: 'Chose DuckDB' }],
      date
    );

    expect(count).toBe(0);
  });

  it('should return 0 for empty items', async () => {
    const writer = new MemoryWriter(tmpDir, mockLogger as any);
    expect(await writer.writeMemories([])).toBe(0);
  });
});

describe('MemoryExtractor', () => {
  let tmpDir: string;

  beforeEach(async () => {
    jest.clearAllMocks();
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'extractor-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('should extract and write memories', async () => {
    const mockLLM = {
      complete: jest.fn().mockResolvedValue(
        '- [Decision] Use DuckDB for vector storage\n- [Fact] Project name is OpenClaw-Lite'
      ),
    };
    const writer = new MemoryWriter(tmpDir, mockLogger as any);
    const extractor = new MemoryExtractor(mockLLM, writer, mockLogger as any);

    const result = await extractor.extract([
      { role: 'user', content: 'Lets use DuckDB' },
      { role: 'assistant', content: 'Great choice' },
    ]);

    expect(result.extracted).toBe(2);
    expect(result.written).toBe(2);
    expect(mockLLM.complete).toHaveBeenCalledTimes(1);
  });

  it('should respect enabled config', async () => {
    const mockLLM = { complete: jest.fn() };
    const writer = new MemoryWriter(tmpDir, mockLogger as any);
    const extractor = new MemoryExtractor(mockLLM, writer, mockLogger as any, {
      enabled: false, maxMessages: 50, minImportance: 0.3, maxMemories: 20,
    });

    const result = await extractor.extract([
      { role: 'user', content: 'test' },
    ]);

    expect(result.extracted).toBe(0);
    expect(mockLLM.complete).not.toHaveBeenCalled();
  });

  it('should handle LLM errors gracefully', async () => {
    const mockLLM = {
      complete: jest.fn().mockRejectedValue(new Error('API error')),
    };
    const writer = new MemoryWriter(tmpDir, mockLogger as any);
    const extractor = new MemoryExtractor(mockLLM, writer, mockLogger as any);

    const result = await extractor.extract([
      { role: 'user', content: 'test' },
    ]);

    expect(result.extracted).toBe(0);
    expect(mockLogger.error).toHaveBeenCalled();
  });

  it('should limit to maxMemories', async () => {
    const manyItems = Array.from({ length: 30 }, (_, i) =>
      `- [Fact] Fact number ${i}`
    ).join('\n');

    const mockLLM = { complete: jest.fn().mockResolvedValue(manyItems) };
    const writer = new MemoryWriter(tmpDir, mockLogger as any);
    const extractor = new MemoryExtractor(mockLLM, writer, mockLogger as any, {
      enabled: true, maxMessages: 50, minImportance: 0.3, maxMemories: 5,
    });

    const result = await extractor.extract([
      { role: 'user', content: 'test' },
    ]);

    expect(result.extracted).toBe(5);
  });

  it('should skip empty messages', async () => {
    const mockLLM = { complete: jest.fn() };
    const writer = new MemoryWriter(tmpDir, mockLogger as any);
    const extractor = new MemoryExtractor(mockLLM, writer, mockLogger as any);

    const result = await extractor.extract([]);

    expect(result.extracted).toBe(0);
    expect(mockLLM.complete).not.toHaveBeenCalled();
  });
});
