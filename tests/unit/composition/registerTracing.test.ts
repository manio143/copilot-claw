/**
 * Unit tests for registerTracing
 */

import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { Container, Tokens } from '../../../src/composition/Container.js';
import { registerCore } from '../../../src/composition/registerCore.js';
import { registerTracing } from '../../../src/composition/registerTracing.js';
import { ITracer } from '../../../src/core/interfaces/ITracer.js';
import { SessionDirectory } from '../../../src/tracing/domain/SessionDirectory.js';
import { SessionMetadata } from '../../../src/tracing/domain/entities/SessionMetadata.js';

describe('registerTracing', () => {
  let tempDir: string;

  beforeEach(async () => {
    Container.reset();
    registerCore();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ocl-trace-test-'));
  });

  afterEach(async () => {
    Container.reset();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('should register ITracer in container', async () => {
    await registerTracing(tempDir);

    const tracer = Container.resolve<ITracer>(Tokens.ITracer);
    expect(typeof tracer.span).toBe('function');
  });

  it('should register SessionDirectory in container', async () => {
    await registerTracing(tempDir);

    const sessionDir = Container.resolve<SessionDirectory>(Tokens.SessionDirectory);
    expect(sessionDir.path).toContain(tempDir);
    expect(sessionDir.spansFile).toContain('spans.jsonl');
  });

  it('should register SessionMetadata in container', async () => {
    await registerTracing(tempDir);

    const metadata = Container.resolve<SessionMetadata>(Tokens.SessionMetadata);
    const json = metadata.toJSON();
    expect(json.status).toBe('running');
    expect(json.sessionId).toBeTruthy();
  });

  it('should create session directory on filesystem', async () => {
    await registerTracing(tempDir);

    const sessionDir = Container.resolve<SessionDirectory>(Tokens.SessionDirectory);
    const stats = await fs.stat(sessionDir.path);
    expect(stats.isDirectory()).toBe(true);
  });

  it('should write session.json at startup', async () => {
    await registerTracing(tempDir);

    const sessionDir = Container.resolve<SessionDirectory>(Tokens.SessionDirectory);
    const content = await fs.readFile(sessionDir.metadataFile, 'utf-8');
    const json = JSON.parse(content);
    expect(json.status).toBe('running');
    expect(json.startedAt).toBeTruthy();
  });

  it('should create tracer that can execute spans', async () => {
    await registerTracing(tempDir);
    const tracer = Container.resolve<ITracer>(Tokens.ITracer);

    const result = await tracer.span('test.span', async (span) => {
      span.setAttribute('test.key', 'test.value');
      return 'success';
    });

    expect(result).toBe('success');
  });

  it('should reject if registerTracing called before registerCore', async () => {
    Container.reset();

    await expect(registerTracing(tempDir)).rejects.toThrow();
  });
});
