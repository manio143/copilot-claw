import { DomainError } from './DomainError.js';

/**
 * Error thrown when rate limit is exceeded
 * 
 * Captures:
 * - Retry after time
 * - Current limit
 * - Reset time
 * 
 * @example
 * ```typescript
 * throw new RateLimitError(
 *   'API',
 *   60000,  // Retry after 60 seconds
 *   { limit: 100, remaining: 0 }
 * );
 * ```
 */
export class RateLimitError extends DomainError {
  constructor(
    resource: string,
    retryAfterMs?: number,
    context?: {
      limit?: number;
      remaining?: number;
      reset?: Date;
    }
  ) {
    const message = retryAfterMs
      ? `Rate limit exceeded for ${resource}. Retry after ${retryAfterMs}ms`
      : `Rate limit exceeded for ${resource}`;

    super('RATE_LIMIT_ERROR', message, {
      resource,
      retryAfterMs,
      ...context,
    });
  }

  /**
   * Get retry-after time in milliseconds
   */
  getRetryAfterMs(): number | undefined {
    return this.context?.retryAfterMs as number | undefined;
  }

  /**
   * Get reset time
   */
  getResetTime(): Date | undefined {
    return this.context?.reset as Date | undefined;
  }
}
