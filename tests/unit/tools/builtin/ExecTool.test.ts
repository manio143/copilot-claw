import * as os from 'os';
import * as fs from 'fs';
import * as path from 'path';
import { ExecTool } from '../../../../src/tools/builtin/ExecTool.js';

describe('ExecTool', () => {
  let testDir: string;
  let tool: ExecTool;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'exec-tool-test-'));
    tool = new ExecTool(testDir);
  });

  afterEach(() => {
    fs.rmSync(testDir, { recursive: true, force: true });
  });

  it('should have correct metadata', () => {
    expect(tool.name).toBe('exec');
    expect(tool.description).toContain('Execute a command');
    expect(tool.schema.required).toContain('command');
  });

  it('should execute a simple command and capture stdout', async () => {
    const result = await tool.execute({ command: 'echo', args: ['hello world'] });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stdout.trim()).toBe('hello world');
    expect(data.stderr).toBe('');
    expect(data.exitCode).toBe(0);
    expect(data.timedOut).toBe(false);
  });

  it('should capture stderr', async () => {
    // Write a script that outputs to stderr
    const script = path.join(testDir, 'stderr.sh');
    fs.writeFileSync(script, '#!/bin/sh\necho "error msg" >&2\n', { mode: 0o755 });

    const result = await tool.execute({ command: script });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stderr.trim()).toBe('error msg');
    expect(data.exitCode).toBe(0);
  });

  it('should capture non-zero exit code', async () => {
    const script = path.join(testDir, 'fail.sh');
    fs.writeFileSync(script, '#!/bin/sh\nexit 42\n', { mode: 0o755 });

    const result = await tool.execute({ command: script });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.exitCode).toBe(42);
  });

  it('should use cwd parameter', async () => {
    const subDir = path.join(testDir, 'subdir');
    fs.mkdirSync(subDir);
    fs.writeFileSync(path.join(subDir, 'marker.txt'), 'found');

    const result = await tool.execute({
      command: 'ls',
      args: ['marker.txt'],
      cwd: subDir,
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stdout.trim()).toBe('marker.txt');
    expect(data.exitCode).toBe(0);
  });

  it('should default cwd to workspaceRoot', async () => {
    fs.writeFileSync(path.join(testDir, 'workspace-file.txt'), 'exists');

    const result = await tool.execute({
      command: 'ls',
      args: ['workspace-file.txt'],
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stdout.trim()).toBe('workspace-file.txt');
  });

  it('should handle command not found', async () => {
    const result = await tool.execute({
      command: 'nonexistent_command_xyz_12345',
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.exitCode).toBe(127);
    expect(data.stderr).toContain('Command not found');
  });

  it('should timeout long-running commands', async () => {
    const script = path.join(testDir, 'slow.sh');
    fs.writeFileSync(script, '#!/bin/sh\nsleep 60\n', { mode: 0o755 });

    const result = await tool.execute({
      command: script,
      timeout: 500,
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.timedOut).toBe(true);
  }, 10000);

  it('should handle stdin input', async () => {
    const result = await tool.execute({
      command: 'cat',
      stdin: 'piped input',
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stdout).toBe('piped input');
  });

  it('should pass multiple args correctly', async () => {
    const result = await tool.execute({
      command: 'echo',
      args: ['-n', 'no newline'],
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stdout).toBe('no newline');
  });

  it('should handle args with spaces', async () => {
    const result = await tool.execute({
      command: 'echo',
      args: ['hello world', 'foo bar'],
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stdout.trim()).toBe('hello world foo bar');
  });
});
