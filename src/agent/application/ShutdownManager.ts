import { ILogger } from '../../core/interfaces/ILogger.js';

/**
 * Shutdown manager
 * 
 * Handles graceful shutdown with timeout protection
 */
export class ShutdownManager {
  private shutdownInProgress = false;
  
  constructor(
    private readonly logger: ILogger,
    private readonly timeoutMs: number = 30000 // 30 seconds default
  ) {}
  
  /**
   * Execute shutdown with timeout protection
   * 
   * @param shutdownFn - Shutdown function to execute
   * @returns Success or timeout error
   */
  async shutdown(shutdownFn: () => Promise<void>): Promise<void> {
    if (this.shutdownInProgress) {
      this.logger.warn('Shutdown already in progress');
      return;
    }
    
    this.shutdownInProgress = true;
    
    try {
      // Race between shutdown and timeout
      await Promise.race([
        shutdownFn(),
        this.timeoutPromise(),
      ]);
      
      this.logger.info('Shutdown completed successfully');
      
    } catch (error: any) {
      this.logger.error('Shutdown failed', error);
      throw error;
      
    } finally {
      this.shutdownInProgress = false;
    }
  }
  
  /**
   * Create timeout promise
   */
  private timeoutPromise(): Promise<never> {
    return new Promise((_, reject) => {
      setTimeout(() => {
        reject(new Error(`Shutdown timeout after ${this.timeoutMs}ms`));
      }, this.timeoutMs);
    });
  }
}
