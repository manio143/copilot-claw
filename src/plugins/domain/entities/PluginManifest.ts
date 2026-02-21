import { Result } from '../../../core/types/Result.js';
import { ValidationError } from '../../../core/errors/ValidationError.js';
import { PluginVersion } from '../value-objects/PluginVersion.js';

/**
 * Plugin manifest loaded from skill.json
 * 
 * Represents the metadata and configuration of a plugin,
 * including tools, dependencies, and instructions.
 */
export interface PluginManifestData {
  /** Unique plugin name (required) */
  name: string;

  /** Semantic version (required) */
  version: string;

  /** Plugin type (optional, defaults to 'skill') */
  type?: 'skill' | 'tool' | 'mcp' | 'hybrid';

  /** Human-readable description (optional) */
  description?: string;

  /** Author name or organization (optional) */
  author?: string;

  /** License identifier (optional) */
  license?: string;

  /** Skill-specific configuration (optional) */
  skill?: {
    /** Path to instructions file (e.g., SKILL.md) */
    instructions: string;

    /** Paths to reference documents (optional) */
    references?: string[];
  };

  /** Tool definitions (optional) */
  tools?: PluginToolDefinition[];

  /** MCP server configurations (optional) */
  mcpServers?: MCPServerConfig[];

  /** npm dependencies (optional) */
  dependencies?: Record<string, string>;

  /** Plugin configuration schema (optional) */
  config?: Record<string, ConfigField>;
}

/**
 * Plugin tool definition in manifest
 */
export interface PluginToolDefinition {
  /** Tool type: native TypeScript or external script */
  type: 'native' | 'script';

  /** Tool name */
  name: string;

  /** Tool description (optional) */
  description?: string;

  /** Module path (for native tools) */
  module?: string;

  /** Export name (for native tools) */
  export?: string;

  /** Command to execute (for script tools) */
  command?: string[];

  /** Input method (for script tools) */
  input?: 'stdin' | 'args';

  /** Output format (for script tools) */
  output?: 'json' | 'text';

  /** Parameter schema (optional) */
  parameters?: unknown;
}

/**
 * MCP server configuration
 */
export interface MCPServerConfig {
  /** Server name */
  name: string;

  /** Transport protocol */
  transport: 'stdio' | 'http';

  /** Command to start server (for stdio) */
  command?: string[];

  /** HTTP URL (for http transport) */
  url?: string;

  /** Environment variables (optional) */
  env?: Record<string, string>;
}

/**
 * Configuration field definition
 */
export interface ConfigField {
  /** Field type */
  type: 'string' | 'number' | 'boolean';

  /** Whether field is required */
  required?: boolean;

  /** Default value */
  default?: unknown;

  /** Environment variable name to read from */
  env?: string;
}

/**
 * Plugin manifest value object
 * 
 * Immutable representation of plugin metadata with validation.
 * 
 * @example
 * ```typescript
 * const manifestData = {
 *   name: 'weather',
 *   version: '1.0.0',
 *   description: 'Weather information plugin',
 *   tools: [...]
 * };
 * 
 * const result = PluginManifest.fromJSON(manifestData);
 * if (result.isSuccess()) {
 *   const manifest = result.getValue();
 *   console.log(manifest.name); // 'weather'
 * }
 * ```
 */
export class PluginManifest {
  private constructor(
    public readonly name: string,
    public readonly version: PluginVersion,
    public readonly type: 'skill' | 'tool' | 'mcp' | 'hybrid',
    public readonly description: string,
    public readonly author: string | undefined,
    public readonly license: string | undefined,
    public readonly skill: { instructions: string; references?: string[] } | undefined,
    public readonly tools: PluginToolDefinition[],
    public readonly mcpServers: MCPServerConfig[],
    public readonly dependencies: Record<string, string>,
    public readonly config: Record<string, ConfigField>
  ) {}

  /**
   * Parse and validate manifest from JSON data
   * 
   * @param data - Raw manifest data (typically from skill.json)
   * @returns Result containing PluginManifest or validation error
   */
  static fromJSON(data: unknown): Result<PluginManifest, ValidationError> {
    // Type guard
    if (!data || typeof data !== 'object') {
      return Result.fail(
        new ValidationError('INVALID_MANIFEST', 'Manifest must be an object')
      );
    }

    const manifest = data as Record<string, unknown>;

    // Validate required fields
    if (!manifest.name || typeof manifest.name !== 'string') {
      return Result.fail(
        new ValidationError('MISSING_REQUIRED_FIELD', 'Manifest must have a "name" field (string)')
      );
    }

    if (!manifest.version || typeof manifest.version !== 'string') {
      return Result.fail(
        new ValidationError('MISSING_REQUIRED_FIELD', 'Manifest must have a "version" field (string)')
      );
    }

    // Parse version
    const versionResult = PluginVersion.parse(manifest.version);
    if (versionResult.isFailure()) {
      return Result.fail(versionResult.getError());
    }

    // Validate type if present
    const type = (manifest.type as string) || 'skill';
    if (!['skill', 'tool', 'mcp', 'hybrid'].includes(type)) {
      return Result.fail(
        new ValidationError(
          'INVALID_PLUGIN_TYPE',
          `Invalid plugin type: "${type}". Must be one of: skill, tool, mcp, hybrid`,
          { type }
        )
      );
    }

    // Validate tools if present
    if (manifest.tools && !Array.isArray(manifest.tools)) {
      return Result.fail(
        new ValidationError('INVALID_TOOLS', 'Manifest "tools" must be an array')
      );
    }

    const tools = manifest.tools as PluginToolDefinition[] || [];
    for (const tool of tools) {
      if (!tool.type || !['native', 'script'].includes(tool.type)) {
        return Result.fail(
          new ValidationError(
            'INVALID_TOOL_TYPE',
            `Invalid tool type: "${tool.type}". Must be "native" or "script"`,
            { toolType: tool.type }
          )
        );
      }

      if (!tool.name || typeof tool.name !== 'string') {
        return Result.fail(
          new ValidationError('MISSING_TOOL_NAME', 'Tool must have a "name" field (string)')
        );
      }
    }

    // Construct manifest
    return Result.ok(
      new PluginManifest(
        manifest.name,
        versionResult.getValue(),
        type as 'skill' | 'tool' | 'mcp' | 'hybrid',
        (manifest.description as string) || '',
        manifest.author as string | undefined,
        manifest.license as string | undefined,
        manifest.skill as { instructions: string; references?: string[] } | undefined,
        tools,
        (manifest.mcpServers as MCPServerConfig[]) || [],
        (manifest.dependencies as Record<string, string>) || {},
        (manifest.config as Record<string, ConfigField>) || {}
      )
    );
  }

  /**
   * Get version string
   */
  get versionString(): string {
    return this.version.toString();
  }
}
