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
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stderr, // Use stderr so it doesn't mix with tool output
        terminal: true,
      });

      const cmdStr = [request.command, ...request.args].join(' ');

      process.stderr.write('\n');
      process.stderr.write('┌─ Command Approval Required ─────────────────────\n');
      process.stderr.write(`│ Command: ${cmdStr}\n`);
      process.stderr.write(`│ Reason:  ${request.reason}\n`);
      process.stderr.write('└──────────────────────────────────────────────────\n');

      const timer = setTimeout(() => {
        process.stderr.write('\n⏰ Approval timed out — command denied.\n');
        rl.close();
        resolve(false);
      }, this.timeoutMs);

      rl.question('  Approve? [y/N] ', (answer) => {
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
    });
  }
}
