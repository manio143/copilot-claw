/**
 * Tests for FileLogger and CompositeLogger
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'fs';
import * as fsp from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { FileLogger } from '../../../src/tracing/infrastructure/FileLogger.js';
import { CompositeLogger } from '../../../src/tracing/infrastructure/CompositeLogger.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';

describe('FileLogger', () => {
  let tempDir: string;
  let logFile: string;

  beforeEach(async () => {
    tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'ocl-filelog-'));
    logFile = path.join(tempDir, 'log.jsonl');
  });

  afterEach(async () => {
    await fsp.rm(tempDir, { recursive: true, force: true });
  });

  function readLines(): Array<Record<string, unknown>> {
    if (!fs.existsSync(logFile)) return [];
    return fs.readFileSync(logFile, 'utf-8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map(line => JSON.parse(line));
  }

  it('writes JSON lines for info level', () => {
    const logger = new FileLogger(logFile);
    logger.info('Server started', { port: 3000 });

    const lines = readLines();
    expect(lines).toHaveLength(1);
    expect(lines[0].level).toBe('info');
    expect(lines[0].msg).toBe('Server started');
    expect((lines[0].ctx as Record<string, unknown>).port).toBe(3000);
  });

  it('writes all log levels', () => {
    const logger = new FileLogger(logFile);
    logger.debug('d');
    logger.info('i');
    logger.warn('w');
    logger.error('e');

    const lines = readLines();
    expect(lines.map(l => l.level)).toEqual(['debug', 'info', 'warn', 'error']);
  });

  it('includes timestamp in ISO format', () => {
    const logger = new FileLogger(logFile);
    logger.info('test');

    const lines = readLines();
    const ts = lines[0].ts as string;
    expect(new Date(ts).toISOString()).toBe(ts);
  });

  it('includes error message and stack for error level', () => {
    const logger = new FileLogger(logFile);
    logger.error('Failed', new Error('boom'));

    const lines = readLines();
    expect(lines[0].error).toBe('boom');
    expect(typeof lines[0].stack).toBe('string');
  });

  it('redacts sensitive data in context', () => {
    const logger = new FileLogger(logFile);
    logger.info('Auth', { token: 'Bearer eyJabc123' });

    const lines = readLines();
    expect((lines[0].ctx as Record<string, unknown>).token).toBe('Bearer ***');
  });

  it('redacts sensitive data in message', () => {
    const logger = new FileLogger(logFile);
    logger.info('Using key ghp_secret123');

    const lines = readLines();
    expect(lines[0].msg).toBe('Using key ***');
  });

  it('handles missing context gracefully', () => {
    const logger = new FileLogger(logFile);
    logger.info('No context');

    const lines = readLines();
    expect(lines[0].ctx).toBeUndefined();
  });
});

describe('CompositeLogger', () => {
  it('delegates to all child loggers', () => {
    const calls: string[] = [];
    const mockLogger = (id: string): ILogger => ({
      debug: (msg) => calls.push(`${id}:debug:${msg}`),
      info: (msg) => calls.push(`${id}:info:${msg}`),
      warn: (msg) => calls.push(`${id}:warn:${msg}`),
      error: (msg) => calls.push(`${id}:error:${msg}`),
    });

    const composite = new CompositeLogger([mockLogger('a'), mockLogger('b')]);
    composite.info('hello');

    expect(calls).toEqual(['a:info:hello', 'b:info:hello']);
  });

  it('continues if one logger throws', () => {
    const calls: string[] = [];
    const throwingLogger: ILogger = {
      debug: () => { throw new Error('fail'); },
      info: () => { throw new Error('fail'); },
      warn: () => { throw new Error('fail'); },
      error: () => { throw new Error('fail'); },
    };
    const goodLogger: ILogger = {
      debug: (msg) => calls.push(msg),
      info: (msg) => calls.push(msg),
      warn: (msg) => calls.push(msg),
      error: (msg) => calls.push(msg),
    };

    const composite = new CompositeLogger([throwingLogger, goodLogger]);
    composite.info('survives');

    expect(calls).toEqual(['survives']);
  });

  it('handles empty logger list', () => {
    const composite = new CompositeLogger([]);
    expect(() => composite.info('noop')).not.toThrow();
  });
});
