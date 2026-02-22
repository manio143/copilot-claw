/**
 * SchemaManager - Manages DuckDB schema initialization and migrations
 * 
 * Handles first-run schema creation, version tracking,
 * and future schema migrations.
 */

import { DuckDBConnection } from './DuckDBConnection.js';
import { ILogger } from '../../core/interfaces/ILogger.js';

const CURRENT_SCHEMA_VERSION = 1;

export class SchemaManager {
  constructor(
    private readonly connection: DuckDBConnection,
    private readonly logger: ILogger
  ) {}

  /**
   * Initialize the database schema
   * Creates tables if they don't exist, runs migrations if needed
   */
  async initialize(): Promise<void> {
    const currentVersion = await this.getSchemaVersion();

    if (currentVersion === 0) {
      // Fresh database — create all tables
      await this.createSchema();
      await this.setSchemaVersion(CURRENT_SCHEMA_VERSION, 'Initial schema creation');
      this.logger.info('Database schema created', { version: CURRENT_SCHEMA_VERSION });
    } else if (currentVersion < CURRENT_SCHEMA_VERSION) {
      // Run migrations
      await this.migrate(currentVersion, CURRENT_SCHEMA_VERSION);
      this.logger.info('Database schema migrated', {
        from: currentVersion,
        to: CURRENT_SCHEMA_VERSION,
      });
    } else {
      this.logger.debug('Database schema up to date', { version: currentVersion });
    }
  }

  /**
   * Get the current schema version (0 if no schema exists)
   */
  async getSchemaVersion(): Promise<number> {
    try {
      const result = await this.connection.get<{ version: number }>(
        'SELECT MAX(version) as version FROM schema_version'
      );
      return result?.version ?? 0;
    } catch {
      // Table doesn't exist yet
      return 0;
    }
  }

  /**
   * Verify schema integrity — all expected tables exist
   */
  async verifyIntegrity(): Promise<{ valid: boolean; missing: string[] }> {
    const expectedTables = ['schema_version', 'memory_chunks', 'conversation_messages'];
    const missing: string[] = [];

    for (const table of expectedTables) {
      try {
        await this.connection.get(`SELECT 1 FROM ${table} LIMIT 1`);
      } catch {
        missing.push(table);
      }
    }

    return { valid: missing.length === 0, missing };
  }

  /**
   * Get the current schema version constant
   */
  static getCurrentVersion(): number {
    return CURRENT_SCHEMA_VERSION;
  }

  private async createSchema(): Promise<void> {
    const schemaSql = this.getInlineSchema();

    // Execute each statement separately (DuckDB doesn't support multi-statement exec in all cases)
    const statements = schemaSql
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0 && !s.startsWith('--'));

    for (const statement of statements) {
      await this.connection.exec(statement);
    }
  }

  private async setSchemaVersion(version: number, description: string): Promise<void> {
    await this.connection.run(
      'INSERT INTO schema_version (version, description) VALUES (?, ?)',
      version,
      description
    );
  }

  private async migrate(from: number, to: number): Promise<void> {
    // Future migrations go here
    // Example:
    // if (from < 2) { await this.migrateToV2(); }
    // if (from < 3) { await this.migrateToV3(); }
    this.logger.info('No migrations needed', { from, to });
    await this.setSchemaVersion(to, `Migrated from v${from} to v${to}`);
  }

  /**
   * Inline schema fallback when schema.sql file isn't available
   */
  private getInlineSchema(): string {
    return `
      CREATE TABLE IF NOT EXISTS schema_version (
        version INTEGER NOT NULL,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        description VARCHAR
      );

      CREATE TABLE IF NOT EXISTS memory_chunks (
        id VARCHAR PRIMARY KEY,
        source VARCHAR NOT NULL,
        section_header VARCHAR,
        content TEXT NOT NULL,
        embedding FLOAT[],
        tags VARCHAR[],
        importance FLOAT DEFAULT 0.5,
        chunk_index INTEGER DEFAULT 0,
        char_count INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        file_mtime TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS conversation_messages (
        id VARCHAR PRIMARY KEY,
        session_id VARCHAR NOT NULL,
        role VARCHAR NOT NULL,
        content TEXT NOT NULL,
        embedding FLOAT[],
        token_count INTEGER DEFAULT 0,
        model VARCHAR,
        has_tool_calls BOOLEAN DEFAULT FALSE,
        metadata JSON,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_chunks_source ON memory_chunks(source);
      CREATE INDEX IF NOT EXISTS idx_chunks_created ON memory_chunks(created_at);
      CREATE INDEX IF NOT EXISTS idx_chunks_importance ON memory_chunks(importance);
      CREATE INDEX IF NOT EXISTS idx_messages_session ON conversation_messages(session_id);
      CREATE INDEX IF NOT EXISTS idx_messages_role ON conversation_messages(role);
      CREATE INDEX IF NOT EXISTS idx_messages_created ON conversation_messages(created_at);
    `;
  }
}
