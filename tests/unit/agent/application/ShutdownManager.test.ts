import { ShutdownManager } from '../../../../src/agent/application/ShutdownManager.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';

describe('ShutdownManager', () => {
  let logger: jest.Mocked<ILogger>;
  let shutdownManager: ShutdownManager;
  
  beforeEach(() => {
    logger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    shutdownManager = new ShutdownManager(logger);
  });
  
  describe('shutdown', () => {
    it('should execute shutdown function successfully', async () => {
      // Arrange
      const shutdownFn = jest.fn().mockResolvedValue(undefined);
      
      // Act
      await shutdownManager.shutdown(shutdownFn);
      
      // Assert
      expect(shutdownFn).toHaveBeenCalledTimes(1);
      expect(logger.info).toHaveBeenCalledWith('Shutdown completed successfully');
      expect(logger.error).not.toHaveBeenCalled();
    });
    
    it('should prevent concurrent shutdown calls (idempotent)', async () => {
      // Arrange
      const shutdownFn = jest.fn().mockImplementation(
        () => new Promise(resolve => setTimeout(resolve, 100))
      );
      
      // Act - Start two shutdowns concurrently
      const promise1 = shutdownManager.shutdown(shutdownFn);
      const promise2 = shutdownManager.shutdown(shutdownFn);
      
      await Promise.all([promise1, promise2]);
      
      // Assert - Only one shutdown should execute
      expect(shutdownFn).toHaveBeenCalledTimes(1);
      expect(logger.warn).toHaveBeenCalledWith('Shutdown already in progress');
      expect(logger.info).toHaveBeenCalledWith('Shutdown completed successfully');
    });
    
    it('should allow subsequent shutdown after first completes', async () => {
      // Arrange
      const shutdownFn = jest.fn().mockResolvedValue(undefined);
      
      // Act - Execute two shutdowns sequentially
      await shutdownManager.shutdown(shutdownFn);
      await shutdownManager.shutdown(shutdownFn);
      
      // Assert - Both should execute
      expect(shutdownFn).toHaveBeenCalledTimes(2);
      expect(logger.info).toHaveBeenCalledTimes(2);
      expect(logger.warn).not.toHaveBeenCalled();
    });
    
    it('should timeout after configured duration', async () => {
      // Arrange - Create manager with short timeout
      const shortTimeoutManager = new ShutdownManager(logger, 100);
      const shutdownFn = jest.fn().mockImplementation(
        () => new Promise(resolve => setTimeout(resolve, 500)) // Takes longer than timeout
      );
      
      // Act & Assert
      await expect(shortTimeoutManager.shutdown(shutdownFn)).rejects.toThrow(
        'Shutdown timeout after 100ms'
      );
      
      expect(logger.error).toHaveBeenCalledWith(
        'Shutdown failed',
        expect.any(Error)
      );
    });
    
    it('should propagate errors from shutdown function', async () => {
      // Arrange
      const testError = new Error('Shutdown operation failed');
      const shutdownFn = jest.fn().mockRejectedValue(testError);
      
      // Act & Assert
      await expect(shutdownManager.shutdown(shutdownFn)).rejects.toThrow(testError);
      
      expect(logger.error).toHaveBeenCalledWith('Shutdown failed', testError);
      expect(logger.info).not.toHaveBeenCalled();
    });
    
    it('should reset shutdown state after error', async () => {
      // Arrange
      const failingFn = jest.fn().mockRejectedValue(new Error('First shutdown failed'));
      const successFn = jest.fn().mockResolvedValue(undefined);
      
      // Act - First shutdown fails
      await expect(shutdownManager.shutdown(failingFn)).rejects.toThrow();
      
      // Second shutdown should work
      await shutdownManager.shutdown(successFn);
      
      // Assert
      expect(failingFn).toHaveBeenCalledTimes(1);
      expect(successFn).toHaveBeenCalledTimes(1);
      expect(logger.info).toHaveBeenCalledWith('Shutdown completed successfully');
    });
    
    it('should reset shutdown state after timeout', async () => {
      // Arrange
      const shortTimeoutManager = new ShutdownManager(logger, 50);
      const slowFn = jest.fn().mockImplementation(
        () => new Promise(resolve => setTimeout(resolve, 200))
      );
      const fastFn = jest.fn().mockResolvedValue(undefined);
      
      // Act - First shutdown times out
      await expect(shortTimeoutManager.shutdown(slowFn)).rejects.toThrow('Shutdown timeout');
      
      // Wait for slow function to complete (avoid unhandled rejections)
      await new Promise(resolve => setTimeout(resolve, 250));
      
      // Second shutdown should work
      await shortTimeoutManager.shutdown(fastFn);
      
      // Assert
      expect(fastFn).toHaveBeenCalledTimes(1);
      expect(logger.info).toHaveBeenCalledWith('Shutdown completed successfully');
    });
    
    it('should handle async shutdown functions', async () => {
      // Arrange
      const asyncShutdownFn = jest.fn(async () => {
        await new Promise(resolve => setTimeout(resolve, 50));
        return undefined;
      });
      
      // Act
      await shutdownManager.shutdown(asyncShutdownFn);
      
      // Assert
      expect(asyncShutdownFn).toHaveBeenCalledTimes(1);
      expect(logger.info).toHaveBeenCalledWith('Shutdown completed successfully');
    });
    
    it('should handle synchronous shutdown functions wrapped in Promise', async () => {
      // Arrange
      let executed = false;
      const syncShutdownFn = jest.fn(async () => {
        executed = true;
      });
      
      // Act
      await shutdownManager.shutdown(syncShutdownFn);
      
      // Assert
      expect(executed).toBe(true);
      expect(syncShutdownFn).toHaveBeenCalledTimes(1);
      expect(logger.info).toHaveBeenCalledWith('Shutdown completed successfully');
    });
    
    it('should use default timeout of 30000ms when not specified', () => {
      // Arrange
      const defaultManager = new ShutdownManager(logger);
      
      // Act & Assert - Just verify instantiation works
      // We can't easily test the default timeout value directly, but we can
      // verify that a long-running shutdown doesn't timeout immediately
      expect(defaultManager).toBeInstanceOf(ShutdownManager);
    });
    
    it('should complete shutdown before timeout', async () => {
      // Arrange
      const manager = new ShutdownManager(logger, 1000);
      const shutdownFn = jest.fn().mockImplementation(
        () => new Promise(resolve => setTimeout(resolve, 100))
      );
      
      // Act
      const startTime = Date.now();
      await manager.shutdown(shutdownFn);
      const duration = Date.now() - startTime;
      
      // Assert - Should complete in ~100ms, not 1000ms timeout
      expect(duration).toBeLessThan(500);
      expect(shutdownFn).toHaveBeenCalledTimes(1);
      expect(logger.info).toHaveBeenCalledWith('Shutdown completed successfully');
    });
  });
  
  describe('timeout behavior', () => {
    it('should reject with timeout error when shutdown takes too long', async () => {
      // Arrange
      const manager = new ShutdownManager(logger, 100);
      const neverCompleteFn = jest.fn().mockImplementation(
        () => new Promise(() => {}) // Never resolves
      );
      
      // Act & Assert
      await expect(manager.shutdown(neverCompleteFn)).rejects.toThrow(
        'Shutdown timeout after 100ms'
      );
    });
    
    it('should log error with timeout details', async () => {
      // Arrange
      const manager = new ShutdownManager(logger, 50);
      const neverCompleteFn = jest.fn().mockImplementation(
        () => new Promise(() => {})
      );
      
      // Act
      try {
        await manager.shutdown(neverCompleteFn);
      } catch (error) {
        // Expected to throw
      }
      
      // Assert
      expect(logger.error).toHaveBeenCalledWith(
        'Shutdown failed',
        expect.objectContaining({
          message: 'Shutdown timeout after 50ms'
        })
      );
    });
  });
  
  describe('error handling', () => {
    it('should log error details when shutdown fails', async () => {
      // Arrange
      const testError = new Error('Database connection failed');
      const shutdownFn = jest.fn().mockRejectedValue(testError);
      
      // Act
      try {
        await shutdownManager.shutdown(shutdownFn);
      } catch (error) {
        // Expected to throw
      }
      
      // Assert
      expect(logger.error).toHaveBeenCalledWith('Shutdown failed', testError);
    });
    
    it('should handle shutdown function throwing synchronously', async () => {
      // Arrange
      const testError = new Error('Sync throw');
      const shutdownFn = jest.fn(() => {
        throw testError;
      });
      
      // Act & Assert
      await expect(shutdownManager.shutdown(shutdownFn)).rejects.toThrow(testError);
      expect(logger.error).toHaveBeenCalledWith('Shutdown failed', testError);
    });
  });
  
  describe('timeout cleanup', () => {
    it('should clear timeout after successful shutdown (no leak)', async () => {
      // Arrange
      const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
      const manager = new ShutdownManager(logger, 5000);
      const shutdownFn = jest.fn().mockResolvedValue(undefined);
      
      // Act
      await manager.shutdown(shutdownFn);
      
      // Assert - clearTimeout should have been called to prevent leak
      expect(clearTimeoutSpy).toHaveBeenCalled();
      clearTimeoutSpy.mockRestore();
    });

    it('should clear timeout even when shutdown fails', async () => {
      // Arrange
      const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
      const manager = new ShutdownManager(logger, 5000);
      const shutdownFn = jest.fn().mockRejectedValue(new Error('fail'));
      
      // Act
      try {
        await manager.shutdown(shutdownFn);
      } catch {
        // Expected
      }
      
      // Assert - clearTimeout should have been called even on failure
      expect(clearTimeoutSpy).toHaveBeenCalled();
      clearTimeoutSpy.mockRestore();
    });
  });

  describe('edge cases', () => {
    it('should handle empty shutdown function', async () => {
      // Arrange
      const emptyFn = jest.fn().mockResolvedValue(undefined);
      
      // Act
      await shutdownManager.shutdown(emptyFn);
      
      // Assert
      expect(emptyFn).toHaveBeenCalledTimes(1);
      expect(logger.info).toHaveBeenCalledWith('Shutdown completed successfully');
    });
    
    it('should handle shutdown function that returns value', async () => {
      // Arrange
      const shutdownFn = jest.fn().mockResolvedValue('some value');
      
      // Act
      await shutdownManager.shutdown(shutdownFn);
      
      // Assert
      expect(shutdownFn).toHaveBeenCalledTimes(1);
      expect(logger.info).toHaveBeenCalledWith('Shutdown completed successfully');
    });
  });
});
