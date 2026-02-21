import { DomainError } from './DomainError.js';

/**
 * Error thrown when configuration is invalid or missing
 * 
 * @example
 * ```typescript
 * if (!config.apiKey) {
 *   throw new ConfigurationError('MISSING_API_KEY', 'API key is required');
 * }
 * ```
 */
export class ConfigurationError extends DomainError {
  constructor(code: string, message: string, context?: Record<string, unknown>) {
    super(code, message, context);
  }
}
