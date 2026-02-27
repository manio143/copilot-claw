/**
 * DuckDBConnection - Singleton connection manager for DuckDB
 *
 * Manages the lifecycle of a DuckDB database connection,
 * providing open/close/query operations with proper error handling.
 *
 * Uses @duckdb/node-api which does not depend on node:sqlite and
 * therefore works on Node.js v20+.
 */

import { DuckDBInstance, DuckDBConnection as NativeConnection } from '@duckdb/node-api';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { DatabasePath } from './DatabasePath.js';

export class DuckDBConnection {
  private instance: DuckDBInstance | null = null;
  private conn: NativeConnection | null = null;
  private isConnected = false;

  constructor(
    private readonly databasePath: DatabasePath,
    private readonly logger: ILogger
  ) {}

  /**
   * Open the database connection.
   * Creates the database file if it doesn't exist.
   */
  async open(): Promise<void> {
    if (this.isConnected) {
      this.logger.debug('Database already connected');
      return;
    }

    await this.databasePath.ensureDirectory();
    const dbPath = this.databasePath.getPath();

    try {
      this.instance = await DuckDBInstance.create(dbPath);
      this.conn = await this.instance.connect();
      this.isConnected = true;
      this.logger.info('DuckDB connection opened', { path: dbPath });
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to open DuckDB connection', err, { path: dbPath });
      throw new Error(`Failed to open database: ${err.message}`);
    }
  }

  /**
   * Close the database connection.
   */
  async close(): Promise<void> {
    if (!this.isConnected || !this.conn) {
      return;
    }

    try {
      this.conn.closeSync();
      this.conn = null;
      // Explicitly close the instance so DuckDB releases all file handles
      // (important on Windows where the WAL file can remain locked otherwise)
      this.instance?.closeSync();
      this.instance = null;
      this.isConnected = false;
      this.logger.info('DuckDB connection closed');
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to close DuckDB connection', err);
      throw err;
    }
  }

  /**
   * Execute a single SQL statement (no result set needed).
   */
  async exec(sql: string): Promise<void> {
    this.ensureConnected();
    await this.conn!.run(sql);
  }

  /**
   * Execute a SQL query and return all rows as plain objects.
   *
   * Accepts params either spread (`db.all(sql, p1, p2)`) or as a
   * single array argument (`db.all(sql, [p1, p2])`).
   */
  async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
    this.ensureConnected();
    const values = this.normalizeParams(params);
    const reader = values
      ? await this.conn!.runAndReadAll(sql, values as any[])
      : await this.conn!.runAndReadAll(sql);
    return reader.getRowObjectsJson() as unknown as T[];
  }

  /**
   * Execute a SQL query and return the first row, or undefined.
   */
  async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
    const rows = await this.all<T>(sql, ...params);
    return rows[0];
  }

  /**
   * Execute a DML/DDL statement with optional parameters.
   *
   * Accepts params either spread (`db.run(sql, p1, p2)`) or as a
   * single array argument (`db.run(sql, [p1, p2])`).
   */
  async run(sql: string, ...params: unknown[]): Promise<void> {
    this.ensureConnected();
    const values = this.normalizeParams(params);
    if (values) {
      await this.conn!.run(sql, values as any[]);
    } else {
      await this.conn!.run(sql);
    }
  }

  /**
   * Check if the connection is currently open.
   */
  isOpen(): boolean {
    return this.isConnected && this.conn !== null;
  }

  /**
   * Get the underlying native connection (for advanced use).
   */
  getDatabase(): NativeConnection {
    this.ensureConnected();
    return this.conn!;
  }

  /**
   * Normalise the rest-params from our public methods into a plain array
   * (or undefined when there are no params).
   *
   * Handles two calling conventions used in the codebase:
   *   - spread:  db.run(sql, p1, p2, p3)
   *   - wrapped: db.all(sql, [p1, p2, p3])
   */
  private normalizeParams(params: unknown[]): unknown[] | undefined {
    if (params.length === 0) return undefined;
    // Single argument that is already an array → unwrap it
    if (params.length === 1 && Array.isArray(params[0])) {
      const arr = params[0] as unknown[];
      return arr.length > 0 ? arr : undefined;
    }
    return params;
  }

  private ensureConnected(): void {
    if (!this.isConnected || !this.conn) {
      throw new Error('Database not connected. Call open() first.');
    }
  }
}
