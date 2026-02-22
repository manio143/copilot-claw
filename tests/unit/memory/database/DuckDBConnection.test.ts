import * as path from 'path';
import * as fs from 'fs/promises';
import * as os from 'os';
import { DuckDBConnection } from '../../../../src/memory/database/DuckDBConnection.js';
import { DatabasePath } from '../../../../src/memory/database/DatabasePath.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { createMockPlatformPaths } from '../helpers.js';

describe('DuckDBConnection', () => {
  let tempDir: string;
  let connection: DuckDBConnection;
  let mockLogger: ILogger;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ocl-duckdb-'));
    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const dbPath = new DatabasePath(createMockPlatformPaths(tempDir));
    connection = new DuckDBConnection(dbPath, mockLogger);
  });

  afterEach(async () => {
    if (connection.isOpen()) {
      await connection.close();
    }
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('should open and close connection', async () => {
    expect(connection.isOpen()).toBe(false);
    await connection.open();
    expect(connection.isOpen()).toBe(true);
    await connection.close();
    expect(connection.isOpen()).toBe(false);
  });

  it('should not throw when opening twice', async () => {
    await connection.open();
    await expect(connection.open()).resolves.not.toThrow();
    expect(connection.isOpen()).toBe(true);
  });

  it('should not throw when closing without opening', async () => {
    await expect(connection.close()).resolves.not.toThrow();
  });

  it('should execute SQL statements', async () => {
    await connection.open();
    await connection.exec('CREATE TABLE test (id INTEGER, name VARCHAR)');
    await connection.run('INSERT INTO test VALUES (?, ?)', 1, 'hello');
    const rows = await connection.all<{ id: number; name: string }>('SELECT * FROM test');
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(1);
    expect(rows[0].name).toBe('hello');
  });

  it('should return first row with get()', async () => {
    await connection.open();
    await connection.exec('CREATE TABLE test (id INTEGER)');
    await connection.run('INSERT INTO test VALUES (1)');
    await connection.run('INSERT INTO test VALUES (2)');
    const row = await connection.get<{ id: number }>('SELECT * FROM test ORDER BY id');
    expect(row?.id).toBe(1);
  });

  it('should return undefined for empty get()', async () => {
    await connection.open();
    await connection.exec('CREATE TABLE test (id INTEGER)');
    const row = await connection.get('SELECT * FROM test');
    expect(row).toBeUndefined();
  });

  it('should throw when querying without connection', async () => {
    expect(() => connection.getDatabase()).toThrow('Database not connected');
    await expect(connection.all('SELECT 1')).rejects.toThrow('Database not connected');
  });

  it('should create database file on disk', async () => {
    await connection.open();
    const dbFile = path.join(tempDir, 'memory.duckdb');
    const exists = await fs.access(dbFile).then(() => true).catch(() => false);
    expect(exists).toBe(true);
  });
});
