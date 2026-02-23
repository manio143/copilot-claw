/**
 * ReadToolOutputTool — Built-in tool for reading large tool outputs.
 *
 * When a tool returns output exceeding the threshold, the full content
 * is saved to a temp file. This tool allows reading the full or partial
 * content from that file.
 */

import { ITool } from '../domain/interfaces/ITool.js';
import { ToolResult } from '../domain/value-objects/ToolResult.js';
import { PluginId } from '../../plugins/domain/value-objects/PluginId.js';
import { Result } from '../../core/types/Result.js';
import { ToolOutputFileManager } from '../infrastructure/ToolOutputFileManager.js';

const BUILTIN_PLUGIN_ID = PluginId.create('builtin');

export class ReadToolOutputTool implements ITool {
  readonly name = 'read_tool_output';
  readonly description =
    'Read the full or partial content of a large tool output that was ' +
    'saved to a file. Use when a previous tool returned a large_output ' +
    'metadata object with a file path.';
  readonly schema = {
    type: 'object' as const,
    properties: {
      path: {
        type: 'string' as const,
        description: 'Path to the tool output file (from large_output metadata)',
      },
      offset: {
        type: 'number' as const,
        description: 'Character offset to start reading from (default: 0)',
      },
      limit: {
        type: 'number' as const,
        description: 'Maximum characters to read (default: all)',
      },
    },
    required: ['path'] as string[],
  };
  readonly pluginId = BUILTIN_PLUGIN_ID;

  constructor(private readonly fileManager: ToolOutputFileManager) {}

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    const params = parameters as {
      path: string;
      offset?: number;
      limit?: number;
    };

    const content = this.fileManager.read(params.path, params.offset, params.limit);

    if (content === null) {
      return Result.ok(
        ToolResult.success({
          error: 'File not found or access denied',
          path: params.path,
        })
      );
    }

    return Result.ok(
      ToolResult.success({
        content,
        length: content.length,
        offset: params.offset ?? 0,
      })
    );
  }
}
