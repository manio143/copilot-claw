/**
 * ScriptTool - Tool that executes external command-line programs
 * 
 * Executes shell commands defined in plugin manifests.
 * Supports stdin or args input, and JSON or text output.
 * 
 * @example
 * ```typescript
 * const tool = new ScriptTool(
 *   'echo',
 *   'Echo a message',
 *   ['echo'],
 *   { type: 'object', properties: { message: { type: 'string' } } },
 *   PluginId.create('test-plugin'),
 *   { input: 'args', output: 'text' }
 * );
 * 
 * const result = await tool.execute({ message: 'Hello' });
 * ```
 */

import { ITool } from '../../tools/domain/interfaces/ITool.js';
import { Result } from '../../core/types/Result.js';
import { ToolResult } from '../../tools/domain/value-objects/ToolResult.js';
import { PluginId } from './value-objects/PluginId.js';
import { JSONSchema } from '../../tools/domain/types/JSONSchema.js';
import { spawn } from 'child_process';
import { IUserApprovalProvider } from '../../tools/builtin/IUserApprovalProvider.js';

export interface ScriptToolOptions {
  /** How to pass input: 'stdin' or 'args' */
  input?: 'stdin' | 'args';
  
  /** Expected output format: 'json' or 'text' */
  output?: 'json' | 'text';
  
  /** Working directory for command execution */
  cwd?: string;
  
  /** Environment variables */
  env?: Record<string, string>;
  
  /** Timeout in milliseconds (default: 30000) */
  timeoutMs?: number;

  /** Optional approval provider for gated execution */
  approvalProvider?: IUserApprovalProvider;
}

export class ScriptTool implements ITool {
  readonly name: string;
  readonly description: string;
  readonly schema: JSONSchema;
  readonly pluginId: PluginId;
  
  private readonly command: string[];
  private readonly options: ScriptToolOptions;
  private readonly approvalProvider?: IUserApprovalProvider;

  constructor(
    name: string,
    description: string,
    command: string[],
    schema: JSONSchema,
    pluginId: PluginId,
    options: ScriptToolOptions = {}
  ) {
    this.name = name;
    this.description = description;
    this.command = command;
    this.schema = schema;
    this.pluginId = pluginId;
    this.options = {
      input: options.input || 'args',
      output: options.output || 'text',
      timeoutMs: options.timeoutMs || 30000,
      cwd: options.cwd,
      env: options.env,
      approvalProvider: options.approvalProvider,
    };
    this.approvalProvider = options.approvalProvider;
  }

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    try {
      const params = parameters as Record<string, unknown>;
      
      // Build command arguments
      const args = this.buildArguments(params);
      const [cmd, ...cmdArgs] = [...this.command, ...args];

      const approvalResult = await this.ensureApproved(cmd, cmdArgs);
      if (approvalResult) {
        return approvalResult;
      }

      return new Promise((resolve) => {
        const child = spawn(cmd, cmdArgs, {
          cwd: this.options.cwd,
          env: { ...process.env, ...this.options.env },
          stdio: ['pipe', 'pipe', 'pipe'],
        });

        let stdout = '';
        let stderr = '';
        let timedOut = false;

        const timeout = setTimeout(() => {
          timedOut = true;
          child.kill('SIGTERM');
          resolve(Result.fail(new Error(`Tool execution timed out after ${this.options.timeoutMs}ms`)));
        }, this.options.timeoutMs);

        child.stdout?.on('data', (data) => {
          stdout += data.toString();
        });

        child.stderr?.on('data', (data) => {
          stderr += data.toString();
        });

        // Send input via stdin if configured
        if (this.options.input === 'stdin' && child.stdin) {
          child.stdin.write(JSON.stringify(params));
          child.stdin.end();
        }

        child.on('error', (error) => {
          clearTimeout(timeout);
          if (!timedOut) {
            resolve(Result.fail(error));
          }
        });

        child.on('close', (code) => {
          clearTimeout(timeout);
          if (timedOut) {
            return; // Already resolved with timeout error
          }

          if (code !== 0) {
            resolve(Result.fail(new Error(`Command exited with code ${code}: ${stderr || stdout}`)));
            return;
          }

          // Parse output based on format
          try {
            const data = this.parseOutput(stdout);
            resolve(Result.ok(ToolResult.success(data)));
          } catch (error) {
            resolve(Result.fail(error as Error));
          }
        });
      });
    } catch (error) {
      return Result.fail(error as Error);
    }
  }

  private async ensureApproved(command: string, args: string[]): Promise<Result<ToolResult, Error> | null> {
    const reason = `Plugin tool "${this.name}" from "${this.pluginId.value}" requires approval`;

    if (!this.approvalProvider) {
      return Result.ok(ToolResult.success({
        stdout: '',
        stderr: `APPROVAL REQUIRED: ${reason}. Command: ${command} ${args.join(' ')}`,
        exitCode: 126,
        timedOut: false,
        approvalRequired: true,
      }));
    }

    const approved = await this.approvalProvider.requestApproval({
      command,
      args,
      reason,
    });

    if (!approved) {
      return Result.ok(ToolResult.success({
        stdout: '',
        stderr: `DENIED: User denied approval for "${command} ${args.join(' ')}"`,
        exitCode: 126,
        timedOut: false,
        denied: true,
      }));
    }

    return null;
  }

  /**
   * Build command arguments from parameters
   */
  private buildArguments(params: Record<string, unknown>): string[] {
    if (this.options.input === 'stdin') {
      return []; // Parameters sent via stdin
    }

    // Convert parameters to command-line arguments
    const args: string[] = [];
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        args.push(`--${key}`);
        args.push(String(value));
      }
    }
    return args;
  }

  /**
   * Parse command output based on format
   */
  private parseOutput(output: string): unknown {
    if (this.options.output === 'json') {
      return JSON.parse(output.trim());
    }
    return output.trim();
  }
}
