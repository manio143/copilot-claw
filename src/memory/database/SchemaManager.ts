/**
 * SchemaManager - Manages DuckDB schema initialization and migrations
 * 
 * Handles first-run schema creation, version tracking,
 * and future schema migrations.
 */

import { DuckDBConnection } from './DuckDBConnection.js';
import { ILogger } from '../../core/interfaces/ILogger.js';

const CURRENT_SCHEMA_VERSION = 2;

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
    if (from < 2) {
      await this.migrateToV2();
    }
    await this.setSchemaVersion(to, `Migrated from v${from} to v${to}`);
  }

  /**
   * V2: Generational memory — adds tier, access tracking, and promotion metadata.
   * 
   * Inspired by generational garbage collection:
   * - Gen 0 (short-term): raw conversation chunks, most die young
   * - Gen 1 (medium-term): survived multiple accesses, proven value
   * - Gen 2 (long-term): core decisions/preferences, rarely collected
   */
  private async migrateToV2(): Promise<void> {
    this.logger.info('Running migration to v2: generational memory');

    const statements = [
      // Tier: 0=short-term, 1=medium-term, 2=long-term
      `ALTER TABLE memory_chunks ADD COLUMN IF NOT EXISTS tier INTEGER DEFAULT 0`,

      // Access tracking (promotion signal)
      `ALTER TABLE memory_chunks ADD COLUMN IF NOT EXISTS access_count INTEGER DEFAULT 0`,
      `ALTER TABLE memory_chunks ADD COLUMN IF NOT EXISTS last_accessed_at TIMESTAMP`,

      // Promotion metadata
      `ALTER TABLE memory_chunks ADD COLUMN IF NOT EXISTS promoted_at TIMESTAMP`,
      `ALTER TABLE memory_chunks ADD COLUMN IF NOT EXISTS promotion_reason VARCHAR`,

      // Indexes for GC queries
      `CREATE INDEX IF NOT EXISTS idx_chunks_tier ON memory_chunks(tier)`,
      `CREATE INDEX IF NOT EXISTS idx_chunks_last_accessed ON memory_chunks(last_accessed_at)`,
      `CREATE INDEX IF NOT EXISTS idx_chunks_access_count ON memory_chunks(access_count)`,
    ];

    for (const stmt of statements) {
      await this.connection.exec(stmt);
    }

    // Existing chunks from MEMORY.md are long-term (user-curated = GC roots)
    await this.connection.run(
      `UPDATE memory_chunks SET tier = 2, promotion_reason = 'legacy_curated' WHERE source LIKE '%MEMORY.md'`
    );

    // Daily memory files are medium-term (extracted, semi-curated)
    await this.connection.run(
      `UPDATE memory_chunks SET tier = 1, promotion_reason = 'legacy_daily' WHERE source LIKE '%memory/%' AND source NOT LIKE '%MEMORY.md'`
    );

    this.logger.info('Migration to v2 complete: generational memory columns added');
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
        embedding FLOAT[384],
        tags VARCHAR[],
        importance FLOAT DEFAULT 0.5,
        chunk_index INTEGER DEFAULT 0,
        char_count INTEGER DEFAULT 0,
        tier INTEGER DEFAULT 0,
        access_count INTEGER DEFAULT 0,
        last_accessed_at TIMESTAMP,
        promoted_at TIMESTAMP,
        promotion_reason VARCHAR,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        file_mtime TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS conversation_messages (
        id VARCHAR PRIMARY KEY,
        session_id VARCHAR NOT NULL,
        role VARCHAR NOT NULL,
        content TEXT NOT NULL,
        embedding FLOAT[384],
        token_count INTEGER DEFAULT 0,
        model VARCHAR,
        has_tool_calls BOOLEAN DEFAULT FALSE,
        metadata JSON,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_chunks_source ON memory_chunks(source);
      CREATE INDEX IF NOT EXISTS idx_chunks_created ON memory_chunks(created_at);
      CREATE INDEX IF NOT EXISTS idx_chunks_importance ON memory_chunks(importance);
      CREATE INDEX IF NOT EXISTS idx_chunks_tier ON memory_chunks(tier);
      CREATE INDEX IF NOT EXISTS idx_chunks_last_accessed ON memory_chunks(last_accessed_at);
      CREATE INDEX IF NOT EXISTS idx_chunks_access_count ON memory_chunks(access_count);
      CREATE INDEX IF NOT EXISTS idx_messages_session ON conversation_messages(session_id);
      CREATE INDEX IF NOT EXISTS idx_messages_role ON conversation_messages(role);
      CREATE INDEX IF NOT EXISTS idx_messages_created ON conversation_messages(created_at);
    `;
  }
}
