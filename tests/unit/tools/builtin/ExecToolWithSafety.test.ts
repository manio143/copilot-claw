import * as os from 'os';
import * as fs from 'fs';
import * as path from 'path';
import { ExecTool } from '../../../../src/tools/builtin/ExecTool.js';
import { CommandSafetyGuard } from '../../../../src/tools/builtin/CommandSafetyGuard.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { IUserApprovalProvider } from '../../../../src/tools/builtin/IUserApprovalProvider.js';

describe('ExecTool with SafetyGuard', () => {
  let testDir: string;
  let tool: ExecTool;
  let mockLogger: jest.Mocked<ILogger>;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'exec-safe-test-'));
    mockLogger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    } as any;

    const guard = new CommandSafetyGuard(mockLogger);
    tool = new ExecTool(testDir, guard);
  });

  afterEach(() => {
    fs.rmSync(testDir, { recursive: true, force: true });
  });

  it('should allow safe commands to execute', async () => {
    const result = await tool.execute({ command: 'echo', args: ['hello'] });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.stdout.trim()).toBe('hello');
    expect(data.exitCode).toBe(0);
    expect(data.blocked).toBeUndefined();
  });

  it('should block dangerous commands without executing', async () => {
    const result = await tool.execute({ command: 'dd', args: ['if=/dev/zero', 'of=/dev/sda'] });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.blocked).toBe(true);
    expect(data.exitCode).toBe(126);
    expect(data.stderr).toContain('BLOCKED');
  });

  it('should block shell metacharacters when shell mode is disabled', async () => {
    const result = await tool.execute({ command: 'echo hello && echo nope' });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.blocked).toBe(true);
    expect(data.exitCode).toBe(126);
  });

  it('should block command substitution in shell mode', async () => {
    const result = await tool.execute({
      command: 'echo "$(whoami)"',
      shell: true,
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.blocked).toBe(true);
  });

  it('should require approval for sudo commands', async () => {
    const result = await tool.execute({ command: 'sudo', args: ['ls'] });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.approvalRequired).toBe(true);
    expect(data.exitCode).toBe(126);
    expect(data.stderr).toContain('APPROVAL REQUIRED');
  });

  it('should block access to sensitive paths even for allowed commands', async () => {
    const result = await tool.execute({ command: 'cat', args: ['/etc/shadow'] });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.blocked).toBe(true);
    expect(data.stderr).toContain('sensitive path');
  });

  it('should allow git operations', async () => {
    // Init a git repo in testDir
    const initResult = await tool.execute({ command: 'git', args: ['init', testDir], cwd: testDir });
    expect(initResult.isSuccess()).toBe(true);

    const result = await tool.execute({ command: 'git', args: ['status'], cwd: testDir });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.exitCode).toBe(0);
    expect(data.blocked).toBeUndefined();
  });
});

describe('ExecTool with ApprovalProvider', () => {
  let testDir: string;
  let mockLogger: jest.Mocked<ILogger>;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'exec-approval-test-'));
    mockLogger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    } as any;
  });

  afterEach(() => {
    fs.rmSync(testDir, { recursive: true, force: true });
  });

  it('should execute command when user approves', async () => {
    const mockApproval: IUserApprovalProvider = {
      requestApproval: jest.fn().mockResolvedValue(true),
    };
    const guard = new CommandSafetyGuard(mockLogger);
    const tool = new ExecTool(testDir, guard, mockApproval);

    const result = await tool.execute({ command: 'curl', args: ['https://example.com'] });

    // curl requires approval, user approves → command executes
    expect(mockApproval.requestApproval).toHaveBeenCalledWith(
      expect.objectContaining({
        command: 'curl',
        args: ['https://example.com'],
      })
    );
    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    // curl may or may not succeed in sandbox, but it shouldn't be blocked
    expect(data.blocked).toBeUndefined();
    expect(data.denied).toBeUndefined();
    expect(data.approvalRequired).toBeUndefined();
  });

  it('should deny command when user rejects', async () => {
    const mockApproval: IUserApprovalProvider = {
      requestApproval: jest.fn().mockResolvedValue(false),
    };
    const guard = new CommandSafetyGuard(mockLogger);
    const tool = new ExecTool(testDir, guard, mockApproval);

    const result = await tool.execute({ command: 'sudo', args: ['ls'] });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.denied).toBe(true);
    expect(data.exitCode).toBe(126);
    expect(data.stderr).toContain('DENIED');
  });

  it('should not prompt for allowed commands', async () => {
    const mockApproval: IUserApprovalProvider = {
      requestApproval: jest.fn(),
    };
    const guard = new CommandSafetyGuard(mockLogger);
    const tool = new ExecTool(testDir, guard, mockApproval);

    await tool.execute({ command: 'echo', args: ['hello'] });

    expect(mockApproval.requestApproval).not.toHaveBeenCalled();
  });

  it('should not prompt for blocked commands', async () => {
    const mockApproval: IUserApprovalProvider = {
      requestApproval: jest.fn(),
    };
    const guard = new CommandSafetyGuard(mockLogger);
    const tool = new ExecTool(testDir, guard, mockApproval);

    await tool.execute({ command: 'dd', args: [] });

    expect(mockApproval.requestApproval).not.toHaveBeenCalled();
  });

  it('should fall back to approval-required status when no provider', async () => {
    const guard = new CommandSafetyGuard(mockLogger);
    const tool = new ExecTool(testDir, guard); // No approval provider

    const result = await tool.execute({ command: 'sudo', args: ['ls'] });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.approvalRequired).toBe(true);
  });
});
