import { Plugin } from '../entities/Plugin.js';
import { PluginId } from '../value-objects/PluginId.js';
import { Result } from '../../../core/types/Result.js';
import { Option } from '../../../core/types/Option.js';

/**
 * Plugin repository interface (abstraction)
 * 
 * Defines the contract for plugin storage and retrieval.
 * Implementations can use filesystem, database, or remote sources.
 * 
 * This interface follows the Dependency Inversion Principle:
 * high-level modules depend on this abstraction, not on concrete implementations.
 * 
 * @example
 * ```typescript
 * class LoadPluginHandler {
 *   constructor(private readonly repository: IPluginRepository) {}
 *   
 *   async handle(command: LoadPluginCommand): Promise<Result<Plugin, Error>> {
 *     return this.repository.loadByPath(command.pluginPath);
 *   }
 * }
 * ```
 */
export interface IPluginRepository {
  /**
   * Discover all available plugins from configured search paths
   * 
   * Scans the provided directories for plugin manifests (skill.json)
   * and returns all valid plugins found. Invalid plugins are skipped
   * with warnings logged.
   * 
   * @param searchPaths - Array of directory paths to scan
   * @returns Result containing array of discovered plugins or error
   * 
   * **Behavior:**
   * - Scans each directory recursively (one level deep)
   * - Looks for skill.json files
   * - Validates each manifest
   * - Skips invalid plugins with warnings
   * - Returns empty array if no plugins found
   * - Succeeds even if some paths don't exist
   * 
   * **Error conditions:**
   * - Fails only on critical errors (e.g., permission denied, I/O errors)
   * - Invalid manifests are skipped, not failed
   * 
   * @example
   * ```typescript
   * const result = await repository.discoverAll([
   *   '/home/user/.openclaw/skills',
   *   './workspace/skills'
   * ]);
   * 
   * if (result.isSuccess()) {
   *   const plugins = result.getValue();
   *   console.log(`Found ${plugins.length} plugins`);
   * }
   * ```
   */
  discoverAll(searchPaths: string[]): Promise<Result<Plugin[], Error>>;

  /**
   * Load a specific plugin by its filesystem path
   * 
   * Reads the plugin manifest, validates it, and creates a Plugin entity.
   * Does not load tools or start MCP servers (those are separate operations).
   * 
   * @param path - Absolute path to plugin directory
   * @returns Result containing loaded Plugin or error
   * 
   * **Behavior:**
   * - Reads skill.json from plugin directory
   * - Parses and validates manifest
   * - Creates Plugin entity
   * - Does not load instructions (SKILL.md) or tools
   * - Does not save to repository (caller must call save())
   * 
   * **Error conditions:**
   * - skill.json not found → Failure
   * - skill.json is malformed JSON → Failure
   * - Manifest validation fails → Failure
   * - Permission denied → Failure
   * 
   * @example
   * ```typescript
   * const result = await repository.loadByPath('/plugins/weather');
   * 
   * if (result.isSuccess()) {
   *   const plugin = result.getValue();
   *   await repository.save(plugin);
   * }
   * ```
   */
  loadByPath(path: string): Promise<Result<Plugin, Error>>;

  /**
   * Find a plugin by its unique identifier
   * 
   * Searches the repository's in-memory cache for a plugin with the given ID.
   * Returns Option.none() if not found (not an error).
   * 
   * @param id - Plugin identifier
   * @returns Result containing Option with plugin or none
   * 
   * **Behavior:**
   * - Searches in-memory cache only
   * - Returns Option.none() if not found (not an error)
   * - Does not trigger filesystem lookup
   * - Fast lookup (O(1))
   * 
   * **Error conditions:**
   * - Should not fail under normal conditions
   * - Returns Result.ok(Option.none()) for not found
   * 
   * @example
   * ```typescript
   * const result = await repository.findById(pluginId);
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
  findById(id: PluginId): Promise<Result<Option<Plugin>, Error>>;

  /**
   * Save or update a plugin in the repository
   * 
   * Stores the plugin in the repository's in-memory cache.
   * If a plugin with the same ID exists, it is replaced.
   * 
   * @param plugin - Plugin to save
   * @returns Result indicating success or error
   * 
   * **Behavior:**
   * - Stores plugin in in-memory cache
   * - Replaces existing plugin with same ID
   * - Does not persist to filesystem
   * - Fast operation (O(1))
   * 
   * **Error conditions:**
   * - Should not fail under normal conditions
   * 
   * @example
   * ```typescript
   * const result = await repository.save(plugin);
   * 
   * if (result.isSuccess()) {
   *   console.log('Plugin saved');
   * }
   * ```
   */
  save(plugin: Plugin): Promise<Result<void, Error>>;

  /**
   * Get all plugins currently loaded in the repository
   * 
   * Returns all plugins from the in-memory cache.
   * 
   * @returns Result containing array of all plugins
   * 
   * **Behavior:**
   * - Returns all plugins from in-memory cache
   * - Returns empty array if no plugins loaded
   * - Does not trigger discovery
   * 
   * **Error conditions:**
   * - Should not fail under normal conditions
   * 
   * @example
   * ```typescript
   * const result = await repository.getAll();
   * 
   * if (result.isSuccess()) {
   *   const plugins = result.getValue();
   *   console.log(`Loaded plugins: ${plugins.length}`);
   * }
   * ```
   */
  getAll(): Promise<Result<Plugin[], Error>>;
}
