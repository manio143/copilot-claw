import * as path from 'path';
import * as fs from 'fs/promises';
import * as os from 'os';
import { SchemaManager } from '../../../../src/memory/database/SchemaManager.js';
import { DuckDBConnection } from '../../../../src/memory/database/DuckDBConnection.js';
import { DatabasePath } from '../../../../src/memory/database/DatabasePath.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { createMockPlatformPaths } from '../helpers.js';

describe('SchemaManager', () => {
  let tempDir: string;
  let connection: DuckDBConnection;
  let schemaManager: SchemaManager;
  let mockLogger: ILogger;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ocl-schema-'));
    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const dbPath = new DatabasePath(createMockPlatformPaths(tempDir));
    connection = new DuckDBConnection(dbPath, mockLogger);
    await connection.open();
    schemaManager = new SchemaManager(connection, mockLogger);
  });

  afterEach(async () => {
    if (connection.isOpen()) {
      await connection.close();
    }
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('should return version 0 for fresh database', async () => {
    const version = await schemaManager.getSchemaVersion();
    expect(version).toBe(0);
  });

  it('should create schema on fresh database', async () => {
    await schemaManager.initialize();
    const version = await schemaManager.getSchemaVersion();
    expect(version).toBe(SchemaManager.getCurrentVersion());
  });

  it('should create all expected tables', async () => {
    await schemaManager.initialize();
    const integrity = await schemaManager.verifyIntegrity();
    expect(integrity.valid).toBe(true);
    expect(integrity.missing).toEqual([]);
  });

  it('should be idempotent - calling initialize twice is safe', async () => {
    await schemaManager.initialize();
    await schemaManager.initialize();
    const version = await schemaManager.getSchemaVersion();
    expect(version).toBe(SchemaManager.getCurrentVersion());
  });

  it('should verify memory_chunks table structure', async () => {
    await schemaManager.initialize();

    await connection.run(
      `INSERT INTO memory_chunks (id, source, section_header, content, importance, chunk_index, char_count)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      'test-1', 'MEMORY.md', '## Decisions', 'We chose DuckDB for embedded storage', 0.8, 0, 36
    );

    const row = await connection.get<{
      id: string;
      source: string;
      section_header: string;
      content: string;
      importance: number;
    }>('SELECT * FROM memory_chunks WHERE id = ?', 'test-1');

    expect(row).toBeDefined();
    expect(row!.id).toBe('test-1');
    expect(row!.source).toBe('MEMORY.md');
    expect(row!.section_header).toBe('## Decisions');
    expect(row!.content).toBe('We chose DuckDB for embedded storage');
    expect(row!.importance).toBeCloseTo(0.8);
  });

  it('should verify conversation_messages table structure', async () => {
    await schemaManager.initialize();

    await connection.run(
      `INSERT INTO conversation_messages (id, session_id, role, content, token_count, model)
       VALUES (?, ?, ?, ?, ?, ?)`,
      'msg-1', 'session-abc', 'user', 'What is the capital of France?', 8, null
    );

    const row = await connection.get<{
      id: string;
      session_id: string;
      role: string;
      content: string;
      token_count: number;
    }>('SELECT * FROM conversation_messages WHERE id = ?', 'msg-1');

    expect(row).toBeDefined();
    expect(row!.session_id).toBe('session-abc');
    expect(row!.role).toBe('user');
    expect(row!.content).toBe('What is the capital of France?');
    expect(row!.token_count).toBe(8);
  });

  it('should detect missing tables in integrity check', async () => {
    const integrity = await schemaManager.verifyIntegrity();
    expect(integrity.valid).toBe(false);
    expect(integrity.missing).toContain('memory_chunks');
    expect(integrity.missing).toContain('conversation_messages');
  });

  it('should report current schema version', () => {
    expect(SchemaManager.getCurrentVersion()).toBe(2);
  });

  it('should include generational memory columns in fresh schema', async () => {
    await schemaManager.initialize();

    await connection.run(
      `INSERT INTO memory_chunks (id, source, content, tier, access_count, promotion_reason)
       VALUES ('gen-test', 'test.md', 'test content', 1, 5, 'access_threshold')`
    );

    const row = await connection.get<{
      tier: number;
      access_count: number;
      promotion_reason: string;
    }>('SELECT tier, access_count, promotion_reason FROM memory_chunks WHERE id = ?', 'gen-test');

    expect(row?.tier).toBe(1);
    expect(row?.access_count).toBe(5);
    expect(row?.promotion_reason).toBe('access_threshold');
  });
});
