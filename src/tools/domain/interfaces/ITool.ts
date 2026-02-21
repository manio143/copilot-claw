/**
 * ITool - Interface for tools that can be invoked by agents
 * 
 * A tool is a capability that an agent can use to perform actions or retrieve information.
 * Tools have a name, description, parameter schema, and execute method.
 * 
 * Tools follow the Dependency Inversion Principle - this interface is the abstraction
 * that both the tool registry and agent session depend on.
 * 
 * @example
 * ```typescript
 * class WeatherTool implements ITool {
 *   readonly name = 'get_weather';
 *   readonly description = 'Get current weather for a location';
 *   readonly schema = {
 *     type: 'object',
 *     properties: {
 *       location: { type: 'string', description: 'City name' },
 *     },
 *     required: ['location'],
 *   };
 *   readonly pluginId = PluginId.create('weather-plugin');
 * 
 *   async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
 *     const { location } = parameters as { location: string };
 *     const weather = await fetchWeather(location);
 *     return Result.ok(ToolResult.success(weather));
 *   }
 * }
 * ```
 */

import { Result } from '../../../core/types/Result.js';
import { PluginId } from '../../../plugins/domain/value-objects/PluginId.js';
import { JSONSchema } from '../types/JSONSchema.js';
import { ToolResult } from '../value-objects/ToolResult.js';

export interface ITool {
  /**
   * Unique tool name
   * 
   * Must be unique across all registered tools.
   * Convention: lowercase with underscores (e.g., 'get_weather', 'send_email')
   */
  readonly name: string;

  /**
   * Human-readable description of what the tool does
   * 
   * This is used by the LLM to understand when to use the tool.
   * Should be clear and concise.
   */
  readonly description: string;

  /**
   * JSON Schema for tool parameters
   * 
   * Defines the shape and validation rules for parameters.
   * Parameters are validated against this schema before execution.
   */
  readonly schema: JSONSchema;

  /**
   * ID of the plugin that provides this tool
   * 
   * Used for tracking tool provenance and filtering tools by plugin.
   */
  readonly pluginId: PluginId;

  /**
   * Execute the tool with given parameters
   * 
   * Parameters are pre-validated against the schema before this method is called.
   * The tool should perform its action and return a result.
   * 
   * @param parameters - Validated parameters (matches schema)
   * @returns Result containing ToolResult on success, or Error on failure
   * 
   * Error handling:
   * - Return Result.fail for expected errors (e.g., API rate limit, invalid input)
   * - Throw exceptions only for programming errors (bugs)
   * 
   * @example
   * ```typescript
   * async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
   *   try {
   *     const result = await performAction(parameters);
   *     return Result.ok(ToolResult.success(result));
   *   } catch (error) {
   *     return Result.fail(error as Error);
   *   }
   * }
   * ```
   */
  execute(parameters: unknown): Promise<Result<ToolResult, Error>>;
}
