import { DomainError } from './DomainError.js';

/**
 * Error thrown when input validation fails
 * 
 * @example
 * ```typescript
 * if (!isValidEmail(email)) {
 *   throw new ValidationError('INVALID_EMAIL', 'Email format is invalid', { email });
 * }
 * ```
 */
export class ValidationError extends DomainError {
  constructor(code: string, message: string, context?: Record<string, unknown>) {
    super(code, message, context);
  }
}
