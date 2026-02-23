/**
 * ExecTool - Execute shell commands
 *
 * Built-in tool that allows agents to run shell commands and capture
 * stdout, stderr, and exit code. Uses shell execution via /bin/sh
 * so pipes, redirects, globs, and subshells all work.
 *
 * Safety is enforced by the CommandSafetyGuard (pattern rules + LLM
 * fallback + user approval), not by restricting shell features.
 */

import { exec as execCb, ExecException, spawn } from 'child_process';
import { promisify } from 'util';
import { ITool } from '../domain/interfaces/ITool.js';
import { ToolResult } from '../domain/value-objects/ToolResult.js';
import { PluginId } from '../../plugins/domain/value-objects/PluginId.js';
import { Result } from '../../core/types/Result.js';
import { ICommandSafetyGuard, CommandContext } from './CommandSafetyGuard.js';
import { IUserApprovalProvider } from './IUserApprovalProvider.js';

const execAsync = promisify(execCb);
const BUILTIN_PLUGIN_ID = PluginId.create('builtin');
const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_BYTES = 1_048_576; // 1MB

export class ExecTool implements ITool {
  readonly name = 'exec';
  readonly description =
    'Execute a shell command and return stdout, stderr, and exit code. ' +
    'Supports pipes, redirects, globs, and subshells. ' +
    'Pass the full command line as a single string.';
  readonly schema = {
    type: 'object' as const,
    properties: {
      command: {
        type: 'string' as const,
        description: 'Shell command to run (e.g. "ls -la", "grep foo *.ts | wc -l", "git status")',
      },
      args: {
        type: 'array' as const,
        items: { type: 'string' as const },
        description: 'Additional arguments appended to the command (optional, for backwards compatibility)',
      },
      cwd: {
        type: 'string' as const,
        description: 'Working directory (default: workspace root)',
      },
      timeout: {
        type: 'number' as const,
        description: 'Timeout in milliseconds (default: 30000)',
      },
      stdin: {
        type: 'string' as const,
        description: 'Optional string to pipe to stdin',
      },
    },
    required: ['command'] as string[],
  };
  readonly pluginId = BUILTIN_PLUGIN_ID;

  constructor(
    private readonly workspaceRoot: string,
    private readonly safetyGuard?: ICommandSafetyGuard,
    private readonly approvalProvider?: IUserApprovalProvider,
  ) {}

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    const params = parameters as {
      command: string;
      args?: string[];
      cwd?: string;
      timeout?: number;
      stdin?: string;
    };

    const command = params.command;
    const args = params.args ?? [];
    const cwd = params.cwd ?? this.workspaceRoot;
    const timeout = params.timeout ?? DEFAULT_TIMEOUT_MS;

    // Build full command line for shell execution
    const fullCommand = args.length > 0
      ? `${command} ${args.map(a => this.shellEscape(a)).join(' ')}`
      : command;

    // Safety guard check — evaluate the full command line
    if (this.safetyGuard) {
      const safetyContext: CommandContext = {
        workingDirectory: cwd,
        workspacePath: this.workspaceRoot,
      };
      // Extract base command for pattern matching
      const baseCommand = command.split(/\s+/)[0];
      const effectiveArgs = args.length > 0
        ? args
        : command.split(/\s+/).slice(1);
      const decision = await this.safetyGuard.evaluate(baseCommand, effectiveArgs, safetyContext);

      if (decision.action === 'block') {
        return Result.ok(
          ToolResult.success({
            stdout: '',
            stderr: `BLOCKED: ${decision.reason}` +
              (decision.suggestedAlternative ? `\nSuggestion: ${decision.suggestedAlternative}` : ''),
            exitCode: 126,
            timedOut: false,
            blocked: true,
          })
        );
      }

      if (decision.action === 'approve') {
        if (this.approvalProvider) {
          const approved = await this.approvalProvider.requestApproval({
            command,
            args,
            reason: decision.reason,
          });
          if (!approved) {
            return Result.ok(
              ToolResult.success({
                stdout: '',
                stderr: `DENIED: User denied approval for "${command} ${args.join(' ')}"`,
                exitCode: 126,
                timedOut: false,
                denied: true,
              })
            );
          }
          // User approved — fall through to execution
        } else {
          // No approval provider — return approval-required status
          return Result.ok(
            ToolResult.success({
              stdout: '',
              stderr: `APPROVAL REQUIRED: ${decision.reason}. ` +
                `Command: ${command} ${args.join(' ')}`,
              exitCode: 126,
              timedOut: false,
              approvalRequired: true,
            })
          );
        }
      }
    }

    try {
      if (params.stdin !== undefined) {
        // Use spawn with shell for stdin piping
        return await this.executeWithStdin(fullCommand, cwd, timeout, params.stdin);
      }

      const options = {
        cwd,
        timeout,
        maxBuffer: MAX_OUTPUT_BYTES,
        env: { ...process.env },
        shell: '/bin/sh',
      };

      const { stdout, stderr } = await execAsync(fullCommand, options);

      return Result.ok(
        ToolResult.success({
          stdout: stdout ?? '',
          stderr: stderr ?? '',
          exitCode: 0,
          timedOut: false,
        })
      );
    } catch (error) {
      const err = error as ExecException & { stdout?: string; stderr?: string };

      // Command ran but exited with non-zero code
      if (err.code !== undefined && typeof err.code === 'number' || err.killed !== undefined) {
        return Result.ok(
          ToolResult.success({
            stdout: err.stdout ?? '',
            stderr: err.stderr ?? '',
            exitCode: typeof err.code === 'number' ? err.code : 1,
            timedOut: err.killed === true,
          })
        );
      }

      // Command not found or other OS error
      if (err.code === 'ENOENT') {
        return Result.ok(
          ToolResult.success({
            stdout: '',
            stderr: `Command not found: ${command}`,
            exitCode: 127,
            timedOut: false,
          })
        );
      }

      return Result.fail(err);
    }
  }

  /**
   * Escape a string for safe inclusion in a shell command.
   * Wraps in single quotes, escaping any embedded single quotes.
   */
  private shellEscape(arg: string): string {
    // If arg has no special chars, return as-is
    if (/^[a-zA-Z0-9_./:@=-]+$/.test(arg)) {
      return arg;
    }
    return `'${arg.replace(/'/g, "'\\''")}'`;
  }

  private executeWithStdin(
    fullCommand: string,
    cwd: string,
    timeout: number,
    stdin: string,
  ): Promise<Result<ToolResult, Error>> {
    return new Promise((resolve) => {
      const child = spawn(fullCommand, {
        cwd,
        timeout,
        env: { ...process.env },
        shell: '/bin/sh',
      });

      let stdout = '';
      let stderr = '';
      let timedOut = false;

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });

      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });

      child.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'ENOENT') {
          resolve(Result.ok(ToolResult.success({
            stdout: '',
            stderr: `Command not found: ${fullCommand}`,
            exitCode: 127,
            timedOut: false,
          })));
        } else {
          resolve(Result.fail(err));
        }
      });

      child.on('close', (code: number | null, signal: string | null) => {
        if (signal === 'SIGTERM') {
          timedOut = true;
        }
        resolve(Result.ok(ToolResult.success({
          stdout,
          stderr,
          exitCode: code ?? 1,
          timedOut,
        })));
      });

      child.stdin.write(stdin);
      child.stdin.end();
    });
  }
}
