/**
 * Login Command - Authenticate with GitHub Copilot
 * 
 * Initiates OAuth device flow for GitHub Copilot authentication.
 * Credentials are stored in ~/.copilot/config.json
 * 
 * @module cli/commands/LoginCommand
 */

import { Command as CommanderCommand } from 'commander';
import { BaseCommand } from './BaseCommand.js';
import { Result } from '../../core/types/Result.js';
import { ICopilotAuthService } from '../../agent/domain/interfaces/ICopilotAuthService.js';
import { ILogger } from '../../core/interfaces/ILogger.js';

/**
 * Options for login command
 */
export interface LoginCommandOptions {
  // Future: could add options like --host for GHE
}

/**
 * Login Command - Authenticate with GitHub Copilot
 * 
 * Starts OAuth device flow for authentication. The user will be prompted
 * to visit a URL and enter a code in their browser.
 * 
 * @example
 * ```bash
 * openclaw-lite login
 * ```
 */
export class LoginCommand extends BaseCommand {
  readonly name = 'login';
  readonly description = 'Authenticate with GitHub Copilot';

  constructor(
    private readonly authService: ICopilotAuthService,
    private readonly logger: ILogger
  ) {
    super();
  }

  configure(program: CommanderCommand): CommanderCommand {
    return program;
    // No options for now
    // Future: could add --host for GHE
  }

  async execute(_options: LoginCommandOptions): Promise<Result<void, Error>> {
    try {
      this.logger.info('Executing login command');

      // Check if already authenticated
      const status = await this.authService.getStatus();
      if (status.isSuccess() && status.getValue().authenticated) {
        const authStatus = status.getValue();
        console.log(`\n✅ Already authenticated as ${authStatus.username} (${authStatus.host})\n`);
        console.log('To logout: openclaw-lite logout\n');
        return Result.ok(undefined);
      }

      // Start login flow
      console.log('\n🔐 Starting GitHub Copilot login...\n');
      
      const loginResult = await this.authService.login();
      
      if (loginResult.isFailure()) {
        const error = loginResult.getError();
        this.logger.error('Login failed', error);
        console.error(`\n❌ Login failed: ${error.message}\n`);
        return Result.fail(error);
      }

      // Login process completed successfully
      // Verify authentication
      const newStatus = await this.authService.getStatus();
      if (newStatus.isSuccess() && newStatus.getValue().authenticated) {
        const authStatus = newStatus.getValue();
        console.log(`\n✅ Successfully authenticated as ${authStatus.username}\n`);
        this.logger.info('Login successful', {
          username: authStatus.username,
          host: authStatus.host,
        });
      } else {
        // Login process exited but still not authenticated
        // This could mean user cancelled or there was an error
        console.log('\n⚠️  Login process completed but authentication not verified.\n');
        console.log('Please try again with: openclaw-lite login\n');
      }

      return Result.ok(undefined);
    } catch (error) {
      const err = error as Error;
      this.logger.error('Login command failed', err);
      console.error(`\n❌ Error: ${err.message}\n`);
      return Result.fail(err);
    }
  }
}
