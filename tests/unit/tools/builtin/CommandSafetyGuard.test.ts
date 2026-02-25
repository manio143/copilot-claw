import { CommandSafetyGuard, CommandContext, ILLMCommandEvaluator, SafetyDecision } from '../../../../src/tools/builtin/CommandSafetyGuard.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';

describe('CommandSafetyGuard', () => {
  let guard: CommandSafetyGuard;
  let mockLogger: jest.Mocked<ILogger>;
  let context: CommandContext;

  beforeEach(() => {
    mockLogger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    } as any;

    context = {
      workingDirectory: '/home/user/project',
      workspacePath: '/home/user/project',
    };

    guard = new CommandSafetyGuard(mockLogger);
  });

  describe('Always Allow — read-only commands', () => {
    const readOnlyCommands = ['ls', 'cat', 'head', 'tail', 'grep', 'find', 'wc', 'echo', 'pwd', 'date'];

    for (const cmd of readOnlyCommands) {
      it(`should allow "${cmd}"`, async () => {
        const result = await guard.evaluate(cmd, [], context);
        expect(result.action).toBe('allow');
      });
    }

    it('should allow commands with full path', async () => {
      const result = await guard.evaluate('/usr/bin/ls', ['-la'], context);
      expect(result.action).toBe('allow');
    });
  });

  describe('Shell metacharacters handling', () => {
    it('should block shell metacharacters when shell mode is disabled', async () => {
      const result = await guard.evaluate('echo', ['hello'], context, {
        rawCommand: 'echo hello && rm -rf /',
        allowShell: false,
      });

      expect(result.action).toBe('block');
      expect(result.reason).toContain('Shell metacharacters');
    });

    it('should allow safe piped commands when shell mode is enabled', async () => {
      const result = await guard.evaluate('echo', ['hello'], context, {
        rawCommand: 'echo hello | wc -c',
        allowShell: true,
      });

      expect(result.action).toBe('allow');
    });

    it('should require approval when a shell segment needs approval', async () => {
      const result = await guard.evaluate('echo', ['hello'], context, {
        rawCommand: 'echo hello | sudo ls',
        allowShell: true,
      });

      expect(result.action).toBe('approve');
    });

    it('should block when any shell segment is blocked', async () => {
      const result = await guard.evaluate('echo', ['hello'], context, {
        rawCommand: 'echo hello; dd if=/dev/zero of=/dev/sda',
        allowShell: true,
      });

      expect(result.action).toBe('block');
    });

    it('should block command substitution in shell mode', async () => {
      const result = await guard.evaluate('echo', ['hello'], context, {
        rawCommand: 'echo "$(rm -rf /)"',
        allowShell: true,
      });

      expect(result.action).toBe('block');
      expect(result.reason).toContain('Command substitution');
    });
  });

  describe('Always Allow — git operations', () => {
    const safeGitOps = ['status', 'log', 'diff', 'show', 'branch', 'add', 'commit', 'push', 'pull', 'fetch'];

    for (const sub of safeGitOps) {
      it(`should allow "git ${sub}"`, async () => {
        const result = await guard.evaluate('git', [sub], context);
        expect(result.action).toBe('allow');
      });
    }

    it('should allow git with flags before subcommand', async () => {
      const result = await guard.evaluate('git', ['--no-pager', 'log', '--oneline'], context);
      expect(result.action).toBe('allow');
    });
  });

  describe('Always Allow — npm operations', () => {
    it('should allow npm test', async () => {
      const result = await guard.evaluate('npm', ['test'], context);
      expect(result.action).toBe('allow');
    });

    it('should allow npm install', async () => {
      const result = await guard.evaluate('npm', ['install'], context);
      expect(result.action).toBe('allow');
    });

    it('should allow npm run build', async () => {
      const result = await guard.evaluate('npm', ['run', 'build'], context);
      expect(result.action).toBe('allow');
    });

    it('should allow npx', async () => {
      const result = await guard.evaluate('npx', ['jest'], context);
      expect(result.action).toBe('allow');
    });
  });

  describe('Always Allow — workspace write operations', () => {
    it('should allow rm within workspace', async () => {
      const result = await guard.evaluate('rm', ['src/old-file.ts'], context);
      expect(result.action).toBe('allow');
    });

    it('should allow mkdir within workspace', async () => {
      const result = await guard.evaluate('mkdir', ['-p', 'src/new-dir'], context);
      expect(result.action).toBe('allow');
    });

    it('should allow cp within workspace', async () => {
      const result = await guard.evaluate('cp', ['src/a.ts', 'src/b.ts'], context);
      expect(result.action).toBe('allow');
    });
  });

  describe('Always Allow — node execution in workspace', () => {
    it('should allow node script within workspace', async () => {
      const result = await guard.evaluate('node', ['src/index.js'], context);
      expect(result.action).toBe('allow');
    });

    it('should allow tsx within workspace', async () => {
      const result = await guard.evaluate('tsx', ['src/main.ts'], context);
      expect(result.action).toBe('allow');
    });
  });

  describe('Always Block — dangerous commands', () => {
    const blockedCommands = ['dd', 'mkfs', 'fdisk', 'shutdown', 'reboot', 'useradd', 'passwd'];

    for (const cmd of blockedCommands) {
      it(`should block "${cmd}"`, async () => {
        const result = await guard.evaluate(cmd, [], context);
        expect(result.action).toBe('block');
      });
    }
  });

  describe('Always Block — sensitive paths', () => {
    it('should block access to /etc/shadow', async () => {
      const result = await guard.evaluate('cat', ['/etc/shadow'], context);
      expect(result.action).toBe('block');
      expect(result.reason).toContain('sensitive path');
    });

    it('should block access to /root', async () => {
      const result = await guard.evaluate('ls', ['/root'], context);
      expect(result.action).toBe('block');
    });

    it('should block access to /etc/sudoers', async () => {
      const result = await guard.evaluate('cat', ['/etc/sudoers'], context);
      expect(result.action).toBe('block');
    });
  });

  describe('Always Block — destructive rm on system paths', () => {
    it('should block rm -rf on system path', async () => {
      const result = await guard.evaluate('rm', ['-rf', '/usr/lib'], context);
      expect(result.action).toBe('block');
      expect(result.reason).toContain('Destructive rm');
    });

    it('should block rm -f on /var', async () => {
      const result = await guard.evaluate('rm', ['-f', '/var/data'], context);
      expect(result.action).toBe('block');
    });
  });

  describe('Require Approval — elevated commands', () => {
    const approvalCommands = ['sudo', 'apt', 'brew', 'docker', 'ssh', 'systemctl', 'crontab'];

    for (const cmd of approvalCommands) {
      it(`should require approval for "${cmd}"`, async () => {
        const result = await guard.evaluate(cmd, [], context);
        expect(result.action).toBe('approve');
      });
    }
  });

  describe('Require Approval — network commands', () => {
    it('should require approval for curl', async () => {
      const result = await guard.evaluate('curl', ['https://example.com'], context);
      expect(result.action).toBe('approve');
    });

    it('should require approval for wget', async () => {
      const result = await guard.evaluate('wget', ['https://example.com/file'], context);
      expect(result.action).toBe('approve');
    });
  });

  describe('Unknown commands — default to approve', () => {
    it('should require approval for unknown commands', async () => {
      const result = await guard.evaluate('some-custom-tool', ['--flag'], context);
      expect(result.action).toBe('approve');
      expect(result.reason).toContain('Unknown command');
    });
  });

  describe('LLM fallback', () => {
    it('should use LLM evaluator for unknown commands when available', async () => {
      const mockLLM: ILLMCommandEvaluator = {
        evaluate: jest.fn().mockResolvedValue({
          action: 'allow',
          reason: 'LLM says this is safe',
        } as SafetyDecision),
      };

      const guardWithLLM = new CommandSafetyGuard(mockLogger, mockLLM);
      const result = await guardWithLLM.evaluate('some-custom-tool', ['--flag'], context);

      expect(result.action).toBe('allow');
      expect(result.reason).toBe('LLM says this is safe');
      expect(mockLLM.evaluate).toHaveBeenCalledWith('some-custom-tool', ['--flag'], context);
    });

    it('should fall back to approve when LLM evaluation fails', async () => {
      const mockLLM: ILLMCommandEvaluator = {
        evaluate: jest.fn().mockRejectedValue(new Error('API timeout')),
      };

      const guardWithLLM = new CommandSafetyGuard(mockLogger, mockLLM);
      const result = await guardWithLLM.evaluate('some-custom-tool', [], context);

      expect(result.action).toBe('approve');
      expect(mockLogger.warn).toHaveBeenCalled();
    });

    it('should not call LLM for pattern-matched commands', async () => {
      const mockLLM: ILLMCommandEvaluator = {
        evaluate: jest.fn(),
      };

      const guardWithLLM = new CommandSafetyGuard(mockLogger, mockLLM);

      // Allow
      await guardWithLLM.evaluate('ls', ['-la'], context);
      expect(mockLLM.evaluate).not.toHaveBeenCalled();

      // Block
      await guardWithLLM.evaluate('dd', [], context);
      expect(mockLLM.evaluate).not.toHaveBeenCalled();

      // Approval command
      await guardWithLLM.evaluate('sudo', ['ls'], context);
      expect(mockLLM.evaluate).not.toHaveBeenCalled();
    });
  });

  describe('Logging', () => {
    it('should log debug for allowed commands', async () => {
      await guard.evaluate('ls', [], context);
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'Safety guard: ALLOWED',
        expect.objectContaining({ command: 'ls' })
      );
    });

    it('should log debug for blocked commands', async () => {
      await guard.evaluate('dd', [], context);
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'Safety guard: BLOCKED',
        expect.objectContaining({ command: 'dd' })
      );
    });

    it('should log debug for approval-required commands', async () => {
      await guard.evaluate('sudo', ['ls'], context);
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'Safety guard: APPROVAL NEEDED',
        expect.objectContaining({ command: 'sudo' })
      );
    });
  });
});
