/**
 * Config Command - Manage configuration (show, init)
 * 
 * Provides subcommands for configuration management:
 * - show: Display current configuration
 * - init: Initialize default configuration file
 * 
 * @module cli/commands/ConfigCommand
 */

import { Command as CommanderCommand } from 'commander';
import { BaseCommand } from './BaseCommand.js';
import { Result } from '../../core/types/Result.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { IPlatformPaths } from '../../core/interfaces/IPlatformPaths.js';
import { AppConfig, defaultConfig } from '../../core/config/AppConfig.js';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * Options for config command
 */
export interface ConfigCommandOptions {
  // No top-level options currently
}

/**
 * Options for config show subcommand
 */
export interface ConfigShowOptions {
  path?: string;
}

/**
 * Options for config init subcommand
 */
export interface ConfigInitOptions {
  force?: boolean;
}

/**
 * Config Command - Manage application configuration
 * 
 * @example
 * ```bash
 * openclaw-lite config show
 * openclaw-lite config show --path agent.model.defaultModel
 * openclaw-lite config init
 * openclaw-lite config init --force
 * ```
 */
export class ConfigCommand extends BaseCommand {
  readonly name = 'config';
  readonly description = 'Manage configuration (show, init)';

  constructor(
    private readonly config: AppConfig,
    private readonly platformPaths: IPlatformPaths,
    private readonly logger: ILogger
  ) {
    super();
  }

  configure(program: CommanderCommand): CommanderCommand {
    const configCmd = program;

    // Add 'show' subcommand
    configCmd
      .command('show')
      .description('Display current configuration')
      .option('-p, --path <path>', 'Show specific config path (e.g., agent.model.defaultModel)')
      .action(async (options: ConfigShowOptions) => {
        const result = await this.handleShow(options);
        if (result.isFailure()) {
          console.error(`Error: ${result.getError().message}`);
          process.exit(1);
        }
      });

    // Add 'init' subcommand
    configCmd
      .command('init')
      .description('Initialize default configuration file')
      .option('-f, --force', 'Overwrite existing configuration file')
      .action(async (options: ConfigInitOptions) => {
        const result = await this.handleInit(options);
        if (result.isFailure()) {
          console.error(`Error: ${result.getError().message}`);
          process.exit(1);
        }
      });

    return configCmd;
  }

  async execute(_options: ConfigCommandOptions): Promise<Result<void, Error>> {
    // This method is called when 'openclaw-lite config' is run without subcommand
    // Commander will handle showing help automatically
    return Result.ok(undefined);
  }

  /**
   * Handle the 'show' subcommand
   */
  private async handleShow(options: ConfigShowOptions): Promise<Result<void, Error>> {
    try {
      this.logger.debug('Executing config show command', options as Record<string, unknown>);

      if (options.path) {
        // Show specific config path
        const value = this.getConfigValueByPath(this.config, options.path);
        if (value === undefined) {
          const error = new Error(`Config path not found: ${options.path}`);
          return Result.fail(error);
        }
        console.log(JSON.stringify(value, null, 2));
      } else {
        // Show full config
        console.log('\n📋 Current Configuration:\n');
        console.log(JSON.stringify(this.config, null, 2));
        console.log('');
      }

      return Result.ok(undefined);
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to show config', err);
      return Result.fail(err);
    }
  }

  /**
   * Handle the 'init' subcommand
   */
  private async handleInit(options: ConfigInitOptions): Promise<Result<void, Error>> {
    try {
      this.logger.info('Executing config init command', options as Record<string, unknown>);

      const configDir = this.platformPaths.getConfigDir();
      const configPath = path.join(configDir, 'config.json');

      // Check if config file already exists
      let fileExists = false;
      try {
        await fs.access(configPath);
        fileExists = true;
      } catch {
        // File doesn't exist, which is fine
      }

      if (fileExists && !options.force) {
        const error = new Error(
          `Configuration file already exists at ${configPath}\n` +
          `Use --force to overwrite`
        );
        return Result.fail(error);
      }

      // Ensure config directory exists
      await fs.mkdir(configDir, { recursive: true });

      // Create default config
      const config = defaultConfig();
      const configJson = JSON.stringify(config, null, 2);

      // Write config file
      await fs.writeFile(configPath, configJson, 'utf-8');

      console.log(`\n✅ Configuration file ${fileExists ? 'updated' : 'created'}: ${configPath}\n`);
      console.log('Default configuration:');
      console.log(configJson);
      console.log('');

      this.logger.info('Config file initialized', { path: configPath });

      return Result.ok(undefined);
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to initialize config', err);
      return Result.fail(err);
    }
  }

  /**
   * Get config value by dot-separated path
   * @example getConfigValueByPath(config, 'agent.model.defaultModel') => 'gpt-5'
   */
  private getConfigValueByPath(obj: any, path: string): any {
    const parts = path.split('.');
    let current = obj;

    for (const part of parts) {
      if (current && typeof current === 'object' && part in current) {
        current = current[part];
      } else {
        return undefined;
      }
    }

    return current;
  }
}
