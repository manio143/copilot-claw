/**
 * MemoryIndexer - Indexes memory files into DuckDB with embeddings
 * 
 * Orchestrates: read file → chunk → extract tags → score → embed → store
 * Part of Imperative Shell (I/O operations).
 */

import { DuckDBConnection } from '../database/DuckDBConnection.js';
import { IEmbeddingProvider } from '../domain/embeddings/IEmbeddingProvider.js';
import { ContentChunker } from './ContentChunker.js';
import { TagExtractor } from './TagExtractor.js';
import { ImportanceScorer } from './ImportanceScorer.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { randomUUID } from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';

export interface IndexingResult {
  filePath: string;
  chunksCreated: number;
  chunksSkipped: number;
  embeddingsGenerated: number;
  durationMs: number;
}

export interface IndexingOptions {
  /** Generate embeddings (set false for text-only indexing) */
  generateEmbeddings: boolean;
  /** Max chunk size for content splitting */
  maxChunkSize: number;
  /** Min chunk size filter */
  minChunkSize: number;
}

const DEFAULT_OPTIONS: IndexingOptions = {
  generateEmbeddings: true,
  maxChunkSize: 1000,
  minChunkSize: 50,
};

export class MemoryIndexer {
  constructor(
    private readonly db: DuckDBConnection,
    private readonly embeddingProvider: IEmbeddingProvider | null,
    private readonly logger: ILogger
  ) {}

  /**
   * Index a single memory file
   */
  async indexFile(
    filePath: string,
    options?: Partial<IndexingOptions>
  ): Promise<IndexingResult> {
    const opts = { ...DEFAULT_OPTIONS, ...options };
    const startTime = Date.now();

    this.logger.info('Indexing memory file', { filePath });

    // Read file
    const content = await fs.readFile(filePath, 'utf-8');
    const stat = await fs.stat(filePath);
    const relativePath = path.basename(filePath);

    // Chunk content
    const chunks = ContentChunker.chunk(content, {
      maxChunkSize: opts.maxChunkSize,
      minChunkSize: opts.minChunkSize,
    });

    if (chunks.length === 0) {
      this.logger.info('No chunks generated (file too short or empty)', { filePath });
      return {
        filePath,
        chunksCreated: 0,
        chunksSkipped: 0,
        embeddingsGenerated: 0,
        durationMs: Date.now() - startTime,
      };
    }

    // Extract tags and scores for all chunks
    const tagResults = chunks.map(c => TagExtractor.extract(c.content));
    const scoreResults = ImportanceScorer.scoreBatch(chunks.map(c => c.content));

    // Generate embeddings in batch
    let embeddings: number[][] | null = null;
    if (opts.generateEmbeddings && this.embeddingProvider) {
      const texts = chunks.map(c => c.content);
      const result = await this.embeddingProvider.generateBatch(texts);
      
      if (result.isSuccess()) {
        embeddings = result.getValue();
      } else {
        this.logger.warn('Embedding generation failed, storing without embeddings', {
          error: result.getError().message,
        });
      }
    }

    // Delete existing chunks for this file (full reindex)
    await this.db.run(
      'DELETE FROM memory_chunks WHERE source = ?',
      [relativePath]
    );

    // Insert chunks
    let chunksCreated = 0;
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const tags = tagResults[i].tags;
      const importance = scoreResults[i].score;
      const embedding = embeddings ? embeddings[i] : null;

      await this.db.run(
        `INSERT INTO memory_chunks (id, source, section_header, content, embedding, tags, importance, chunk_index, char_count, file_mtime)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          randomUUID(),
          relativePath,
          chunk.header,
          chunk.content,
          embedding ? JSON.stringify(embedding) : null,
          JSON.stringify(tags),
          importance,
          chunk.chunkIndex,
          chunk.charCount,
          stat.mtime.toISOString(),
        ]
      );
      chunksCreated++;
    }

    const durationMs = Date.now() - startTime;

    this.logger.info('File indexed successfully', {
      filePath,
      chunks: chunksCreated,
      embeddings: embeddings ? embeddings.length : 0,
      durationMs,
    });

    return {
      filePath,
      chunksCreated,
      chunksSkipped: 0,
      embeddingsGenerated: embeddings ? embeddings.length : 0,
      durationMs,
    };
  }

  /**
   * Remove all chunks for a file
   */
  async removeFile(filePath: string): Promise<number> {
    const relativePath = path.basename(filePath);
    await this.db.run(
      'DELETE FROM memory_chunks WHERE source = ?',
      [relativePath]
    );
    
    this.logger.info('Removed file from index', {
      filePath: relativePath,
    });

    return 0; // DuckDB doesn't return affected rows easily
  }

  /**
   * Get list of indexed files with their stats
   */
  async getIndexedFiles(): Promise<Array<{
    source: string;
    chunkCount: number;
    lastIndexed: string;
  }>> {
    const rows = await this.db.all<{
      source: string;
      chunk_count: number;
      last_indexed: string;
    }>(
      `SELECT source, COUNT(*) as chunk_count, MAX(updated_at) as last_indexed
       FROM memory_chunks
       GROUP BY source
       ORDER BY source`
    );

    return rows.map(r => ({
      source: r.source,
      chunkCount: r.chunk_count,
      lastIndexed: r.last_indexed,
    }));
  }

  /**
   * Get total chunk count
   */
  async getChunkCount(): Promise<number> {
    const rows = await this.db.all<{ count: number }>(
      'SELECT COUNT(*) as count FROM memory_chunks'
    );
    return rows[0]?.count ?? 0;
  }
}
