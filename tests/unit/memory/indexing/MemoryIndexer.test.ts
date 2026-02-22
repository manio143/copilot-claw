/**
 * Integration tests for MemoryIndexer and IndexManager
 * 
 * Tests file indexing pipeline with mocked DB and embedding provider.
 */

import { MemoryIndexer } from '../../../../src/memory/indexing/MemoryIndexer.js';
import { IndexManager } from '../../../../src/memory/indexing/IndexManager.js';
import { Result } from '../../../../src/core/types/Result.js';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

// Mock logger
const mockLogger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
};

// Mock DB
function createMockDb() {
  const rows: any[] = [];
  return {
    run: jest.fn().mockImplementation(async (sql: string, params?: any[]) => {
      if (sql.startsWith('INSERT')) {
        rows.push(params);
      }
      if (sql.startsWith('DELETE')) {
        // Remove matching rows
        const source = params?.[0];
        const before = rows.length;
        rows.length = 0; // Simplified: clear all for the source
      }
    }),
    all: jest.fn().mockImplementation(async (sql: string) => {
      if (sql.includes('COUNT(*)')) {
        return [{ count: rows.length }];
      }
      if (sql.includes('GROUP BY')) {
        return [];
      }
      return rows;
    }),
    _rows: rows,
  };
}

// Mock embedding provider
function createMockProvider(dimensions: number = 384) {
  return {
    generate: jest.fn().mockImplementation(async () =>
      Result.ok(new Array(dimensions).fill(0.1))
    ),
    generateBatch: jest.fn().mockImplementation(async (texts: string[]) =>
      Result.ok(texts.map(() => new Array(dimensions).fill(0.1)))
    ),
    getDimensions: jest.fn().mockReturnValue(dimensions),
    getProviderName: jest.fn().mockReturnValue('mock'),
    getModelName: jest.fn().mockReturnValue('mock-model'),
  };
}

describe('MemoryIndexer', () => {
  let tmpDir: string;

  beforeEach(async () => {
    jest.clearAllMocks();
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'indexer-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('should index a markdown file with chunks, tags, and embeddings', async () => {
    const db = createMockDb();
    const provider = createMockProvider();
    const indexer = new MemoryIndexer(db as any, provider, mockLogger as any);

    // Create test file
    const filePath = path.join(tmpDir, 'MEMORY.md');
    await fs.writeFile(filePath, `## Decisions

We decided to use DuckDB for the database layer. This was a critical architectural decision.

## Preferences

I prefer TypeScript over JavaScript. Always use strict mode and proper typing.
`);

    const result = await indexer.indexFile(filePath);

    expect(result.chunksCreated).toBe(2);
    expect(result.embeddingsGenerated).toBe(2);
    expect(provider.generateBatch).toHaveBeenCalledTimes(1);
    expect(db.run).toHaveBeenCalled();
  });

  it('should handle file with no valid chunks', async () => {
    const db = createMockDb();
    const indexer = new MemoryIndexer(db as any, null, mockLogger as any);

    const filePath = path.join(tmpDir, 'empty.md');
    await fs.writeFile(filePath, '# Hi\n\nOk');

    const result = await indexer.indexFile(filePath);

    expect(result.chunksCreated).toBe(0);
  });

  it('should index without embeddings when provider is null', async () => {
    const db = createMockDb();
    const indexer = new MemoryIndexer(db as any, null, mockLogger as any);

    const filePath = path.join(tmpDir, 'test.md');
    await fs.writeFile(filePath, `## Section One

This section has enough content to pass the minimum chunk size for indexing purposes.
`);

    const result = await indexer.indexFile(filePath);

    expect(result.chunksCreated).toBe(1);
    expect(result.embeddingsGenerated).toBe(0);
  });

  it('should continue indexing when embedding generation fails', async () => {
    const db = createMockDb();
    const provider = createMockProvider();
    provider.generateBatch.mockResolvedValueOnce(
      Result.fail(new Error('API error'))
    );
    const indexer = new MemoryIndexer(db as any, provider, mockLogger as any);

    const filePath = path.join(tmpDir, 'test.md');
    await fs.writeFile(filePath, `## Important Section

Content that is long enough to index but embeddings will fail for testing purposes here.
`);

    const result = await indexer.indexFile(filePath);

    expect(result.chunksCreated).toBe(1);
    expect(result.embeddingsGenerated).toBe(0);
    expect(mockLogger.warn).toHaveBeenCalled();
  });

  it('should delete existing chunks before reindexing', async () => {
    const db = createMockDb();
    const indexer = new MemoryIndexer(db as any, null, mockLogger as any);

    const filePath = path.join(tmpDir, 'test.md');
    await fs.writeFile(filePath, `## Section

Enough content to create a chunk for testing the delete-before-insert behavior.
`);

    await indexer.indexFile(filePath);

    // Check DELETE was called before INSERT
    const calls = db.run.mock.calls.map((c: any[]) => c[0].substring(0, 6));
    const deleteIdx = calls.indexOf('DELETE');
    const insertIdx = calls.indexOf('INSERT');
    expect(deleteIdx).toBeLessThan(insertIdx);
  });
});

describe('IndexManager', () => {
  let tmpDir: string;

  beforeEach(async () => {
    jest.clearAllMocks();
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manager-test-'));
    await fs.mkdir(path.join(tmpDir, 'memory'), { recursive: true });
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('should index all memory files in workspace', async () => {
    const db = createMockDb();
    const provider = createMockProvider();
    const indexer = new MemoryIndexer(db as any, provider, mockLogger as any);
    const manager = new IndexManager(indexer, tmpDir, mockLogger as any);

    // Create files
    await fs.writeFile(
      path.join(tmpDir, 'MEMORY.md'),
      '## Main Memory\n\nImportant long-term memory content that is long enough to index.'
    );
    await fs.writeFile(
      path.join(tmpDir, 'memory', '2026-02-22.md'),
      '## Daily Note\n\nToday we worked on embeddings and it was productive work overall.'
    );

    const stats = await manager.indexAll();

    expect(stats.filesIndexed).toBe(2);
    expect(stats.totalChunks).toBeGreaterThanOrEqual(2);
  });

  it('should skip unchanged files in incremental indexing', async () => {
    const db = createMockDb();
    const indexer = new MemoryIndexer(db as any, null, mockLogger as any);
    const manager = new IndexManager(indexer, tmpDir, mockLogger as any);

    await fs.writeFile(
      path.join(tmpDir, 'MEMORY.md'),
      '## Memory\n\nSome content that is long enough to pass the minimum chunk size filter.'
    );

    // First index
    await manager.indexAll();

    // Second index (no changes)
    const stats = await manager.indexChanged();

    expect(stats.filesSkipped).toBe(1);
    expect(stats.filesIndexed).toBe(0);
  });

  it('should reindex changed files', async () => {
    const db = createMockDb();
    const indexer = new MemoryIndexer(db as any, null, mockLogger as any);
    const manager = new IndexManager(indexer, tmpDir, mockLogger as any);

    const filePath = path.join(tmpDir, 'MEMORY.md');
    await fs.writeFile(filePath, '## V1\n\nOriginal content that is long enough to pass the minimum size.');

    await manager.indexAll();

    // Modify file (with slight delay to ensure mtime changes)
    await new Promise(resolve => setTimeout(resolve, 50));
    await fs.writeFile(filePath, '## V2\n\nUpdated content that is also long enough to pass the filter.');

    const stats = await manager.indexChanged();

    expect(stats.filesIndexed).toBe(1);
    expect(stats.filesSkipped).toBe(0);
  });

  it('should handle empty workspace', async () => {
    const db = createMockDb();
    const indexer = new MemoryIndexer(db as any, null, mockLogger as any);
    const manager = new IndexManager(indexer, tmpDir, mockLogger as any);

    const stats = await manager.indexAll();

    expect(stats.filesIndexed).toBe(0);
    expect(stats.totalChunks).toBe(0);
  });

  it('should clear mtimes on full reindex', async () => {
    const db = createMockDb();
    const indexer = new MemoryIndexer(db as any, null, mockLogger as any);
    const manager = new IndexManager(indexer, tmpDir, mockLogger as any);

    await fs.writeFile(
      path.join(tmpDir, 'MEMORY.md'),
      '## Memory\n\nContent that is long enough for chunking and indexing purposes.'
    );

    await manager.indexAll();

    // Reindex all should re-process everything
    const stats = await manager.reindexAll();

    expect(stats.filesIndexed).toBe(1);
    expect(stats.filesSkipped).toBe(0);
  });
});
