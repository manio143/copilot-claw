/**
 * DuckDBConnection - Singleton connection manager for DuckDB
 * 
 * Manages the lifecycle of a DuckDB database connection,
 * providing open/close/query operations with proper error handling.
 */

import { Database } from 'duckdb-async';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { DatabasePath } from './DatabasePath.js';

export class DuckDBConnection {
  private db: Database | null = null;
  private isConnected = false;

  constructor(
    private readonly databasePath: DatabasePath,
    private readonly logger: ILogger
  ) {}

  /**
   * Open the database connection
   * Creates the database file if it doesn't exist
   */
  async open(): Promise<void> {
    if (this.isConnected) {
      this.logger.debug('Database already connected');
      return;
    }

    await this.databasePath.ensureDirectory();
    const dbPath = this.databasePath.getPath();

    try {
      this.db = await Database.create(dbPath);
      this.isConnected = true;
      this.logger.info('DuckDB connection opened', { path: dbPath });
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to open DuckDB connection', err, { path: dbPath });
      throw new Error(`Failed to open database: ${err.message}`);
    }
  }

  /**
   * Close the database connection
   */
  async close(): Promise<void> {
    if (!this.isConnected || !this.db) {
      return;
    }

    try {
      await this.db.close();
      this.db = null;
      this.isConnected = false;
      this.logger.info('DuckDB connection closed');
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to close DuckDB connection', err);
      throw err;
    }
  }

  /**
   * Execute a SQL statement (no result set)
   */
  async exec(sql: string): Promise<void> {
    this.ensureConnected();
    await this.db!.exec(sql);
  }

  /**
   * Execute a SQL query and return all rows
   */
  async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
    this.ensureConnected();
    return await this.db!.all(sql, ...params) as T[];
  }

  /**
   * Execute a SQL query and return the first row
   */
  async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
    const rows = await this.all<T>(sql, ...params);
    return rows[0];
  }

  /**
   * Execute a prepared statement with parameters
   */
  async run(sql: string, ...params: unknown[]): Promise<void> {
    this.ensureConnected();
    await this.db!.run(sql, ...params);
  }

  /**
   * Check if the connection is open
   */
  isOpen(): boolean {
    return this.isConnected && this.db !== null;
  }

  /**
   * Get the underlying Database instance (for advanced use)
   */
  getDatabase(): Database {
    this.ensureConnected();
    return this.db!;
  }

  private ensureConnected(): void {
    if (!this.isConnected || !this.db) {
      throw new Error('Database not connected. Call open() first.');
    }
  }
}
