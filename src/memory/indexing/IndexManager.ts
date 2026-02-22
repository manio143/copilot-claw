/**
 * IndexManager - High-level API for memory indexing
 * 
 * Manages indexing lifecycle: indexAll, reindex, incremental updates.
 * Tracks file modification times to avoid redundant reindexing.
 */

import { MemoryIndexer, type IndexingResult, type IndexingOptions } from './MemoryIndexer.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import * as fs from 'fs/promises';
import * as path from 'path';

export interface IndexStats {
  filesIndexed: number;
  filesSkipped: number;
  totalChunks: number;
  totalEmbeddings: number;
  totalDurationMs: number;
}

export class IndexManager {
  /** Track file mtimes to detect changes */
  private fileMtimes = new Map<string, number>();

  constructor(
    private readonly indexer: MemoryIndexer,
    private readonly workspacePath: string,
    private readonly logger: ILogger
  ) {}

  /**
   * Index all memory files in the workspace
   */
  async indexAll(options?: Partial<IndexingOptions>): Promise<IndexStats> {
    const startTime = Date.now();
    const files = await this.findMemoryFiles();

    this.logger.info('Indexing all memory files', { fileCount: files.length });

    const stats: IndexStats = {
      filesIndexed: 0,
      filesSkipped: 0,
      totalChunks: 0,
      totalEmbeddings: 0,
      totalDurationMs: 0,
    };

    for (const file of files) {
      const result = await this.indexer.indexFile(file, options);
      stats.filesIndexed++;
      stats.totalChunks += result.chunksCreated;
      stats.totalEmbeddings += result.embeddingsGenerated;

      // Track mtime
      const stat = await fs.stat(file);
      this.fileMtimes.set(file, stat.mtimeMs);
    }

    stats.totalDurationMs = Date.now() - startTime;

    this.logger.info('All files indexed', { ...stats });
    return stats;
  }

  /**
   * Incremental index — only reindex changed files
   */
  async indexChanged(options?: Partial<IndexingOptions>): Promise<IndexStats> {
    const startTime = Date.now();
    const files = await this.findMemoryFiles();

    const stats: IndexStats = {
      filesIndexed: 0,
      filesSkipped: 0,
      totalChunks: 0,
      totalEmbeddings: 0,
      totalDurationMs: 0,
    };

    for (const file of files) {
      const stat = await fs.stat(file);
      const lastMtime = this.fileMtimes.get(file);

      if (lastMtime && stat.mtimeMs <= lastMtime) {
        stats.filesSkipped++;
        continue;
      }

      const result = await this.indexer.indexFile(file, options);
      stats.filesIndexed++;
      stats.totalChunks += result.chunksCreated;
      stats.totalEmbeddings += result.embeddingsGenerated;

      this.fileMtimes.set(file, stat.mtimeMs);
    }

    stats.totalDurationMs = Date.now() - startTime;

    if (stats.filesIndexed > 0) {
      this.logger.info('Incremental indexing complete', { ...stats });
    }

    return stats;
  }

  /**
   * Reindex a single file
   */
  async reindexFile(
    filePath: string,
    options?: Partial<IndexingOptions>
  ): Promise<IndexingResult> {
    const result = await this.indexer.indexFile(filePath, options);

    const stat = await fs.stat(filePath);
    this.fileMtimes.set(filePath, stat.mtimeMs);

    return result;
  }

  /**
   * Handle file deletion — remove from index
   */
  async handleFileDeleted(filePath: string): Promise<void> {
    await this.indexer.removeFile(filePath);
    this.fileMtimes.delete(filePath);
    this.logger.info('File removed from index', { filePath });
  }

  /**
   * Clear entire index and rebuild
   */
  async reindexAll(options?: Partial<IndexingOptions>): Promise<IndexStats> {
    this.fileMtimes.clear();
    this.logger.info('Full reindex requested');
    return this.indexAll(options);
  }

  /**
   * Find all memory files in workspace
   */
  private async findMemoryFiles(): Promise<string[]> {
    const files: string[] = [];

    // MEMORY.md
    const memoryMd = path.join(this.workspacePath, 'MEMORY.md');
    try {
      await fs.access(memoryMd);
      files.push(memoryMd);
    } catch {
      // File doesn't exist
    }

    // memory/*.md
    const memoryDir = path.join(this.workspacePath, 'memory');
    try {
      const entries = await fs.readdir(memoryDir);
      for (const entry of entries) {
        if (entry.endsWith('.md')) {
          files.push(path.join(memoryDir, entry));
        }
      }
    } catch {
      // Directory doesn't exist
    }

    return files.sort();
  }

  /**
   * Get indexing statistics
   */
  async getStats(): Promise<{
    indexedFiles: Array<{ source: string; chunkCount: number; lastIndexed: string }>;
    totalChunks: number;
    trackedFiles: number;
  }> {
    const indexedFiles = await this.indexer.getIndexedFiles();
    const totalChunks = await this.indexer.getChunkCount();

    return {
      indexedFiles,
      totalChunks,
      trackedFiles: this.fileMtimes.size,
    };
  }
}
