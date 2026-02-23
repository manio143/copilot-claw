/**
 * Integration tests: semantic search with real DuckDB + embeddings
 * 
 * Uses a deterministic mock embedding provider that produces consistent
 * vectors based on word overlap — same words → similar vectors.
 * Tests the full DuckDB pipeline: FLOAT[384], array_cosine_similarity, scoring.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import * as path from 'path';
import * as fs from 'fs/promises';
import * as os from 'os';
import { DuckDBConnection } from '../../../src/memory/database/DuckDBConnection.js';
import { DatabasePath } from '../../../src/memory/database/DatabasePath.js';
import { SchemaManager } from '../../../src/memory/database/SchemaManager.js';
import { MemorySearch } from '../../../src/memory/search/MemorySearch.js';
import { SaveMemoryTool } from '../../../src/memory/tools/SaveMemoryTool.js';
import { IEmbeddingProvider } from '../../../src/memory/domain/embeddings/IEmbeddingProvider.js';
import { Result } from '../../../src/core/types/Result.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { createMockPlatformPaths } from '../../unit/memory/helpers.js';

const logger: ILogger = {
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
};

/**
 * Deterministic embedding provider for testing.
 * Produces 384-dim vectors where each word hashes to specific dimensions.
 * Similar text → similar vectors (cosine similarity works).
 */
class TestEmbeddingProvider implements IEmbeddingProvider {
  async generate(text: string): Promise<Result<number[], Error>> {
    return Result.ok(this.embed(text));
  }

  async generateBatch(texts: string[]): Promise<Result<number[][], Error>> {
    return Result.ok(texts.map(t => this.embed(t)));
  }

  getDimensions(): number { return 384; }
  getProviderName(): string { return 'test'; }
  getModelName(): string { return 'test-deterministic'; }

  private embed(text: string): number[] {
    const vec = new Float32Array(384);
    const words = text.toLowerCase().split(/\W+/).filter(w => w.length >= 3);
    for (const word of words) {
      // Hash each word to 3-5 dimensions and add weight
      for (let i = 0; i < word.length && i < 5; i++) {
        const idx = (word.charCodeAt(i) * 31 + word.charCodeAt(0) * 7 + i * 13) % 384;
        vec[idx] += 1.0;
      }
    }
    // Normalize
    let norm = 0;
    for (let i = 0; i < 384; i++) norm += vec[i] * vec[i];
    norm = Math.sqrt(norm) || 1;
    const result: number[] = [];
    for (let i = 0; i < 384; i++) result.push(vec[i] / norm);
    return result;
  }
}

// These tests load the real embedding model (~200ms first time, cached after).
// Marked with longer timeout.
describe('Semantic Search Integration', () => {
  let tempDir: string;
  let db: DuckDBConnection;
  let embeddingProvider: TestEmbeddingProvider;
  let search: MemorySearch;
  let saveTool: SaveMemoryTool;

  beforeAll(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ocl-semantic-'));
    const dbPath = new DatabasePath(createMockPlatformPaths(tempDir));
    db = new DuckDBConnection(dbPath, logger);
    await db.open();

    const schema = new SchemaManager(db, logger);
    await schema.initialize();

    embeddingProvider = new TestEmbeddingProvider();
    search = new MemorySearch(db, embeddingProvider, logger);
    saveTool = new SaveMemoryTool(db, logger, embeddingProvider);

    // Seed test memories
    await saveTool.execute({
      content: 'We chose PostgreSQL database over MySQL for production because of better JSON support and JSONB indexing.',
      category: 'decision',
      tags: ['database', 'production'],
    });
    await saveTool.execute({
      content: 'The user prefers dark mode in all editors and uses Vim keybindings everywhere.',
      category: 'preference',
      tags: ['editor', 'workflow'],
    });
    await saveTool.execute({
      content: 'Never use floating point for currency calculations. Always use integer cents or a Decimal library.',
      category: 'lesson',
      tags: ['money', 'precision'],
    });
  });

  afterAll(async () => {
    if (db.isOpen()) await db.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('finds the right memory with a semantic query', async () => {
    const response = await search.search({
      query: 'PostgreSQL database production JSON',
      maxResults: 3,
      minScore: 0.1,
    });

    expect(response.method).toBe('semantic');
    expect(response.results.length).toBeGreaterThanOrEqual(1);
    expect(response.results[0].content).toContain('PostgreSQL');
  });

  it('matches queries with partial word overlap', async () => {
    const response = await search.search({
      query: 'dark mode editor Vim keybindings',
      maxResults: 3,
      minScore: 0.1,
    });

    expect(response.method).toBe('semantic');
    expect(response.results.length).toBeGreaterThanOrEqual(1);
    expect(response.results[0].content).toContain('dark mode');
  });

  it('finds lessons by related terms', async () => {
    const response = await search.search({
      query: 'floating point currency integer cents',
      maxResults: 3,
      minScore: 0.1,
    });

    expect(response.method).toBe('semantic');
    expect(response.results.length).toBeGreaterThanOrEqual(1);
    expect(response.results[0].content).toContain('currency');
  });

  it('ranks the most relevant result first', async () => {
    const response = await search.search({
      query: 'PostgreSQL MySQL database JSON JSONB',
      maxResults: 3,
      minScore: 0.1,
    });

    expect(response.results.length).toBeGreaterThanOrEqual(2);
    // Database decision should rank above editor preferences
    const dbIdx = response.results.findIndex(r => r.content.includes('PostgreSQL'));
    const editorIdx = response.results.findIndex(r => r.content.includes('dark mode'));
    if (editorIdx >= 0) {
      expect(dbIdx).toBeLessThan(editorIdx);
    }
  });

  it('returns no results for completely unrelated queries', async () => {
    const response = await search.search({
      query: 'quantum entanglement in black holes',
      maxResults: 3,
      minScore: 0.5, // High threshold
    });

    expect(response.results.length).toBe(0);
  });

  it('saves and immediately retrieves via semantic search', async () => {
    await saveTool.execute({
      content: 'Deploy to AWS us-east-1 region using ECS Fargate with auto-scaling containers.',
      category: 'context',
      tags: ['infrastructure', 'aws'],
    });

    const response = await search.search({
      query: 'AWS ECS Fargate deploy containers',
      maxResults: 3,
      minScore: 0.1,
    });

    expect(response.results.length).toBeGreaterThanOrEqual(1);
    expect(response.results[0].content).toContain('Fargate');
  });

  it('duplicate detection works with embedded memories', async () => {
    const result = await saveTool.execute({
      content: 'We chose PostgreSQL database over MySQL for production because of JSON support.',
      category: 'decision',
    });

    const data = result.getValue().getData();
    expect(data.saved).toBe(false);
    expect(data.reason).toContain('similar memory already exists');
  });

  it('stores embeddings in FLOAT[384] columns', async () => {
    const row = await db.get<{ has_emb: boolean; dims: number }>(
      `SELECT embedding IS NOT NULL as has_emb, 
              array_length(embedding, 1) as dims 
       FROM memory_chunks LIMIT 1`
    );
    expect(row?.has_emb).toBe(true);
    expect(Number(row?.dims)).toBe(384);
  });

  it('cosine similarity returns valid scores', async () => {
    // Direct SQL test of array_cosine_similarity with FLOAT[384]
    const emb = await embeddingProvider.generate('PostgreSQL database');
    const vec = emb.getValue();
    const embStr = `[${vec.join(',')}]::FLOAT[384]`;
    
    const row = await db.get<{ sim: number }>(
      `SELECT array_cosine_similarity(embedding, ${embStr}) as sim 
       FROM memory_chunks 
       WHERE embedding IS NOT NULL 
       ORDER BY sim DESC LIMIT 1`
    );
    expect(row?.sim).toBeGreaterThan(0);
    expect(row?.sim).toBeLessThanOrEqual(1.0);
  });
});
