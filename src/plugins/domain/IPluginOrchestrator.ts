import { Plugin } from './entities/Plugin.js';
import { PluginId } from './value-objects/PluginId.js';
import { Result } from '../../core/types/Result.js';
import { Option } from '../../core/types/Option.js';
import { PluginError } from '../../core/errors/PluginError.js';

/**
 * Plugin Orchestrator interface
 * 
 * High-level interface for plugin operations.
 * Coordinates plugin discovery, loading, and hot-reload management.
 * 
 * @example
 * ```typescript
 * const orchestrator = Container.resolve<IPluginOrchestrator>(Tokens.IPluginOrchestrator);
 * 
 * // Load a plugin
 * await orchestrator.loadPlugin('/path/to/plugin');
 * 
 * // Enable hot-reload
 * await orchestrator.enableHotReload();
 * 
 * // Discover and load all plugins
 * await orchestrator.discoverAndLoadAll();
 * ```
 */
export interface IPluginOrchestrator {
  /**
   * Load a plugin from a filesystem path
   * 
   * @param pluginPath - Absolute path to plugin directory
   * @returns Result containing loaded Plugin or error
   */
  loadPlugin(pluginPath: string): Promise<Result<Plugin, Error>>;

  /**
   * List all loaded plugins
   * 
   * @returns Result containing array of plugins or error
   */
  listPlugins(): Promise<Result<Plugin[], Error>>;

  /**
   * Find a plugin by its unique identifier
   * 
   * @param id - Plugin identifier (or string name)
   * @returns Result containing Option with plugin or none if not found
   */
  findPlugin(id: PluginId | string): Promise<Result<Option<Plugin>, Error>>;

  /**
   * Discovers, validates, and loads all plugins from configured locations.
   * 
   * @returns Result with loaded plugins or error
   */
  discoverAndLoadAll(): Promise<Result<Plugin[], Error>>;

  /**
   * Enable hot-reload by watching plugin directories
   * 
   * Starts watching all configured plugin directories for changes.
   * When changes are detected, affected plugins are automatically reloaded.
   * 
   * @returns Success or error
   * 
   * @example
   * ```typescript
   * const result = await orchestrator.enableHotReload();
   * if (result.isSuccess()) {
   *   console.log('Hot-reload enabled');
   * }
   * ```
   */
  enableHotReload(): Promise<Result<void, PluginError>>;

  /**
   * Disable hot-reload and stop watching
   * 
   * Stops watching plugin directories and cleans up watcher resources.
   * 
   * @returns Success or error
   * 
   * @example
   * ```typescript
   * await orchestrator.disableHotReload();
   * ```
   */
  disableHotReload(): Promise<Result<void, PluginError>>;

  /**
   * Reload a specific plugin by path
   * 
   * Unloads the existing plugin and reloads it from the filesystem.
   * If the plugin wasn't loaded, it will be loaded.
   * 
   * @param pluginPath - Path to plugin directory or file that changed
   * @returns Success or error
   * 
   * @example
   * ```typescript
   * // Called automatically by hot-reload watcher
   * const result = await orchestrator.reloadPlugin('/plugins/weather/skill.json');
   * ```
   */
  reloadPlugin(pluginPath: string): Promise<Result<void, PluginError>>;

  /**
   * Check if hot-reload is currently enabled
   * 
   * @returns true if hot-reload is active, false otherwise
   */
  isHotReloadEnabled(): boolean;
}
