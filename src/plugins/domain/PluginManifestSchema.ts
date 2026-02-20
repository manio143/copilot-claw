import { z } from 'zod';
import { Result } from '../../core/types/Result';
import { ValidationError } from '../../core/errors/ValidationError';

/**
 * Zod schema for plugin manifest validation
 * 
 * Validates skill.json structure according to spec.
 */
export const PluginManifestSchema = z.object({
  /** Unique plugin name (required) */
  name: z.string().min(1, 'Plugin name must not be empty'),

  /** Semantic version (required) */
  version: z.string().regex(/^\d+\.\d+\.\d+$/, 'Version must be in format X.Y.Z'),

  /** Plugin type (optional, defaults to 'skill') */
  type: z.enum(['skill', 'native', 'mcp', 'hybrid']).optional(),

  /** Human-readable description (optional) */
  description: z.string().optional(),

  /** Author name or organization (optional) */
  author: z.string().optional(),

  /** License identifier (optional) */
  license: z.string().optional(),

  /** Skill-specific configuration (optional) */
  skill: z
    .object({
      instructions: z.string(),
      references: z.array(z.string()).optional(),
    })
    .optional(),

  /** Tool definitions (optional) */
  tools: z
    .array(
      z.object({
        type: z.enum(['native', 'script']),
        name: z.string().min(1),
        description: z.string().optional(),
        module: z.string().optional(),
        export: z.string().optional(),
        command: z.array(z.string()).optional(),
        input: z.enum(['stdin', 'args']).optional(),
        output: z.enum(['json', 'text']).optional(),
        parameters: z.record(z.any()).optional(),
      })
    )
    .optional(),

  /** MCP server configurations (optional) */
  mcpServers: z
    .array(
      z.object({
        name: z.string().min(1),
        transport: z.enum(['stdio', 'http']),
        command: z.array(z.string()).optional(),
        url: z.string().optional(),
        env: z.record(z.string()).optional(),
      })
    )
    .optional(),

  /** npm dependencies (optional) */
  dependencies: z.record(z.string()).optional(),

  /** Plugin configuration schema (optional) */
  configuration: z.record(z.any()).optional(),
});

/**
 * Inferred TypeScript type from Zod schema
 */
export type PluginManifestSchemaType = z.infer<typeof PluginManifestSchema>;

/**
 * Plugin manifest validator
 * 
 * Validates plugin manifest data against schema using Zod.
 * Provides detailed error messages for validation failures.
 * 
 * @example
 * ```typescript
 * const validator = new PluginManifestValidator();
 * const result = validator.validate(manifestData);
 * 
 * if (result.isSuccess()) {
 *   const manifest = result.getValue();
 *   console.log(`Valid manifest: ${manifest.name}`);
 * } else {
 *   console.error(`Invalid manifest: ${result.getError().message}`);
 * }
 * ```
 */
export class PluginManifestValidator {
  /**
   * Validate manifest data against schema
   * 
   * @param manifest - Raw manifest data from skill.json
   * @returns Result containing validated manifest or validation error
   */
  validate(manifest: unknown): Result<PluginManifestSchemaType, ValidationError> {
    try {
      // Parse and validate
      const result = PluginManifestSchema.safeParse(manifest);

      if (!result.success) {
        const errors = result.error.errors.map(err => ({
          path: err.path.join('.'),
          message: err.message,
          code: err.code,
        }));

        return Result.fail(
          new ValidationError(
            'INVALID_PLUGIN_MANIFEST',
            'Plugin manifest validation failed',
            { errors }
          )
        );
      }

      return Result.ok(result.data);
    } catch (error) {
      const err = error as Error;
      return Result.fail(
        new ValidationError(
          'MANIFEST_VALIDATION_ERROR',
          `Unexpected error during manifest validation: ${err.message}`,
          { error: err.message }
        )
      );
    }
  }

  /**
   * Check if manifest is valid (boolean convenience method)
   * 
   * @param manifest - Raw manifest data
   * @returns True if manifest is valid
   */
  isValid(manifest: unknown): boolean {
    const result = this.validate(manifest);
    return result.isSuccess();
  }

  /**
   * Validate and throw on failure (for use in contexts where exceptions are expected)
   * 
   * @param manifest - Raw manifest data
   * @returns Validated manifest
   * @throws ValidationError if validation fails
   */
  validateOrThrow(manifest: unknown): PluginManifestSchemaType {
    const result = this.validate(manifest);
    
    if (result.isFailure()) {
      throw result.getError();
    }
    
    return result.getValue();
  }
}
