/**
 * Tool execution logic - Functional core + imperative shell
 * 
 * This module contains:
 * - validateParameters: Pure function for JSON schema validation
 * - ToolInvoker: Orchestrator for tool invocation with full tracing
 * 
 * Follows FCIS pattern:
 * - Pure logic: validateParameters (no I/O, 100% testable)
 * - Imperative shell: ToolInvoker (coordinates I/O, registry, tracing)
 */

import Ajv, { ValidateFunction, ErrorObject } from 'ajv';
import { IToolRegistry } from '../domain/interfaces/IToolRegistry.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer, ISpan } from '../../core/interfaces/ITracer.js';
import { Result } from '../../core/types/Result.js';
import { ToolResult } from '../domain/value-objects/ToolResult.js';
import { JSONSchema } from '../domain/types/JSONSchema.js';

/**
 * Validation result
 */
export interface ValidationResult {
  valid: boolean;
  errors?: string[];
}

/**
 * Validate parameters against JSON schema (Pure function)
 * 
 * Uses ajv (Another JSON Schema Validator) for validation.
 * This is a pure function with no side effects or I/O.
 * 
 * @param parameters - Parameters to validate
 * @param schema - JSON schema to validate against
 * @returns ValidationResult with valid flag and optional errors
 * 
 * @example
 * ```typescript
 * const schema = {
 *   type: 'object',
 *   properties: { name: { type: 'string' } },
 *   required: ['name']
 * };
 * 
 * const result = validateParameters({ name: 'Alice' }, schema);
 * console.log(result.valid); // true
 * 
 * const invalidResult = validateParameters({}, schema);
 * console.log(invalidResult.valid); // false
 * console.log(invalidResult.errors); // ["must have required property 'name'"]
 * ```
 */
export function validateParameters(
  parameters: unknown,
  schema: JSONSchema
): ValidationResult {
  // Create ajv instance
  const ajv = new Ajv({
    allErrors: true, // Collect all errors, not just the first
    strict: false, // Allow additional keywords (flexibility)
  });

  // Compile schema
  let validate: ValidateFunction;
  try {
    validate = ajv.compile(schema);
  } catch (error) {
    // Schema compilation error (programming error, not validation error)
    return {
      valid: false,
      errors: [`Invalid schema: ${(error as Error).message}`],
    };
  }

  // Validate parameters
  const valid = validate(parameters);

  if (valid) {
    return { valid: true };
  }

  // Format errors
  const errors = validate.errors?.map((err: ErrorObject) => {
    const path = err.instancePath || '(root)';
    return `${path}: ${err.message}`;
  }) || ['Unknown validation error'];

  return {
    valid: false,
    errors,
  };
}

/**
 * ToolInvoker - Orchestrates tool invocation
 * 
 * Coordinates the tool invocation flow:
 * 1. Validate parameters against tool schema
 * 2. Get tool from registry
 * 3. Execute tool
 * 4. Return result
 * 
 * Includes full tracing and error handling.
 * 
 * @example
 * ```typescript
 * const invoker = new ToolInvoker(registry, logger, tracer);
 * 
 * const result = await invoker.invoke('get_weather', { location: 'London' });
 * 
 * if (result.isSuccess()) {
 *   const toolResult = result.getValue();
 *   console.log(toolResult.getData());
 * }
 * ```
 */
export class ToolInvoker {
  constructor(
    private readonly registry: IToolRegistry,
    private readonly logger: ILogger,
    private readonly tracer: ITracer
  ) {}

  /**
   * Invoke a tool by name with parameters
   * 
   * @param toolName - Name of the tool to invoke
   * @param parameters - Parameters for the tool
   * @returns Result containing ToolResult on success, or Error on failure
   * 
   * Error cases:
   * - Tool not found
   * - Parameter validation failed
   * - Tool execution failed
   */
  async invoke(
    toolName: string,
    parameters: unknown
  ): Promise<Result<ToolResult, Error>> {
    return this.tracer.span('tool.invoke', async (span: ISpan) => {
      span.setAttribute('tool.name', toolName);

      this.logger.debug('Invoking tool', {
        toolName,
        parameters,
      });

      try {
        // Step 1: Get tool from registry
        const getResult = await this.registry.get(toolName);

        if (getResult.isFailure()) {
          this.logger.error('Failed to get tool from registry', getResult.getError(), {
            toolName,
          });
          span.setStatus('error', getResult.getError().message);
          return Result.fail(getResult.getError());
        }

        const tool = getResult.getValue();

        if (tool === null) {
          const error = new Error(`Tool '${toolName}' not found`);
          this.logger.error('Tool not found', error, { toolName });
          span.setAttribute('tool.found', false);
          span.setStatus('error', error.message);
          return Result.fail(error);
        }

        span.setAttribute('tool.found', true);
        span.setAttribute('tool.pluginId', tool.pluginId.toString());

        // Step 2: Validate parameters
        const validationResult = validateParameters(parameters, tool.schema);

        if (!validationResult.valid) {
          const errorMsg = `Parameter validation failed: ${validationResult.errors?.join(', ')}`;
          const error = new Error(errorMsg);
          this.logger.warn('Parameter validation failed', {
            toolName,
            errors: validationResult.errors,
          });
          span.setAttribute('validation.valid', false);
          span.setAttribute('validation.errors', validationResult.errors?.join('; ') || '');
          span.setStatus('error', error.message);
          return Result.fail(error);
        }

        span.setAttribute('validation.valid', true);

        // Step 3: Execute tool
        this.logger.debug('Executing tool', { toolName });

        const executeResult = await tool.execute(parameters);

        if (executeResult.isFailure()) {
          this.logger.error('Tool execution failed', executeResult.getError(), {
            toolName,
          });
          span.setAttribute('execution.success', false);
          span.setStatus('error', executeResult.getError().message);
          return Result.fail(executeResult.getError());
        }

        const toolResult = executeResult.getValue();

        // Check if tool returned error result
        if (toolResult.isError()) {
          const error = toolResult.getError();
          this.logger.warn('Tool returned error result', {
            toolName,
            error: error.message,
          });
          span.setAttribute('execution.success', false);
          span.setAttribute('tool.result.error', error.message);
          // Note: Still return success Result, but ToolResult contains error
          span.setStatus('ok');
          return Result.ok(toolResult);
        }

        // Success!
        this.logger.info('Tool invoked successfully', {
          toolName,
          hasData: toolResult.getData() !== undefined,
        });

        span.setAttribute('execution.success', true);
        span.setStatus('ok');

        return Result.ok(toolResult);
      } catch (error) {
        // Unexpected error (programming error)
        this.logger.error('Unexpected error during tool invocation', error as Error, {
          toolName,
        });
        span.setStatus('error', (error as Error).message);
        return Result.fail(error as Error);
      }
    });
  }
}
