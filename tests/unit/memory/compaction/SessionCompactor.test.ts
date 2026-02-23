/**
 * SessionCompactor tests
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import * as path from 'path';
import * as fs from 'fs/promises';
import * as os from 'os';
import { SessionCompactor, SessionExtraction } from '../../../../src/memory/compaction/SessionCompactor.js';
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

describe('SessionCompactor', () => {
  let tempDir: string;
  let db: DuckDBConnection;
  let compactor: SessionCompactor;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ocl-compact-'));
    const dbPath = new DatabasePath(createMockPlatformPaths(tempDir));
    db = new DuckDBConnection(dbPath, mockLogger);
    await db.open();
    const schema = new SchemaManager(db, mockLogger);
    await schema.initialize();
    compactor = new SessionCompactor(db, mockLogger);
  });

  afterEach(async () => {
    if (db.isOpen()) await db.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  const fullExtraction: SessionExtraction = {
    subject: { name: 'Memory System Design', description: 'Designed generational GC for memory chunks' },
    decisions: [
      { what: 'Use DuckDB for storage', rationale: 'Native vector support + embedded' },
      { what: 'Three-tier GC model' },
    ],
    constraints: ['Must work without internet', 'Max 100MB database size'],
    tasks: [
      { task: 'Add embedding provider', status: 'open' },
      { task: 'Schema migration', status: 'completed' },
    ],
    facts: ['User is Marian', 'Project uses TypeScript'],
    technical: ['DuckDB returns BigInt for COUNT', 'NULL != string returns NULL in SQL'],
  };

  it('creates chunks from a full extraction', async () => {
    const result = await compactor.compact('session-1', fullExtraction);

    expect(result.chunksCreated).toBeGreaterThanOrEqual(5); // subject + 2 decisions + constraints + tasks + facts + technical
    expect(result.sessionId).toBe('session-1');

    // Verify chunks in DB
    const rows = await db.all<{ source: string; section_header: string; tier: number; importance: number }>(
      "SELECT source, section_header, tier, importance FROM memory_chunks WHERE source = 'session:session-1' ORDER BY section_header"
    );

    expect(rows.length).toBe(result.chunksCreated);

    // All chunks should be Gen 0 (unproven)
    for (const row of rows) {
      expect(row.tier).toBe(0);
    }

    // Decisions should have higher importance than facts
    const decisionRow = rows.find(r => r.section_header === '[decision]');
    const factRow = rows.find(r => r.section_header === '[facts]');
    expect(decisionRow!.importance).toBeGreaterThan(factRow!.importance);
  });

  it('skips already-compacted sessions', async () => {
    await compactor.compact('session-1', fullExtraction);
    const result2 = await compactor.compact('session-1', fullExtraction);

    expect(result2.chunksCreated).toBe(0);
  });

  it('handles minimal extraction (subject only)', async () => {
    const result = await compactor.compact('session-2', {
      subject: { name: 'Quick chat', description: 'Brief discussion' },
      decisions: [],
      constraints: [],
      tasks: [],
      facts: [],
      technical: [],
    });

    expect(result.chunksCreated).toBe(1); // Just the subject
  });

  it('handles empty extraction', async () => {
    const result = await compactor.compact('session-3', {
      decisions: [],
      constraints: [],
      tasks: [],
      facts: [],
      technical: [],
    });

    expect(result.chunksCreated).toBe(0);
  });

  it('only stores open tasks, not completed ones', async () => {
    await compactor.compact('session-4', {
      decisions: [],
      constraints: [],
      tasks: [
        { task: 'Do this', status: 'open' },
        { task: 'Already done', status: 'completed' },
      ],
      facts: [],
      technical: [],
    });

    const rows = await db.all<{ content: string }>(
      "SELECT content FROM memory_chunks WHERE source = 'session:session-4'"
    );

    expect(rows.length).toBe(1);
    expect(rows[0].content).toContain('Do this');
    expect(rows[0].content).not.toContain('Already done');
  });

  it('splits many facts into multiple chunks', async () => {
    const manyFacts = Array.from({ length: 12 }, (_, i) => `Fact number ${i + 1} about the project`);

    await compactor.compact('session-5', {
      decisions: [],
      constraints: [],
      tasks: [],
      facts: manyFacts,
      technical: [],
    });

    const rows = await db.all<{ content: string }>(
      "SELECT content FROM memory_chunks WHERE source = 'session:session-5'"
    );

    // 12 facts / 5 per chunk = 3 chunks (5+5+2)
    expect(rows.length).toBe(3);
  });

  it('tags decision chunks correctly', async () => {
    await compactor.compact('session-6', {
      decisions: [{ what: 'Use TypeScript for the agent framework', rationale: 'Type safety' }],
      constraints: [],
      tasks: [],
      facts: [],
      technical: [],
    });

    const row = await db.get<{ tags: string }>(
      "SELECT tags FROM memory_chunks WHERE source = 'session:session-6'"
    );

    let tags: string[];
    try {
      tags = typeof row!.tags === 'string' ? JSON.parse(row!.tags) : row!.tags;
    } catch {
      tags = [String(row!.tags)];
    }
    expect(tags).toContain('decision');
  });
});
