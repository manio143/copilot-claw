/**
 * Base class for all domain errors
 * 
 * Provides structured error information with error codes and optional context.
 * All domain-specific errors should extend this class.
 * 
 * @example
 * ```typescript
 * class UserNotFoundError extends DomainError {
 *   constructor(userId: string) {
 *     super('USER_NOT_FOUND', `User ${userId} not found`, { userId });
 *   }
 * }
 * ```
 */
export abstract class DomainError extends Error {
  /**
   * @param code - Machine-readable error code (e.g., 'INVALID_INPUT')
   * @param message - Human-readable error message
   * @param context - Optional structured context data
   */
  constructor(
    public readonly code: string,
    message: string,
    public readonly context?: Record<string, unknown>
  ) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }

  /**
   * Serialize error to JSON for logging/transport
   */
  toJSON(): {
    name: string;
    code: string;
    message: string;
    context?: Record<string, unknown>;
  } {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      context: this.context,
    };
  }
}
