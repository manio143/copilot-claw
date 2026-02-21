import { DomainError } from './DomainError.js';

/**
 * Error thrown when plugin operations fail
 * 
 * @example
 * ```typescript
 * if (!manifest.version) {
 *   throw new PluginError('INVALID_MANIFEST', 'Plugin manifest missing version', { path });
 * }
 * ```
 */
export class PluginError extends DomainError {
  constructor(code: string, message: string, context?: Record<string, unknown>) {
    super(code, message, context);
  }
}
