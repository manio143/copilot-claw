/**
 * Tests for SessionCleaner
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'fs/promises';
import * as fss from 'fs';
import * as os from 'os';
import * as path from 'path';
import { SessionCleaner, CleanupResult } from '../../../src/tracing/application/SessionCleaner.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';

const noopLogger: ILogger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

describe('SessionCleaner', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ocl-cleaner-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  async function createSessionDir(name: string, content: string = '{}'): Promise<void> {
    const dir = path.join(tempDir, name);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'session.json'), content);
    await fs.writeFile(path.join(dir, 'spans.jsonl'), '');
  }

  it('deletes directories older than maxAgeDays', async () => {
    // Create an "old" session (60 days ago)
    await createSessionDir('2025-12-25T120000_deadbeef');

    const cleaner = new SessionCleaner({ maxAgeDays: 30, sessionsDir: tempDir }, noopLogger);
    const result = await cleaner.clean();

    expect(result.deleted).toBe(1);
    expect(fss.existsSync(path.join(tempDir, '2025-12-25T120000_deadbeef'))).toBe(false);
  });

  it('preserves recent session directories', async () => {
    // Create a session from "now"
    const now = new Date();
    const dirName = `${now.toISOString().slice(0, 19).replace(/:/g, '')}_aabbccdd`;
    await createSessionDir(dirName);

    const cleaner = new SessionCleaner({ maxAgeDays: 30, sessionsDir: tempDir }, noopLogger);
    const result = await cleaner.clean();

    expect(result.deleted).toBe(0);
    expect(fss.existsSync(path.join(tempDir, dirName))).toBe(true);
  });

  it('skips the currently active session', async () => {
    await createSessionDir('2025-12-25T120000_deadbeef');

    const cleaner = new SessionCleaner(
      { maxAgeDays: 30, sessionsDir: tempDir, currentSessionDir: '2025-12-25T120000_deadbeef' },
      noopLogger,
    );
    const result = await cleaner.clean();

    expect(result.deleted).toBe(0);
  });

  it('ignores non-matching directory names', async () => {
    await fs.mkdir(path.join(tempDir, 'random-folder'));

    const cleaner = new SessionCleaner({ maxAgeDays: 0, sessionsDir: tempDir }, noopLogger);
    const result = await cleaner.clean();

    expect(result.deleted).toBe(0);
    expect(result.scanned).toBe(0);
  });

  it('returns correct scanned count', async () => {
    const now = new Date();
    const dirName = `${now.toISOString().slice(0, 19).replace(/:/g, '')}_aabbccdd`;
    await createSessionDir(dirName);
    await createSessionDir('2025-01-01T000000_00000000');

    const cleaner = new SessionCleaner({ maxAgeDays: 30, sessionsDir: tempDir }, noopLogger);
    const result = await cleaner.clean();

    expect(result.scanned).toBe(2);
    expect(result.deleted).toBe(1);
  });

  it('handles empty sessions directory', async () => {
    const cleaner = new SessionCleaner({ maxAgeDays: 30, sessionsDir: tempDir }, noopLogger);
    const result = await cleaner.clean();

    expect(result.scanned).toBe(0);
    expect(result.deleted).toBe(0);
    expect(result.errors).toHaveLength(0);
  });

  it('handles non-existent sessions directory', async () => {
    const cleaner = new SessionCleaner(
      { maxAgeDays: 30, sessionsDir: path.join(tempDir, 'nonexistent') },
      noopLogger,
    );
    const result = await cleaner.clean();

    expect(result.scanned).toBe(0);
    expect(result.deleted).toBe(0);
  });
});
