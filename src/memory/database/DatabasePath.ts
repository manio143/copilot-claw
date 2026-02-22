/**
 * DatabasePath - Platform-specific database path resolution
 * 
 * Resolves the DuckDB database file path using PlatformPaths,
 * ensuring parent directories exist and are writable.
 */

import * as path from 'path';
import * as fs from 'fs/promises';
import { IPlatformPaths } from '../../core/interfaces/IPlatformPaths.js';

export class DatabasePath {
  private readonly dbPath: string;

  constructor(platformPaths: IPlatformPaths) {
    this.dbPath = path.join(platformPaths.getDataDir(), 'memory.duckdb');
  }

  /**
   * Get the database file path
   */
  getPath(): string {
    return this.dbPath;
  }

  /**
   * Get the directory containing the database
   */
  getDirectory(): string {
    return path.dirname(this.dbPath);
  }

  /**
   * Ensure the database directory exists and is writable
   */
  async ensureDirectory(): Promise<void> {
    const dir = this.getDirectory();
    await fs.mkdir(dir, { recursive: true });

    // Verify write permission
    try {
      await fs.access(dir, fs.constants.W_OK);
    } catch {
      throw new Error(`Database directory not writable: ${dir}`);
    }
  }

  /**
   * Check if the database file already exists
   */
  async exists(): Promise<boolean> {
    try {
      await fs.access(this.dbPath);
      return true;
    } catch {
      return false;
    }
  }
}
