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
    const result = await tool.execute({ command: 'echo hello world' });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stdout.trim()).toBe('hello world');
    expect(data.stderr).toBe('');
    expect(data.exitCode).toBe(0);
    expect(data.timedOut).toBe(false);
  });

  it('should support command with args array for backwards compatibility', async () => {
    const result = await tool.execute({ command: 'echo', args: ['hello world'] });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stdout.trim()).toBe('hello world');
  });

  it('should block shell metacharacters when shell mode is disabled', async () => {
    const result = await tool.execute({ command: 'echo hello && echo blocked' });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.blocked).toBe(true);
    expect(data.exitCode).toBe(126);
  });

  it('should support pipes when shell mode is enabled', async () => {
    fs.writeFileSync(path.join(testDir, 'data.txt'), 'foo\nbar\nbaz\nfoo\n');

    const result = await tool.execute({
      command: 'cat data.txt | grep foo | wc -l',
      cwd: testDir,
      shell: true,
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stdout.trim()).toBe('2');
    expect(data.exitCode).toBe(0);
  });

  it('should support glob expansion when shell mode is enabled', async () => {
    fs.writeFileSync(path.join(testDir, 'a.txt'), 'a');
    fs.writeFileSync(path.join(testDir, 'b.txt'), 'b');

    const result = await tool.execute({
      command: 'ls *.txt | sort',
      cwd: testDir,
      shell: true,
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stdout.trim()).toBe('a.txt\nb.txt');
  });

  it('should support redirections when shell mode is enabled', async () => {
    const result = await tool.execute({
      command: 'echo redirected > out.txt && cat out.txt',
      cwd: testDir,
      shell: true,
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stdout.trim()).toBe('redirected');
  });

  it('should support command substitution when shell mode is enabled', async () => {
    const result = await tool.execute({
      command: 'echo "today is $(date +%Y)"',
      shell: true,
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    const year = new Date().getFullYear().toString();
    expect(data.stdout.trim()).toContain(year);
  });

  it('should capture stderr', async () => {
    const result = await tool.execute({
      command: 'echo "error msg" >&2',
      shell: true,
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stderr.trim()).toBe('error msg');
    expect(data.exitCode).toBe(0);
  });

  it('should capture non-zero exit code', async () => {
    const result = await tool.execute({ command: 'exit 42', shell: true });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.exitCode).toBe(42);
  });

  it('should use cwd parameter', async () => {
    const subDir = path.join(testDir, 'subdir');
    fs.mkdirSync(subDir);
    fs.writeFileSync(path.join(subDir, 'marker.txt'), 'found');

    const result = await tool.execute({
      command: 'ls marker.txt',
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
      command: 'ls workspace-file.txt',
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
  });

  it('should timeout long-running commands', async () => {
    const result = await tool.execute({
      command: 'sleep 60',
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

  it('should handle stdin with pipes when shell mode is enabled', async () => {
    const result = await tool.execute({
      command: 'cat | grep hello',
      stdin: 'hello world\ngoodbye\nhello again',
      shell: true,
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stdout.trim()).toBe('hello world\nhello again');
  });

  it('should handle args with spaces via shell escaping', async () => {
    const result = await tool.execute({
      command: 'echo',
      args: ['hello world', 'foo bar'],
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stdout.trim()).toBe('hello world foo bar');
  });
});
