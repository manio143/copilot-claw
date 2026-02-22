/**
 * ListFilesTool - Lists files and directories
 */

import { readdir, stat } from 'fs/promises';
import { resolve, relative, join } from 'path';
import { ITool } from '../domain/interfaces/ITool.js';
import { ToolResult } from '../domain/value-objects/ToolResult.js';
import { PluginId } from '../../plugins/domain/value-objects/PluginId.js';
import { Result } from '../../core/types/Result.js';

const BUILTIN_PLUGIN_ID = PluginId.create('builtin');

export class ListFilesTool implements ITool {
  readonly name = 'list_files';
  readonly description = 'List files and directories at a given path. Returns names, types (file/dir), and sizes. Use to explore the workspace structure.';
  readonly schema = {
    type: 'object' as const,
    properties: {
      path: {
        type: 'string' as const,
        description: 'Directory path to list (relative to workspace root, default: ".")',
      },
      recursive: {
        type: 'boolean' as const,
        description: 'If true, list recursively (max depth 3). Default: false.',
      },
    },
  };
  readonly pluginId = BUILTIN_PLUGIN_ID;

  constructor(private readonly workspaceRoot: string) {}

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    try {
      const params = parameters as {
        path?: string;
        recursive?: boolean;
      };

      const dirPath = resolve(this.workspaceRoot, params.path ?? '.');
      const entries = await this.listDir(dirPath, params.recursive ? 3 : 0, 0);

      return Result.ok(
        ToolResult.success({
          path: params.path ?? '.',
          entries,
          count: entries.length,
        })
      );
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code === 'ENOENT') {
        return Result.fail(new Error(`Directory not found: ${(parameters as any).path}`));
      }
      return Result.fail(error as Error);
    }
  }

  private async listDir(dirPath: string, maxDepth: number, currentDepth: number): Promise<any[]> {
    const entries = await readdir(dirPath);
    const results: any[] = [];

    for (const entry of entries.sort()) {
      if (entry.startsWith('.')) continue; // skip hidden
      const fullPath = join(dirPath, entry);
      const s = await stat(fullPath);
      const rel = relative(this.workspaceRoot, fullPath);

      if (s.isDirectory()) {
        const item: any = { name: rel, type: 'dir' };
        if (currentDepth < maxDepth) {
          item.children = await this.listDir(fullPath, maxDepth, currentDepth + 1);
        }
        results.push(item);
      } else {
        results.push({ name: rel, type: 'file', size: s.size });
      }
    }

    return results;
  }
}
