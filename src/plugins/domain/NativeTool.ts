/**
 * NativeTool - Tool that executes TypeScript/JavaScript modules
 * 
 * Dynamically loads and executes native tool functions from plugin modules.
 * The module must export a function matching the tool specification.
 * 
 * @example
 * ```typescript
 * const tool = new NativeTool(
 *   'calculator',
 *   'Perform calculations',
 *   '/path/to/plugin/tools/calculator.js',
 *   'calculate',
 *   { type: 'object', properties: { expression: { type: 'string' } } },
 *   PluginId.create('math-plugin')
 * );
 * 
 * const result = await tool.execute({ expression: '2 + 2' });
 * ```
 */

import { ITool } from '../../tools/domain/interfaces/ITool.js';
import { Result } from '../../core/types/Result.js';
import { ToolResult } from '../../tools/domain/value-objects/ToolResult.js';
import { PluginId } from './value-objects/PluginId.js';
import { JSONSchema } from '../../tools/domain/types/JSONSchema.js';
import * as path from 'path';
import { pathToFileURL } from 'url';

/**
 * Type for native tool function
 * Must accept parameters and return a result
 */
export type NativeToolFunction = (parameters: unknown) => Promise<unknown> | unknown;

export class NativeTool implements ITool {
  readonly name: string;
  readonly description: string;
  readonly schema: JSONSchema;
  readonly pluginId: PluginId;
  
  private readonly modulePath: string;
  private readonly exportName: string;
  private toolFunction: NativeToolFunction | null = null;

  constructor(
    name: string,
    description: string,
    modulePath: string,
    exportName: string,
    schema: JSONSchema,
    pluginId: PluginId
  ) {
    this.name = name;
    this.description = description;
    this.modulePath = modulePath;
    this.exportName = exportName;
    this.schema = schema;
    this.pluginId = pluginId;
  }

  /**
   * Load the tool function from the module
   * Lazy-loaded on first execution
   */
  private async loadModule(): Promise<Result<NativeToolFunction, Error>> {
    if (this.toolFunction) {
      return Result.ok(this.toolFunction);
    }

    try {
      // Resolve absolute path
      const absolutePath = path.isAbsolute(this.modulePath)
        ? this.modulePath
        : path.resolve(process.cwd(), this.modulePath);

      // Convert to file URL for dynamic import
      const moduleUrl = pathToFileURL(absolutePath).href;

      // Dynamic import
      const module = await import(moduleUrl);

      // Get the exported function
      const exportedFunction = module[this.exportName];

      if (!exportedFunction) {
        return Result.fail(
          new Error(`Export '${this.exportName}' not found in module '${this.modulePath}'`)
        );
      }

      if (typeof exportedFunction !== 'function') {
        return Result.fail(
          new Error(`Export '${this.exportName}' is not a function (type: ${typeof exportedFunction})`)
        );
      }

      this.toolFunction = exportedFunction as NativeToolFunction;
      return Result.ok(this.toolFunction);

    } catch (error) {
      const err = error as Error;
      return Result.fail(
        new Error(`Failed to load native tool module: ${err.message}`)
      );
    }
  }

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    try {
      // Load module if not already loaded
      const loadResult = await this.loadModule();
      if (loadResult.isFailure()) {
        return Result.fail(loadResult.getError());
      }

      const toolFunction = loadResult.getValue();

      // Execute the tool function
      try {
        const result = await Promise.resolve(toolFunction(parameters));
        return Result.ok(ToolResult.success(result));
      } catch (executionError) {
        const err = executionError as Error;
        return Result.ok(ToolResult.error(err));
      }

    } catch (error) {
      const err = error as Error;
      return Result.fail(new Error(`Unexpected error executing native tool: ${err.message}`));
    }
  }
}
