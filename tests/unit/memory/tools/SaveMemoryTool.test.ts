/**
 * SaveMemoryTool tests
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import * as path from 'path';
import * as fs from 'fs/promises';
import * as os from 'os';
import { SaveMemoryTool } from '../../../../src/memory/tools/SaveMemoryTool.js';
import { DuckDBConnection } from '../../../../src/memory/database/DuckDBConnection.js';
import { DatabasePath } from '../../../../src/memory/database/DatabasePath.js';
import { SchemaManager } from '../../../../src/memory/database/SchemaManager.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { createMockPlatformPaths } from '../helpers.js';

const mockLogger: ILogger = {
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
};

describe('SaveMemoryTool', () => {
  let tempDir: string;
  let db: DuckDBConnection;
  let tool: SaveMemoryTool;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ocl-save-'));
    const dbPath = new DatabasePath(createMockPlatformPaths(tempDir));
    db = new DuckDBConnection(dbPath, mockLogger);
    await db.open();
    const schema = new SchemaManager(db, mockLogger);
    await schema.initialize();
    tool = new SaveMemoryTool(db, mockLogger);
  });

  afterEach(async () => {
    if (db.isOpen()) await db.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('saves a decision to memory at Gen 1', async () => {
    const result = await tool.execute({
      content: 'We chose DuckDB over SQLite for embedded analytics because of native vector support.',
      category: 'decision',
      tags: ['database', 'architecture'],
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData();
    expect(data.saved).toBe(true);
    expect(data.tier).toBe(1);
    expect(data.importance).toBe(0.9);
    expect(data.tags).toContain('decision');
    expect(data.tags).toContain('database');

    // Verify in DB
    const row = await db.get<{ tier: number; promotion_reason: string; source: string }>(
      'SELECT tier, promotion_reason, source FROM memory_chunks WHERE id = ?', data.id
    );
    expect(row?.tier).toBe(1);
    expect(row?.promotion_reason).toBe('explicit');
    expect(row?.source).toBe('agent-memory');
  });

  it('saves a preference with correct importance', async () => {
    const result = await tool.execute({
      content: 'User prefers conventional commits format for all git messages in this project.',
      category: 'preference',
    });

    const data = result.getValue().getData();
    expect(data.saved).toBe(true);
    expect(data.importance).toBe(0.85);
    expect(data.category).toBe('preference');
  });

  it('rejects too-short content', async () => {
    const result = await tool.execute({
      content: 'short',
      category: 'fact',
    });

    const data = result.getValue();
    expect(data.isError()).toBe(true);
  });

  it('rejects too-long content', async () => {
    const result = await tool.execute({
      content: 'x'.repeat(2001),
      category: 'fact',
    });

    const data = result.getValue();
    expect(data.isError()).toBe(true);
  });

  it('rejects invalid category', async () => {
    const result = await tool.execute({
      content: 'Some valid content that is long enough to pass validation.',
      category: 'invalid_category',
    });

    const data = result.getValue();
    expect(data.isError()).toBe(true);
  });

  it('detects duplicates and skips', async () => {
    const content = 'We chose DuckDB over SQLite for embedded analytics because of native vector support.';
    
    await tool.execute({ content, category: 'decision' });
    const result2 = await tool.execute({ content, category: 'decision' });

    const data = result2.getValue().getData();
    expect(data.saved).toBe(false);
    expect(data.reason).toContain('similar memory already exists');
  });

  it('parameterizes duplicate detection query', async () => {
    const spy = jest.spyOn(db, 'get').mockResolvedValueOnce(undefined);
    const content = "Alpha beta%' OR 1=1 -- gamma delta";

    await tool.execute({ content, category: 'decision' });

    const [sql, ...params] = spy.mock.calls[0];
    expect(sql).toContain('LOWER(content) LIKE ?');
    expect(sql).not.toContain(content);
    expect(params).toContain('agent-memory');
    spy.mockRestore();
  });

  it('detects duplicates with quoted words safely', async () => {
    const content = "O'Reilly guidelines recommend TypeScript strict mode for reliability.";

    await tool.execute({ content, category: 'context' });
    const result2 = await tool.execute({ content, category: 'context' });

    const data = result2.getValue().getData();
    expect(data.saved).toBe(false);
    expect(data.reason).toContain('similar memory already exists');
  });

  it('auto-extracts tags from content', async () => {
    const result = await tool.execute({
      content: 'The TypeScript compiler requires strict mode enabled in tsconfig.json for this project.',
      category: 'context',
    });

    const data = result.getValue().getData();
    expect(data.tags).toContain('context');
    // Category tag is always present
    expect(data.tags.length).toBeGreaterThanOrEqual(1);
  });

  it('has correct tool metadata', () => {
    expect(tool.name).toBe('save_memory');
    expect(tool.schema.required).toContain('content');
    expect(tool.schema.required).toContain('category');
  });
});
