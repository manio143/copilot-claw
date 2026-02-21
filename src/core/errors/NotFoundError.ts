import { DomainError } from './DomainError.js';

/**
 * Error thrown when a requested resource cannot be found
 * 
 * @example
 * ```typescript
 * if (!plugin) {
 *   throw new NotFoundError('PLUGIN_NOT_FOUND', `Plugin ${name} not found`, { name });
 * }
 * ```
 */
export class NotFoundError extends DomainError {
  constructor(code: string, message: string, context?: Record<string, unknown>) {
    super(code, message, context);
  }
}
