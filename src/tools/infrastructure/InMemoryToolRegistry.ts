/**
 * InMemoryToolRegistry - In-memory implementation of IToolRegistry
 * 
 * Stores tools in a Map and provides thread-safe access.
 * Publishes events when tools are registered or unregistered.
 * 
 * Thread-safety: JavaScript is single-threaded, so no explicit locking needed.
 * All operations are synchronous (Map access) with async wrappers for interface compliance.
 * 
 * @example
 * ```typescript
 * const registry = new InMemoryToolRegistry(logger, eventBus);
 * 
 * const result = await registry.register(weatherTool);
 * if (result.isSuccess()) {
 *   const tools = await registry.list();
 *   console.log(`Total tools: ${tools.getValue().length}`);
 * }
 * ```
 */

import { IToolRegistry } from '../domain/interfaces/IToolRegistry.js';
import { ITool } from '../domain/interfaces/ITool.js';
import { Result } from '../../core/types/Result.js';
import { PluginId } from '../../plugins/domain/value-objects/PluginId.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { IEventBus } from '../../core/interfaces/IEventBus.js';
import { ToolRegisteredEvent } from '../domain/events/ToolRegisteredEvent.js';
import { ToolUnregisteredEvent } from '../domain/events/ToolUnregisteredEvent.js';

export class InMemoryToolRegistry implements IToolRegistry {
  /**
   * Tool storage: name → tool
   * Using Map for O(1) lookups
   */
  private readonly tools = new Map<string, ITool>();

  constructor(
    private readonly logger: ILogger,
    private readonly eventBus: IEventBus
  ) {
    this.logger.debug('InMemoryToolRegistry initialized');
  }

  /**
   * Register a tool
   * 
   * @param tool - The tool to register
   * @returns Result.ok on success, Result.fail if tool already exists
   */
  async register(tool: ITool): Promise<Result<void, Error>> {
    this.logger.debug('Attempting to register tool', {
      toolName: tool.name,
      pluginId: tool.pluginId.toString(),
    });

    // Check for duplicate
    if (this.tools.has(tool.name)) {
      const error = new Error(`Tool '${tool.name}' already registered`);
      this.logger.warn('Tool registration failed: duplicate name', {
        toolName: tool.name,
      });
      return Result.fail(error);
    }

    // Register tool
    this.tools.set(tool.name, tool);

    // Publish event
    await this.eventBus.publish(
      new ToolRegisteredEvent({
        toolName: tool.name,
        description: tool.description,
        pluginId: tool.pluginId,
      })
    );

    this.logger.info('Tool registered successfully', {
      toolName: tool.name,
      pluginId: tool.pluginId.toString(),
    });

    return Result.ok(undefined);
  }

  /**
   * Unregister a tool by name
   * 
   * @param toolName - Name of the tool to unregister
   * @returns Result.ok on success, Result.fail if tool not found
   */
  async unregister(toolName: string): Promise<Result<void, Error>> {
    this.logger.debug('Attempting to unregister tool', { toolName });

    // Check if tool exists
    if (!this.tools.has(toolName)) {
      const error = new Error(`Tool '${toolName}' not found`);
      this.logger.warn('Tool unregistration failed: not found', { toolName });
      return Result.fail(error);
    }

    // Remove tool
    this.tools.delete(toolName);

    // Publish event
    await this.eventBus.publish(
      new ToolUnregisteredEvent({
        toolName,
      })
    );

    this.logger.info('Tool unregistered successfully', { toolName });

    return Result.ok(undefined);
  }

  /**
   * Get a tool by name
   * 
   * @param toolName - Name of the tool to retrieve
   * @returns Result containing the tool if found, null if not found
   */
  async get(toolName: string): Promise<Result<ITool | null, Error>> {
    this.logger.debug('Retrieving tool', { toolName });

    const tool = this.tools.get(toolName);

    if (tool) {
      this.logger.debug('Tool found', {
        toolName,
        pluginId: tool.pluginId.toString(),
      });
    } else {
      this.logger.debug('Tool not found', { toolName });
    }

    // Return null if not found (Option pattern)
    return Result.ok(tool || null);
  }

  /**
   * List all registered tools
   * 
   * @returns Result containing array of all tools
   */
  async list(): Promise<Result<ITool[], Error>> {
    this.logger.debug('Listing all tools', {
      totalTools: this.tools.size,
    });

    const toolList = Array.from(this.tools.values());

    return Result.ok(toolList);
  }

  /**
   * List tools provided by a specific plugin
   * 
   * @param pluginId - ID of the plugin to filter by
   * @returns Result containing array of tools from the plugin
   */
  async listByPlugin(pluginId: PluginId): Promise<Result<ITool[], Error>> {
    this.logger.debug('Listing tools by plugin', {
      pluginId: pluginId.toString(),
    });

    const filteredTools = Array.from(this.tools.values()).filter(
      (tool) => tool.pluginId.equals(pluginId)
    );

    this.logger.debug('Tools found for plugin', {
      pluginId: pluginId.toString(),
      toolCount: filteredTools.length,
    });

    return Result.ok(filteredTools);
  }
}
