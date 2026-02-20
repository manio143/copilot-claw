/**
 * Plugin Orchestrator
 * 
 * High-level facade for plugin operations.
 * Coordinates commands and queries to provide a clean API for the plugin slice.
 * 
 * @module plugins/application/PluginOrchestrator
 */

import { LoadPluginHandler } from './commands/LoadPluginHandler';
import { LoadPluginCommand } from './commands/LoadPluginCommand';
import { ListPluginsHandler } from './queries/ListPluginsHandler';
import { ListPluginsQuery } from './queries/ListPluginsQuery';
import { IPluginRepository } from '../domain/repositories/IPluginRepository';
import { Plugin } from '../domain/entities/Plugin';
import { PluginId } from '../domain/value-objects/PluginId';
import { Result } from '../../core/types/Result';
import { Option } from '../../core/types/Option';

/**
 * Plugin Orchestrator
 * 
 * Main entry point for plugin operations. Coordinates command and query handlers
 * to provide a clean, high-level API.
 * 
 * @example
 * ```typescript
 * const orchestrator = new PluginOrchestrator(
 *   loadPluginHandler,
 *   listPluginsHandler,
 *   pluginRepository
 * );
 * 
 * // Load a plugin
 * const loadResult = await orchestrator.loadPlugin('/path/to/plugin');
 * 
 * // List all plugins
 * const listResult = await orchestrator.listPlugins();
 * 
 * // Find a plugin by ID
 * const findResult = await orchestrator.findPlugin(pluginId);
 * ```
 */
export class PluginOrchestrator {
  constructor(
    private readonly loadPluginHandler: LoadPluginHandler,
    private readonly listPluginsHandler: ListPluginsHandler,
    private readonly pluginRepository: IPluginRepository
  ) {}

  /**
   * Load a plugin from a filesystem path
   * 
   * @param pluginPath - Absolute path to plugin directory
   * @returns Result containing loaded Plugin or error
   * 
   * @example
   * ```typescript
   * const result = await orchestrator.loadPlugin('/plugins/weather');
   * 
   * if (result.isSuccess()) {
   *   const plugin = result.getValue();
   *   console.log(`Loaded: ${plugin.name} v${plugin.version}`);
   * }
   * ```
   */
  async loadPlugin(pluginPath: string): Promise<Result<Plugin, Error>> {
    const command = new LoadPluginCommand(pluginPath);
    return this.loadPluginHandler.handle(command);
  }

  /**
   * List all loaded plugins
   * 
   * @returns Result containing array of plugins or error
   * 
   * @example
   * ```typescript
   * const result = await orchestrator.listPlugins();
   * 
   * if (result.isSuccess()) {
   *   const plugins = result.getValue();
   *   plugins.forEach(p => console.log(`${p.name}: ${p.description}`));
   * }
   * ```
   */
  async listPlugins(): Promise<Result<Plugin[], Error>> {
    const query = new ListPluginsQuery();
    return this.listPluginsHandler.handle(query);
  }

  /**
   * Find a plugin by its unique identifier
   * 
   * @param id - Plugin identifier (or string name)
   * @returns Result containing Option with plugin or none if not found
   * 
   * @example
   * ```typescript
   * const result = await orchestrator.findPlugin(pluginId);
   * 
   * if (result.isSuccess()) {
   *   const pluginOption = result.getValue();
   *   pluginOption.match(
   *     (plugin) => console.log(`Found: ${plugin.name}`),
   *     () => console.log('Plugin not found')
   *   );
   * }
   * ```
   */
  async findPlugin(id: PluginId | string): Promise<Result<Option<Plugin>, Error>> {
    const pluginId = typeof id === 'string' ? PluginId.create(id) : id;
    return this.pluginRepository.findById(pluginId);
  }
}
