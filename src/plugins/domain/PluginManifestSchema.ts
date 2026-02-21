import { z } from 'zod';
import { Result } from '../../core/types/Result.js';
import { ValidationError } from '../../core/errors/ValidationError.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';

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
 * const validator = new PluginManifestValidator(logger, tracer);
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
  constructor(
    private readonly logger: ILogger,
    private readonly tracer: ITracer
  ) {}

  /**
   * Validate manifest data against schema
   * 
   * @param manifest - Raw manifest data from skill.json
   * @returns Result containing validated manifest or validation error
   */
  async validate(manifest: unknown): Promise<Result<PluginManifestSchemaType, ValidationError>> {
    return await this.tracer.span('PluginManifestValidator.validate', async (span) => {
      span.setAttribute('plugin.manifest.validation', 'starting');

      try {
        // Parse and validate
        const result = PluginManifestSchema.safeParse(manifest);

        if (!result.success) {
          const errors = result.error.errors.map(err => ({
            path: err.path.join('.'),
            message: err.message,
            code: err.code,
          }));

          span.setAttribute('plugin.manifest.valid', false);
          span.setAttribute('plugin.manifest.error.count', errors.length);
          span.setStatus('error', 'Validation failed');

          this.logger.warn('Plugin manifest validation failed', {
            errorCount: errors.length,
            errors
          });

          return Result.fail(
            new ValidationError(
              'INVALID_PLUGIN_MANIFEST',
              'Plugin manifest validation failed',
              { errors }
            )
          );
        }

        span.setAttribute('plugin.manifest.valid', true);
        span.setAttribute('plugin.manifest.name', result.data.name);
        span.setAttribute('plugin.manifest.version', result.data.version);
        span.setAttribute('plugin.manifest.type', result.data.type || 'skill');
        span.setStatus('ok');

        this.logger.debug('Plugin manifest validated successfully', {
          name: result.data.name,
          version: result.data.version
        });

        return Result.ok(result.data);
      } catch (error) {
        const err = error as Error;
        span.setAttribute('plugin.manifest.error', err.message);
        span.setStatus('error', err.message);

        this.logger.error('Unexpected error during manifest validation', err);

        return Result.fail(
          new ValidationError(
            'MANIFEST_VALIDATION_ERROR',
            `Unexpected error during manifest validation: ${err.message}`,
            { error: err.message }
          )
        );
      }
    });
  }

  /**
   * Check if manifest is valid (boolean convenience method)
   * 
   * @param manifest - Raw manifest data
   * @returns Promise resolving to true if manifest is valid
   */
  async isValid(manifest: unknown): Promise<boolean> {
    const result = await this.validate(manifest);
    return result.isSuccess();
  }

  /**
   * Validate and throw on failure (for use in contexts where exceptions are expected)
   * 
   * @param manifest - Raw manifest data
   * @returns Promise resolving to validated manifest
   * @throws ValidationError if validation fails
   */
  async validateOrThrow(manifest: unknown): Promise<PluginManifestSchemaType> {
    const result = await this.validate(manifest);
    
    if (result.isFailure()) {
      throw result.getError();
    }
    
    return result.getValue();
  }
}
