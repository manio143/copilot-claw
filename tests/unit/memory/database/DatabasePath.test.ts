import * as path from 'path';
import * as fs from 'fs/promises';
import * as os from 'os';
import { DatabasePath } from '../../../../src/memory/database/DatabasePath.js';
import { createMockPlatformPaths } from '../helpers.js';

describe('DatabasePath', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ocl-dbpath-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('should return database path inside data directory', () => {
    const dbPath = new DatabasePath(createMockPlatformPaths(tempDir));
    expect(dbPath.getPath()).toBe(path.join(tempDir, 'memory.duckdb'));
  });

  it('should return the parent directory', () => {
    const dbPath = new DatabasePath(createMockPlatformPaths(tempDir));
    expect(dbPath.getDirectory()).toBe(tempDir);
  });

  it('should create directory if it does not exist', async () => {
    const nestedDir = path.join(tempDir, 'nested', 'dir');
    const dbPath = new DatabasePath(createMockPlatformPaths(nestedDir));
    await dbPath.ensureDirectory();

    const stat = await fs.stat(nestedDir);
    expect(stat.isDirectory()).toBe(true);
  });

  it('should report database does not exist initially', async () => {
    const dbPath = new DatabasePath(createMockPlatformPaths(tempDir));
    expect(await dbPath.exists()).toBe(false);
  });

  it('should report database exists after file creation', async () => {
    const dbPath = new DatabasePath(createMockPlatformPaths(tempDir));
    await fs.writeFile(dbPath.getPath(), '');
    expect(await dbPath.exists()).toBe(true);
  });
});
