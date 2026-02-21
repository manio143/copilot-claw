/**
 * CLI slice - Command-line interface and command routing.
 * Public API for CLI operations.
 */

export { BaseCommand } from './commands/BaseCommand.js';
export { StartCommand } from './commands/StartCommand.js';
export { PluginsCommand } from './commands/PluginsCommand.js';
export { ConfigCommand } from './commands/ConfigCommand.js';
export { CommandRouter } from './CommandRouter.js';

export type { StartCommandOptions } from './commands/StartCommand.js';
export type { PluginsCommandOptions } from './commands/PluginsCommand.js';
export type { ConfigCommandOptions, ConfigShowOptions, ConfigInitOptions } from './commands/ConfigCommand.js';
