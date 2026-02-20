/**
 * CLI slice - Command-line interface and command routing.
 * Public API for CLI operations.
 */

export { BaseCommand } from './commands/BaseCommand';
export { StartCommand } from './commands/StartCommand';
export { PluginsCommand } from './commands/PluginsCommand';
export { ConfigCommand } from './commands/ConfigCommand';
export { CommandRouter } from './CommandRouter';

export type { StartCommandOptions } from './commands/StartCommand';
export type { PluginsCommandOptions } from './commands/PluginsCommand';
export type { ConfigCommandOptions, ConfigShowOptions, ConfigInitOptions } from './commands/ConfigCommand';
