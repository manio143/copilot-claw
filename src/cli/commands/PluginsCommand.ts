/**
 * Plugins Command - Manage plugins (list, load)
 * 
 * Provides subcommands for plugin management:
 * - list: List all loaded plugins
 * - load: Load a plugin from path
 * 
 * @module cli/commands/PluginsCommand
 */

import { Command as CommanderCommand } from 'commander';
import { BaseCommand } from './BaseCommand.js';
import { Result } from '../../core/types/Result.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ListPluginsHandler } from '../../plugins/application/queries/ListPluginsHandler.js';
import { ListPluginsQuery } from '../../plugins/application/queries/ListPluginsQuery.js';
import { LoadPluginHandler } from '../../plugins/application/commands/LoadPluginHandler.js';
import { LoadPluginCommand as LoadPluginCmd } from '../../plugins/application/commands/LoadPluginCommand.js';
import { IPluginOrchestrator } from '../../plugins/domain/IPluginOrchestrator.js';

/**
 * Options for plugins command
 */
export interface PluginsCommandOptions {
  // No top-level options currently
}

/**
 * Plugins Command - Manage plugin loading and listing
 * 
 * @example
 * ```bash
 * openclaw-lite plugins list
 * openclaw-lite plugins load /path/to/plugin
 * ```
 */
export class PluginsCommand extends BaseCommand {
  readonly name = 'plugins';
  readonly description = 'Manage plugins (list, load)';

  constructor(
    private readonly listPluginsHandler: ListPluginsHandler,
    private readonly loadPluginHandler: LoadPluginHandler,
    private readonly orchestrator: IPluginOrchestrator,
    private readonly logger: ILogger
  ) {
    super();
  }

  configure(program: CommanderCommand): CommanderCommand {
    // Create base plugins command
    const pluginsCmd = program;

    // Add 'list' subcommand
    pluginsCmd
      .command('list')
      .description('List all loaded plugins')
      .action(async () => {
        const result = await this.handleList();
        if (result.isFailure()) {
          console.error(`Error: ${result.getError().message}`);
          process.exit(1);
        }
      });

    // Add 'load' subcommand
    pluginsCmd
      .command('load <path>')
      .description('Load a plugin from the specified path')
      .action(async (path: string) => {
        const result = await this.handleLoad(path);
        if (result.isFailure()) {
          console.error(`Error: ${result.getError().message}`);
          process.exit(1);
        }
      });

    // Add 'reload' subcommand
    pluginsCmd
      .command('reload <path>')
      .description('Reload a plugin from the specified path')
      .action(async (path: string) => {
        const result = await this.handleReload(path);
        if (result.isFailure()) {
          console.error(`Error: ${result.getError().message}`);
          process.exit(1);
        }
      });

    // Add 'watch' subcommand
    pluginsCmd
      .command('watch')
      .description('Enable hot-reload (watch for plugin changes)')
      .action(async () => {
        const result = await this.handleWatch();
        if (result.isFailure()) {
          console.error(`Error: ${result.getError().message}`);
          process.exit(1);
        }
      });

    return pluginsCmd;
  }

  async execute(_options: PluginsCommandOptions): Promise<Result<void, Error>> {
    // This method is called when 'openclaw-lite plugins' is run without subcommand
    // Commander will handle showing help automatically
    return Result.ok(undefined);
  }

  /**
   * Handle the 'list' subcommand
   */
  private async handleList(): Promise<Result<void, Error>> {
    try {
      this.logger.debug('Executing plugins list command');

      const query = new ListPluginsQuery();
      const result = await this.listPluginsHandler.handle(query);

      if (result.isFailure()) {
        return Result.fail(result.getError());
      }

      const plugins = result.getValue();

      if (plugins.length === 0) {
        console.log('\nNo plugins loaded.\n');
      } else {
        console.log(`\n📦 Loaded Plugins (${plugins.length}):\n`);
        plugins.forEach((plugin, index) => {
          console.log(`${index + 1}. ${plugin.name} (v${plugin.version})`);
          console.log(`   ID: ${plugin.id.value}`);
          console.log(`   Tools: ${plugin.tools.length}`);
          if (plugin.tools.length > 0) {
            plugin.tools.forEach((tool: any) => {
              console.log(`     - ${tool.name}: ${tool.description}`);
            });
          }
          console.log('');
        });
      }

      return Result.ok(undefined);
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to list plugins', err);
      return Result.fail(err);
    }
  }

  /**
   * Handle the 'load' subcommand
   */
  private async handleLoad(path: string): Promise<Result<void, Error>> {
    try {
      this.logger.info('Executing plugins load command', { path });

      if (!path || path.trim() === '') {
        const error = new Error('Plugin path is required');
        return Result.fail(error);
      }

      console.log(`\n⏳ Loading plugin from: ${path}...\n`);

      const command = new LoadPluginCmd(path);
      const result = await this.loadPluginHandler.handle(command);

      if (result.isFailure()) {
        return Result.fail(result.getError());
      }

      const plugin = result.getValue();
      console.log(`✅ Plugin loaded successfully!\n`);
      console.log(`   Name: ${plugin.name}`);
      console.log(`   Version: ${plugin.version}`);
      console.log(`   ID: ${plugin.id.value}`);
      console.log(`   Tools: ${plugin.tools.length}`);
      if (plugin.tools.length > 0) {
        console.log('');
        plugin.tools.forEach((tool: any) => {
          console.log(`     - ${tool.name}: ${tool.description}`);
        });
      }
      console.log('');

      return Result.ok(undefined);
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to load plugin', err);
      return Result.fail(err);
    }
  }

  /**
   * Handle the 'reload' subcommand
   */
  private async handleReload(path: string): Promise<Result<void, Error>> {
    try {
      this.logger.info('Executing plugins reload command', { path });

      if (!path || path.trim() === '') {
        const error = new Error('Plugin path is required');
        return Result.fail(error);
      }

      console.log(`\n⏳ Reloading plugin from: ${path}...\n`);

      const result = await this.orchestrator.reloadPlugin(path);

      if (result.isFailure()) {
        return Result.fail(result.getError());
      }

      console.log(`✅ Plugin reloaded successfully!\n`);

      return Result.ok(undefined);
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to reload plugin', err);
      return Result.fail(err);
    }
  }

  /**
   * Handle the 'watch' subcommand
   */
  private async handleWatch(): Promise<Result<void, Error>> {
    try {
      this.logger.info('Executing plugins watch command');

      console.log('\n⏳ Enabling hot-reload...\n');

      const result = await this.orchestrator.enableHotReload();

      if (result.isFailure()) {
        return Result.fail(result.getError());
      }

      console.log('✅ Hot-reload enabled. Watching for changes...');
      console.log('Press Ctrl+C to stop\n');

      // Keep process alive
      await new Promise(() => {
        // This promise never resolves, keeping the process running
        // until user presses Ctrl+C
      });

      return Result.ok(undefined);
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to enable hot-reload', err);
      return Result.fail(err);
    }
  }
}
