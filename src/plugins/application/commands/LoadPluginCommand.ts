/**
 * Load Plugin Command
 * 
 * Simple data class representing the intent to load a plugin from a path.
 * 
 * @module plugins/application/commands/LoadPluginCommand
 */

/**
 * Command to load a plugin from the filesystem
 * 
 * @example
 * ```typescript
 * const command = new LoadPluginCommand('/path/to/plugin');
 * const result = await handler.handle(command);
 * ```
 */
export class LoadPluginCommand {
  constructor(
    /** Absolute path to the plugin directory */
    public readonly pluginPath: string
  ) {}
}
