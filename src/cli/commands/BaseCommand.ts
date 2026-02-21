/**
 * Base Command - Abstract base class for all CLI commands
 * 
 * Defines the interface that all commands must implement.
 * Commands follow the FCIS pattern: pure validation logic in core,
 * I/O delegated to orchestrators and repositories.
 * 
 * @module cli/commands/BaseCommand
 */

import { Command as CommanderCommand } from 'commander';
import { Result } from '../../core/types/Result.js';

/**
 * Abstract base class for CLI commands
 * 
 * Each command must provide:
 * - name: Unique command identifier
 * - description: Human-readable description
 * - configure: Method to set up commander options/arguments
 * - execute: Method to run the command logic
 * 
 * @example
 * ```typescript
 * export class MyCommand extends BaseCommand {
 *   readonly name = 'my-command';
 *   readonly description = 'Does something useful';
 * 
 *   configure(program: CommanderCommand): CommanderCommand {
 *     return program
 *       .option('-o, --option <value>', 'Some option');
 *   }
 * 
 *   async execute(options: any): Promise<Result<void, Error>> {
 *     // Command logic here
 *     return Result.ok(undefined);
 *   }
 * }
 * ```
 */
export abstract class BaseCommand {
  /**
   * Unique command name (e.g., 'start', 'plugins', 'config')
   */
  abstract readonly name: string;

  /**
   * Human-readable command description
   */
  abstract readonly description: string;

  /**
   * Configure the commander Command instance
   * Add options, arguments, and subcommands here
   * 
   * @param program - Commander Command instance
   * @returns Configured Command instance
   */
  abstract configure(program: CommanderCommand): CommanderCommand;

  /**
   * Execute the command with parsed options
   * 
   * @param options - Parsed command-line options
   * @param args - Additional positional arguments
   * @returns Result indicating success or failure
   */
  abstract execute(options: unknown, ...args: unknown[]): Promise<Result<void, Error>>;
}
