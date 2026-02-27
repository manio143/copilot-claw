/**
 * CLIApprovalProvider — Interactive y/n approval prompt in the terminal.
 *
 * When the safety guard requires user approval for a command,
 * this provider displays the command and reason, then waits for
 * the user to approve or deny.
 */

import * as readline from 'readline';
import { IUserApprovalProvider, ApprovalRequest } from '../tools/builtin/IUserApprovalProvider.js';

const DEFAULT_TIMEOUT_MS = 60_000;

export class CLIApprovalProvider implements IUserApprovalProvider {
  private readonly timeoutMs: number;

  constructor(timeoutMs?: number) {
    this.timeoutMs = timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async requestApproval(request: ApprovalRequest): Promise<boolean> {
    return new Promise((resolve) => {
      const cmdStr = [request.command, ...request.args].join(' ');

      process.stderr.write('\n');
      process.stderr.write('┌─ Command Approval Required ─────────────────────\n');
      process.stderr.write(`│ Command: ${cmdStr}\n`);
      process.stderr.write(`│ Reason:  ${request.reason}\n`);
      process.stderr.write('└──────────────────────────────────────────────────\n');
      process.stderr.write('  Approve? [y/N] ');

      // Use raw mode when available: single keypress, no Enter required, no double echo
      if (process.stdin.isTTY && typeof (process.stdin as NodeJS.ReadStream).setRawMode === 'function') {
        const stdin = process.stdin as NodeJS.ReadStream & { setRawMode(mode: boolean): NodeJS.ReadStream };
        const wasRaw = stdin.isRaw ?? false;
        stdin.setRawMode(true);
        stdin.resume();
        stdin.setEncoding('utf8');

        let handled = false;

        const cleanup = () => {
          if (handled) return;
          handled = true;
          clearTimeout(timer);
          stdin.removeListener('data', onData);
          stdin.setRawMode(wasRaw);
          stdin.pause();
        };

        const onData = (key: string) => {
          cleanup();
          // Echo the key and move to next line
          process.stderr.write(key + '\n');
          const approved = key.toLowerCase() === 'y';
          if (approved) {
            process.stderr.write('  ✅ Approved\n');
          } else {
            process.stderr.write('  ❌ Denied\n');
          }
          resolve(approved);
        };

        const timer = setTimeout(() => {
          cleanup();
          process.stderr.write('\n⏰ Approval timed out — command denied.\n');
          resolve(false);
        }, this.timeoutMs);

        stdin.once('data', onData);
      } else {
        // Fallback for non-TTY: readline without terminal echo (prompt already written above)
        const rl = readline.createInterface({
          input: process.stdin,
          output: process.stderr,
          terminal: false,
        });

        const timer = setTimeout(() => {
          rl.close();
          process.stderr.write('\n⏰ Approval timed out — command denied.\n');
          resolve(false);
        }, this.timeoutMs);

        rl.once('line', (answer) => {
          clearTimeout(timer);
          rl.close();
          const approved = answer.trim().toLowerCase() === 'y' || answer.trim().toLowerCase() === 'yes';
          if (approved) {
            process.stderr.write('  ✅ Approved\n');
          } else {
            process.stderr.write('  ❌ Denied\n');
          }
          resolve(approved);
        });
      }
    });
  }
}
