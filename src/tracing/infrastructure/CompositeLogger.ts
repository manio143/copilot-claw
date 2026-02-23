/**
 * CompositeLogger — fans out log calls to multiple ILogger implementations.
 * 
 * One logger failing does not break the others.
 */

import { ILogger } from '../../core/interfaces/ILogger.js';

export class CompositeLogger implements ILogger {
  constructor(private readonly loggers: ILogger[]) {}

  debug(message: string, context?: Record<string, unknown>): void {
    for (const logger of this.loggers) {
      try { logger.debug(message, context); } catch { /* swallow */ }
    }
  }

  info(message: string, context?: Record<string, unknown>): void {
    for (const logger of this.loggers) {
      try { logger.info(message, context); } catch { /* swallow */ }
    }
  }

  warn(message: string, context?: Record<string, unknown>): void {
    for (const logger of this.loggers) {
      try { logger.warn(message, context); } catch { /* swallow */ }
    }
  }

  error(message: string, error?: Error, context?: Record<string, unknown>): void {
    for (const logger of this.loggers) {
      try { logger.error(message, error, context); } catch { /* swallow */ }
    }
  }
}
