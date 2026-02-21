/**
 * IToolRegistry - Interface for tool storage and retrieval
 * 
 * The tool registry manages the collection of available tools.
 * It provides methods for registering, unregistering, and querying tools.
 * 
 * Implementations should:
 * - Prevent duplicate tool registration (same name)
 * - Publish events when tools are registered/unregistered
 * - Be thread-safe (or document thread-safety assumptions)
 * 
 * @example
 * ```typescript
 * const registry = container.resolve<IToolRegistry>('IToolRegistry');
 * 
 * // Register a tool
 * const result = await registry.register(weatherTool);
 * if (result.isSuccess()) {
 *   console.log('Tool registered');
 * }
 * 
 * // Get a tool
 * const toolResult = await registry.get('get_weather');
 * if (toolResult.isSuccess()) {
 *   const tool = toolResult.getValue();
 *   if (tool !== null) {
 *     console.log(`Found: ${tool.name}`);
 *   }
 * }
 * 
 * // List all tools
 * const listResult = await registry.list();
 * console.log(`Total tools: ${listResult.getValue().length}`);
 * ```
 */

import { Result } from '../../../core/types/Result.js';
import { PluginId } from '../../../plugins/domain/value-objects/PluginId.js';
import { ITool } from './ITool.js';

export interface IToolRegistry {
  /**
   * Register a tool
   * 
   * Adds the tool to the registry, making it available for invocation.
   * 
   * @param tool - The tool to register
   * @returns Result.ok on success, Result.fail if tool already exists
   * 
   * Events:
   * - Publishes ToolRegisteredEvent on success
   * 
   * Error cases:
   * - Tool with same name already registered
   */
  register(tool: ITool): Promise<Result<void, Error>>;

  /**
   * Unregister a tool by name
   * 
   * Removes the tool from the registry.
   * 
   * @param toolName - Name of the tool to unregister
   * @returns Result.ok on success, Result.fail if tool not found
   * 
   * Events:
   * - Publishes ToolUnregisteredEvent on success
   * 
   * Error cases:
   * - Tool with given name not found
   */
  unregister(toolName: string): Promise<Result<void, Error>>;

  /**
   * Get a tool by name
   * 
   * @param toolName - Name of the tool to retrieve
   * @returns Result containing the tool if found, null if not found
   * 
   * Note: Returns Result.ok(null) for missing tools (not Result.fail).
   * This follows the Option pattern - absence is not an error.
   */
  get(toolName: string): Promise<Result<ITool | null, Error>>;

  /**
   * List all registered tools
   * 
   * @returns Result containing array of all tools
   */
  list(): Promise<Result<ITool[], Error>>;

  /**
   * List tools provided by a specific plugin
   * 
   * @param pluginId - ID of the plugin to filter by
   * @returns Result containing array of tools from the plugin
   */
  listByPlugin(pluginId: PluginId): Promise<Result<ITool[], Error>>;
}
