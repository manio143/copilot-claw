import { PluginId } from '../value-objects/PluginId.js';
import { PluginManifest } from './PluginManifest.js';

/**
 * Plugin entity
 * 
 * Represents a loaded plugin with its manifest, location, and loaded tools.
 * Immutable aggregate root for the plugin domain.
 * 
 * @example
 * ```typescript
 * const plugin = Plugin.create(
 *   PluginId.create('weather'),
 *   manifest,
 *   '/path/to/plugin',
 *   [tool1, tool2]
 * );
 * 
 * console.log(plugin.name); // 'weather'
 * console.log(plugin.isType('skill')); // true
 * ```
 */
export class Plugin {
  private constructor(
    public readonly id: PluginId,
    public readonly manifest: PluginManifest,
    public readonly path: string,
    public readonly tools: unknown[],
    public readonly loadedAt: Date
  ) {}

  /**
   * Create a new plugin entity
   * 
   * @param id - Unique plugin identifier
   * @param manifest - Plugin manifest (from skill.json)
   * @param path - Absolute path to plugin directory
   * @param tools - Loaded tool instances (optional)
   * @returns New Plugin instance
   */
  static create(
    id: PluginId,
    manifest: PluginManifest,
    path: string,
    tools: unknown[] = []
  ): Plugin {
    return new Plugin(id, manifest, path, tools, new Date());
  }

  /**
   * Get plugin name from manifest
   */
  get name(): string {
    return this.manifest.name;
  }

  /**
   * Get plugin version string from manifest
   */
  get version(): string {
    return this.manifest.versionString;
  }

  /**
   * Check if plugin is of a specific type
   * 
   * @param type - Plugin type to check
   * @returns True if plugin matches the type
   */
  isType(type: 'skill' | 'tool' | 'mcp' | 'hybrid'): boolean {
    return this.manifest.type === type;
  }

  /**
   * Get plugin description
   */
  get description(): string {
    return this.manifest.description;
  }

  /**
   * Check if plugin has tools
   */
  get hasTools(): boolean {
    return this.tools.length > 0 || this.manifest.tools.length > 0;
  }

  /**
   * Check if plugin has MCP servers
   */
  get hasMCPServers(): boolean {
    return this.manifest.mcpServers.length > 0;
  }

  /**
   * Check if plugin has instructions (SKILL.md)
   */
  get hasInstructions(): boolean {
    return this.manifest.skill !== undefined;
  }
}
