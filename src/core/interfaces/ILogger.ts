/**
 * Logger interface for structured logging
 * 
 * Provides methods for logging at different severity levels with optional
 * structured context. Implementations should handle formatting, output
 * destination, and log level filtering.
 * 
 * @example
 * ```typescript
 * logger.info('User logged in', { userId: '123', timestamp: Date.now() });
 * logger.error('Failed to save', error, { operation: 'save', retries: 3 });
 * ```
 */
export interface ILogger {
  /**
   * Log a debug message (verbose, for development)
   * 
   * @param message - The log message
   * @param context - Optional structured context data
   */
  debug(message: string, context?: Record<string, unknown>): void;

  /**
   * Log an informational message
   * 
   * @param message - The log message
   * @param context - Optional structured context data
   */
  info(message: string, context?: Record<string, unknown>): void;

  /**
   * Log a warning message
   * 
   * @param message - The log message
   * @param context - Optional structured context data
   */
  warn(message: string, context?: Record<string, unknown>): void;

  /**
   * Log an error message
   * 
   * @param message - The log message
   * @param error - Optional error object
   * @param context - Optional structured context data
   */
  error(message: string, error?: Error, context?: Record<string, unknown>): void;
}
