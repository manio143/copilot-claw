/**
 * Command Router - Routes CLI commands using Commander
 * 
 * Central router that:
 * - Registers all commands
 * - Handles global flags (--help, --version)
 * - Routes to appropriate command based on argv
 * - Manages error handling and exit codes
 * 
 * @module cli/CommandRouter
 */

import { Command as CommanderCommand } from 'commander';
import { BaseCommand } from './commands/BaseCommand.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { Result } from '../core/types/Result.js';

/**
 * Command Router - Central CLI routing using Commander.js
 * 
 * @example
 * ```typescript
 * const router = new CommandRouter(logger);
 * router.register(startCommand);
 * router.register(pluginsCommand);
 * router.register(configCommand);
 * 
 * await router.route(process.argv);
 * ```
 */
export class CommandRouter {
  private program: CommanderCommand;
  private commands: Map<string, BaseCommand> = new Map();

  constructor(
    private readonly logger: ILogger,
    private readonly version: string
  ) {
    this.program = new CommanderCommand();
    this.configureProgram();
  }

  /**
   * Configure the root Commander program
   */
  private configureProgram(): void {
    this.program
      .name('openclaw-lite')
      .description('🤖 OpenClaw Lite - Lightweight AI agent platform')
      .version(this.version, '-v, --version', 'Output the version number')
      .helpOption('-h, --help', 'Display help for command')
      .configureHelp({
        sortSubcommands: true,
        sortOptions: true,
      });
  }

  /**
   * Register a command with the router
   * 
   * @param command - Command to register
   */
  register(command: BaseCommand): void {
    this.logger.debug(`Registering command: ${command.name}`);

    if (this.commands.has(command.name)) {
      throw new Error(`Command already registered: ${command.name}`);
    }

    this.commands.set(command.name, command);

    // Create a commander Command for this command
    const cmd = this.program
      .command(command.name)
      .description(command.description);

    // Let the command configure itself (add options, subcommands)
    command.configure(cmd);

    // Set the action handler
    cmd.action(async (options: unknown, ...args: unknown[]) => {
      const result = await this.executeCommand(command, options, ...args);
      if (result.isFailure()) {
        console.error(`\n❌ Error: ${result.getError().message}\n`);
        process.exit(1);
      }
    });
  }

  /**
   * Execute a command and handle errors
   * 
   * @param command - Command to execute
   * @param options - Parsed options
   * @param args - Additional arguments
   * @returns Result of command execution
   */
  private async executeCommand(
    command: BaseCommand,
    options: unknown,
    ...args: unknown[]
  ): Promise<Result<void, Error>> {
    try {
      this.logger.debug(`Executing command: ${command.name}`, { options, args });
      return await command.execute(options, ...args);
    } catch (error) {
      const err = error as Error;
      this.logger.error(`Command execution failed: ${command.name}`, err);
      return Result.fail(err);
    }
  }

  /**
   * Route command-line arguments
   * 
   * @param argv - Command-line arguments (process.argv)
   */
  async route(argv: string[]): Promise<void> {
    try {
      // Parse and execute
      await this.program.parseAsync(argv);
    } catch (error) {
      const err = error as Error;
      this.logger.error('Command routing failed', err);
      console.error(`\n❌ Error: ${err.message}\n`);
      process.exit(1);
    }
  }

  /**
   * Get registered commands (for testing)
   */
  getCommands(): Map<string, BaseCommand> {
    return this.commands;
  }

  /**
   * Get the commander program (for testing)
   */
  getProgram(): CommanderCommand {
    return this.program;
  }
}
