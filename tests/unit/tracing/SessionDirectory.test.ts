/**
 * Tests for SessionDirectory value object
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { SessionDirectory } from '../../../src/tracing/domain/SessionDirectory.js';

describe('SessionDirectory', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ocl-sessdir-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  describe('create', () => {
    it('creates directory on filesystem', async () => {
      const dir = await SessionDirectory.create(
        tempDir,
        'a1b2c3d4-5678-9abc-def0-123456789abc',
        new Date('2026-02-23T14:30:12.000Z')
      );

      const stats = await fs.stat(dir.path);
      expect(stats.isDirectory()).toBe(true);
    });

    it('formats directory name as ISO-date_sessionId-prefix', async () => {
      const dir = await SessionDirectory.create(
        tempDir,
        'a1b2c3d4-5678-9abc-def0-123456789abc',
        new Date('2026-02-23T14:30:12.000Z')
      );

      expect(dir.dirName).toBe('2026-02-23T143012_a1b2c3d4');
    });

    it('sorts chronologically via directory name', async () => {
      const dir1 = await SessionDirectory.create(
        tempDir,
        'aaaa0000-0000-0000-0000-000000000000',
        new Date('2026-02-22T08:00:00.000Z')
      );
      const dir2 = await SessionDirectory.create(
        tempDir,
        'bbbb1111-0000-0000-0000-000000000000',
        new Date('2026-02-23T14:30:00.000Z')
      );

      // Lexicographic sort matches chronological order
      expect(dir1.dirName < dir2.dirName).toBe(true);
    });
  });

  describe('path accessors', () => {
    it('returns correct spans file path', async () => {
      const dir = await SessionDirectory.create(
        tempDir,
        'a1b2c3d4-5678-9abc-def0-123456789abc',
        new Date('2026-02-23T14:30:12.000Z')
      );

      expect(dir.spansFile).toBe(path.join(dir.path, 'spans.jsonl'));
    });

    it('returns correct log file path', async () => {
      const dir = await SessionDirectory.create(
        tempDir,
        'a1b2c3d4-5678-9abc-def0-123456789abc',
        new Date('2026-02-23T14:30:12.000Z')
      );

      expect(dir.logFile).toBe(path.join(dir.path, 'log.jsonl'));
    });

    it('returns correct metadata file path', async () => {
      const dir = await SessionDirectory.create(
        tempDir,
        'a1b2c3d4-5678-9abc-def0-123456789abc',
        new Date('2026-02-23T14:30:12.000Z')
      );

      expect(dir.metadataFile).toBe(path.join(dir.path, 'session.json'));
    });

    it('returns full directory path under base dir', async () => {
      const dir = await SessionDirectory.create(
        tempDir,
        'a1b2c3d4-5678-9abc-def0-123456789abc',
        new Date('2026-02-23T14:30:12.000Z')
      );

      expect(dir.path).toBe(path.join(tempDir, '2026-02-23T143012_a1b2c3d4'));
    });
  });

  describe('edge cases', () => {
    it('handles midnight timestamps', async () => {
      const dir = await SessionDirectory.create(
        tempDir,
        'deadbeef-0000-0000-0000-000000000000',
        new Date('2026-01-01T00:00:00.000Z')
      );

      expect(dir.dirName).toBe('2026-01-01T000000_deadbeef');
    });

    it('handles session IDs shorter than 8 chars gracefully', async () => {
      const dir = await SessionDirectory.create(
        tempDir,
        'abc',
        new Date('2026-02-23T14:30:12.000Z')
      );

      expect(dir.dirName).toBe('2026-02-23T143012_abc');
    });
  });
});
