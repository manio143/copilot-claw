/**
 * FileWatcher - Watches memory files for changes and triggers reindexing
 * 
 * Uses chokidar for efficient file watching with debouncing.
 * Part of Imperative Shell (I/O operations).
 */

import { IndexManager } from './IndexManager.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import * as path from 'path';

// Dynamic import for chokidar
type FSWatcher = any;

export interface FileWatcherOptions {
  /** Debounce delay in ms (default: 1000) */
  debounceMs: number;
  /** Generate embeddings on file change */
  generateEmbeddings: boolean;
}

const DEFAULT_OPTIONS: FileWatcherOptions = {
  debounceMs: 1000,
  generateEmbeddings: true,
};

export class FileWatcher {
  private watcher: FSWatcher | null = null;
  private debounceTimers = new Map<string, NodeJS.Timeout>();
  private readonly options: FileWatcherOptions;

  constructor(
    private readonly indexManager: IndexManager,
    private readonly workspacePath: string,
    private readonly logger: ILogger,
    options?: Partial<FileWatcherOptions>
  ) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  /**
   * Start watching memory files for changes
   */
  async start(): Promise<void> {
    const chokidar = await import('chokidar');

    const watchPaths = [
      path.join(this.workspacePath, 'MEMORY.md'),
      path.join(this.workspacePath, 'memory', '*.md'),
    ];

    this.watcher = chokidar.watch(watchPaths, {
      ignoreInitial: true,
      awaitWriteFinish: {
        stabilityThreshold: this.options.debounceMs,
        pollInterval: 100,
      },
    });

    this.watcher.on('add', (filePath: string) => this.handleChange(filePath, 'add'));
    this.watcher.on('change', (filePath: string) => this.handleChange(filePath, 'change'));
    this.watcher.on('unlink', (filePath: string) => this.handleDelete(filePath));
    this.watcher.on('error', (error: Error) => {
      this.logger.error('File watcher error', error);
    });

    this.logger.info('File watcher started', { paths: watchPaths });
  }

  /**
   * Stop watching files
   */
  async stop(): Promise<void> {
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
    }

    // Clear any pending debounce timers
    for (const timer of this.debounceTimers.values()) {
      clearTimeout(timer);
    }
    this.debounceTimers.clear();

    this.logger.info('File watcher stopped');
  }

  private handleChange(filePath: string, event: string): void {
    // Debounce rapid changes
    const existing = this.debounceTimers.get(filePath);
    if (existing) {
      clearTimeout(existing);
    }

    this.debounceTimers.set(
      filePath,
      setTimeout(async () => {
        this.debounceTimers.delete(filePath);

        try {
          this.logger.info('File changed, reindexing', { filePath, event });
          await this.indexManager.reindexFile(filePath, {
            generateEmbeddings: this.options.generateEmbeddings,
          });
        } catch (error) {
          this.logger.error('Failed to reindex file', error as Error, { filePath });
        }
      }, this.options.debounceMs)
    );
  }

  private async handleDelete(filePath: string): Promise<void> {
    // Cancel any pending debounce
    const existing = this.debounceTimers.get(filePath);
    if (existing) {
      clearTimeout(existing);
      this.debounceTimers.delete(filePath);
    }

    try {
      this.logger.info('File deleted, removing from index', { filePath });
      await this.indexManager.handleFileDeleted(filePath);
    } catch (error) {
      this.logger.error('Failed to remove deleted file from index', error as Error, { filePath });
    }
  }

  /**
   * Check if watcher is running
   */
  isWatching(): boolean {
    return this.watcher !== null;
  }
}
