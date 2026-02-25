/**
 * PluginToolFactory - Creates tool instances from plugin manifest definitions
 * 
 * Responsible for instantiating NativeTool and ScriptTool objects from
 * the tool definitions in plugin manifests.
 * 
 * @example
 * ```typescript
 * const factory = new PluginToolFactory(logger, tracer);
 * const tools = await factory.createToolsFromManifest(manifest, pluginId, pluginPath);
 * ```
 */

import { PluginToolDefinition } from '../domain/entities/PluginManifest.js';
import { PluginId } from '../domain/value-objects/PluginId.js';
import { ITool } from '../../tools/domain/interfaces/ITool.js';
import { ScriptTool } from '../domain/ScriptTool.js';
import { NativeTool } from '../domain/NativeTool.js';
import { JSONSchema } from '../../tools/domain/types/JSONSchema.js';
import { Result } from '../../core/types/Result.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { IUserApprovalProvider } from '../../tools/builtin/IUserApprovalProvider.js';
import * as path from 'path';

export class PluginToolFactory {
  constructor(
    private readonly logger: ILogger,
    private readonly tracer: ITracer,
    private readonly approvalProvider?: IUserApprovalProvider,
    private readonly trustedPluginRoots: string[] = []
  ) {}

  /**
   * Create tool instances from plugin manifest
   * 
   * @param toolDefinitions - Tool definitions from manifest
   * @param pluginId - ID of the plugin providing these tools
   * @param pluginPath - Absolute path to plugin directory
   * @returns Array of instantiated ITool objects
   */
  async createTools(
    toolDefinitions: PluginToolDefinition[],
    pluginId: PluginId,
    pluginPath: string
  ): Promise<Result<ITool[], Error>> {
    return this.tracer.span('PluginToolFactory.createTools', async (span) => {
      span.setAttribute('plugin.id', pluginId.value);
      span.setAttribute('tool.count', toolDefinitions.length);

      try {
        const tools: ITool[] = [];
        const errors: Array<{ toolName: string; error: string }> = [];

        if (!this.isTrustedPluginPath(pluginPath)) {
          return Result.fail(new Error(
            `Plugin path "${pluginPath}" is not within trusted plugin directories`
          ));
        }

        for (const toolDef of toolDefinitions) {
          const toolResult = await this.createTool(toolDef, pluginId, pluginPath);

          if (toolResult.isSuccess()) {
            tools.push(toolResult.getValue());
          } else {
            const error = toolResult.getError();
            this.logger.warn(`Failed to create tool '${toolDef.name}'`, {
              error: error.message,
              pluginId: pluginId.value,
            });
            errors.push({ toolName: toolDef.name, error: error.message });
          }
        }

        span.setAttribute('tool.created', tools.length);
        span.setAttribute('tool.failed', errors.length);

        if (errors.length > 0) {
          this.logger.warn('Some tools failed to load', {
            pluginId: pluginId.value,
            totalTools: toolDefinitions.length,
            successfulTools: tools.length,
            failedTools: errors.length,
            errors,
          });
        }

        return Result.ok(tools);

      } catch (error) {
        const err = error as Error;
        span.setStatus('error', err.message);
        return Result.fail(err);
      }
    });
  }

  /**
   * Create a single tool instance from definition
   */
  private async createTool(
    toolDef: PluginToolDefinition,
    pluginId: PluginId,
    pluginPath: string
  ): Promise<Result<ITool, Error>> {
    try {
      // Extract common properties
      const name = toolDef.name;
      const description = toolDef.description || `Tool: ${name}`;
      const schema = this.normalizeSchema(toolDef.parameters);

      // Create tool based on type
      switch (toolDef.type) {
        case 'script':
          return this.createScriptTool(toolDef, name, description, schema, pluginId, pluginPath);

        case 'native':
          return this.createNativeTool(toolDef, name, description, schema, pluginId, pluginPath);

        default:
          return Result.fail(
            new Error(`Unknown tool type: ${(toolDef as any).type}`)
          );
      }
    } catch (error) {
      const err = error as Error;
      return Result.fail(
        new Error(`Failed to create tool '${toolDef.name}': ${err.message}`)
      );
    }
  }

  /**
   * Create a script tool instance
   */
  private createScriptTool(
    toolDef: PluginToolDefinition,
    name: string,
    description: string,
    schema: JSONSchema,
    pluginId: PluginId,
    pluginPath: string
  ): Result<ITool, Error> {
    if (!toolDef.command || toolDef.command.length === 0) {
      return Result.fail(
        new Error(`Script tool '${name}' must define 'command' array`)
      );
    }

    const tool = new ScriptTool(
      name,
      description,
      toolDef.command,
      schema,
      pluginId,
      {
        input: toolDef.input,
        output: toolDef.output,
        cwd: pluginPath, // Execute in plugin directory
        approvalProvider: this.approvalProvider,
      }
    );

    return Result.ok(tool);
  }

  /**
   * Create a native tool instance
   */
  private createNativeTool(
    toolDef: PluginToolDefinition,
    name: string,
    description: string,
    schema: JSONSchema,
    pluginId: PluginId,
    pluginPath: string
  ): Result<ITool, Error> {
    if (!toolDef.module) {
      return Result.fail(
        new Error(`Native tool '${name}' must define 'module' path`)
      );
    }

    const exportName = toolDef.export || 'default';

    if (path.isAbsolute(toolDef.module)) {
      return Result.fail(
        new Error(`Native tool '${name}' module path must be relative to the plugin directory`)
      );
    }

    const modulePath = toolDef.module;
    const resolvedModulePath = path.resolve(pluginPath, modulePath);

    if (!this.isPathWithinRoot(resolvedModulePath, pluginPath)) {
      return Result.fail(
        new Error(`Native tool '${name}' module path must be within the plugin directory`)
      );
    }

    const tool = new NativeTool(
      name,
      description,
      modulePath,
      exportName,
      schema,
      pluginId,
      pluginPath,
      this.approvalProvider
    );

    return Result.ok(tool);
  }

  /**
   * Normalize parameter schema to JSONSchema format
   * 
   * Handles various schema formats and provides defaults
   */
  private normalizeSchema(parameters: unknown): JSONSchema {
    if (!parameters) {
      // Default: empty object schema
      return {
        type: 'object',
        properties: {},
      };
    }

    // If already a valid schema, return as-is
    if (typeof parameters === 'object' && parameters !== null) {
      return parameters as JSONSchema;
    }

    // Fallback: wrap in object schema
    return {
      type: 'object',
      properties: {},
    };
  }

  private isTrustedPluginPath(pluginPath: string): boolean {
    if (this.trustedPluginRoots.length === 0) {
      return false;
    }

    return this.trustedPluginRoots.some((root) => {
      return this.isPathWithinRoot(pluginPath, root);
    });
  }

  private isPathWithinRoot(targetPath: string, rootPath: string): boolean {
    const normalizedRoot = path.resolve(rootPath);
    const normalizedTarget = path.resolve(targetPath);
    return normalizedTarget === normalizedRoot
      ? true
      : normalizedTarget.startsWith(normalizedRoot + path.sep);
  }
}
