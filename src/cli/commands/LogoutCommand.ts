/**
 * Logout Command - Remove GitHub Copilot authentication
 * 
 * Removes stored credentials from ~/.copilot/config.json
 * 
 * @module cli/commands/LogoutCommand
 */

import { Command as CommanderCommand } from 'commander';
import { BaseCommand } from './BaseCommand.js';
import { Result } from '../../core/types/Result.js';
import { ICopilotAuthService } from '../../agent/domain/interfaces/ICopilotAuthService.js';
import { ILogger } from '../../core/interfaces/ILogger.js';

/**
 * Options for logout command
 */
export interface LogoutCommandOptions {
  // No options currently
}

/**
 * Logout Command - Remove GitHub Copilot authentication
 * 
 * Clears stored credentials. After logout, you'll need to run
 * 'openclaw-lite login' again to use Copilot features.
 * 
 * @example
 * ```bash
 * openclaw-lite logout
 * ```
 */
export class LogoutCommand extends BaseCommand {
  readonly name = 'logout';
  readonly description = 'Logout from GitHub Copilot';

  constructor(
    private readonly authService: ICopilotAuthService,
    private readonly logger: ILogger
  ) {
    super();
  }

  configure(program: CommanderCommand): CommanderCommand {
    return program;
    // No options for now
  }

  async execute(_options: LogoutCommandOptions): Promise<Result<void, Error>> {
    try {
      this.logger.info('Executing logout command');

      // Check if authenticated
      const status = await this.authService.getStatus();
      if (status.isSuccess() && !status.getValue().authenticated) {
        console.log('\n✅ Not currently authenticated.\n');
        console.log('To login: openclaw-lite login\n');
        return Result.ok(undefined);
      }

      // Display current user info
      if (status.isSuccess() && status.getValue().authenticated) {
        const authStatus = status.getValue();
        console.log(`\nLogging out ${authStatus.username} (${authStatus.host})...\n`);
      }

      // Perform logout
      const logoutResult = await this.authService.logout();
      
      if (logoutResult.isFailure()) {
        const error = logoutResult.getError();
        this.logger.error('Logout failed', error);
        console.error(`\n❌ Logout failed: ${error.message}\n`);
        return Result.fail(error);
      }

      console.log('✅ Successfully logged out.\n');
      console.log('To login again: openclaw-lite login\n');
      
      this.logger.info('Logout successful');

      return Result.ok(undefined);
    } catch (error) {
      const err = error as Error;
      this.logger.error('Logout command failed', err);
      console.error(`\n❌ Error: ${err.message}\n`);
      return Result.fail(err);
    }
  }
}
