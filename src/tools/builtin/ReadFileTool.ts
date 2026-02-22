/**
 * ReadFileTool - Reads file contents into agent context
 * 
 * Built-in tool that allows agents to read files from the workspace.
 */

import { readFile, stat } from 'fs/promises';
import { resolve, relative } from 'path';
import { ITool } from '../domain/interfaces/ITool.js';
import { ToolResult } from '../domain/value-objects/ToolResult.js';
import { PluginId } from '../../plugins/domain/value-objects/PluginId.js';
import { Result } from '../../core/types/Result.js';

const BUILTIN_PLUGIN_ID = PluginId.create('builtin');
const MAX_FILE_SIZE = 512 * 1024; // 512KB

export class ReadFileTool implements ITool {
  readonly name = 'read_file';
  readonly description = 'Read the contents of a file. Returns the file content as text. Use for reading source code, configuration files, documentation, or any text file.';
  readonly schema = {
    type: 'object' as const,
    properties: {
      path: {
        type: 'string' as const,
        description: 'Path to the file to read (relative to workspace root or absolute)',
      },
      maxLines: {
        type: 'number' as const,
        description: 'Maximum number of lines to return (default: all). Use to limit output for large files.',
      },
      offset: {
        type: 'number' as const,
        description: 'Line number to start reading from (1-indexed, default: 1)',
      },
    },
    required: ['path'] as string[],
  };
  readonly pluginId = BUILTIN_PLUGIN_ID;

  constructor(private readonly workspaceRoot: string) {}

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    try {
      const params = parameters as {
        path: string;
        maxLines?: number;
        offset?: number;
      };

      // Resolve path relative to workspace
      const filePath = resolve(this.workspaceRoot, params.path);

      // Security: ensure path is within workspace
      const rel = relative(this.workspaceRoot, filePath);
      if (rel.startsWith('..') || resolve(filePath) !== filePath && rel.startsWith('/')) {
        return Result.fail(new Error(`Access denied: path must be within workspace`));
      }

      // Check file exists and size
      const fileStat = await stat(filePath);
      if (!fileStat.isFile()) {
        return Result.fail(new Error(`Not a file: ${params.path}`));
      }
      if (fileStat.size > MAX_FILE_SIZE) {
        return Result.fail(new Error(`File too large (${(fileStat.size / 1024).toFixed(0)}KB). Max: ${MAX_FILE_SIZE / 1024}KB. Use maxLines/offset to read portions.`));
      }

      // Read file
      const content = await readFile(filePath, 'utf-8');
      let lines = content.split('\n');

      // Apply offset
      const offset = Math.max(1, params.offset ?? 1) - 1;
      if (offset > 0) {
        lines = lines.slice(offset);
      }

      // Apply maxLines
      if (params.maxLines && params.maxLines > 0) {
        lines = lines.slice(0, params.maxLines);
      }

      const result = lines.join('\n');
      const totalLines = content.split('\n').length;

      return Result.ok(
        ToolResult.success({
          path: params.path,
          content: result,
          totalLines,
          returnedLines: lines.length,
          offset: offset + 1,
        })
      );
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code === 'ENOENT') {
        return Result.fail(new Error(`File not found: ${(parameters as any).path}`));
      }
      return Result.fail(error as Error);
    }
  }
}
