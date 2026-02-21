import { DomainError } from './DomainError.js';

/**
 * Error thrown when an operation times out
 * 
 * Captures:
 * - Operation name
 * - Timeout duration
 * - Elapsed time
 * 
 * @example
 * ```typescript
 * throw new TimeoutError(
 *   'API request',
 *   5000,  // 5 second timeout
 *   4893   // 4.893 seconds elapsed
 * );
 * ```
 */
export class TimeoutError extends DomainError {
  constructor(operation: string, timeoutMs: number, elapsedMs?: number) {
    const message = `Operation '${operation}' timed out after ${timeoutMs}ms`;
    super('TIMEOUT_ERROR', message, {
      operation,
      timeoutMs,
      elapsedMs,
    });
  }

  /**
   * Get timeout duration in milliseconds
   */
  getTimeoutMs(): number {
    return this.context?.timeoutMs as number;
  }

  /**
   * Get elapsed time in milliseconds
   */
  getElapsedMs(): number | undefined {
    return this.context?.elapsedMs as number | undefined;
  }
}
