import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { RetryStrategy, CircuitState } from '../../../../src/core/errors/RetryStrategy.js';

describe('RetryStrategy', () => {
  describe('Basic Retry', () => {
    it('should succeed on first attempt', async () => {
      const strategy = new RetryStrategy({ maxRetries: 3 });
      const operation = jest.fn<() => Promise<string>>().mockResolvedValue('success');

      const result = await strategy.execute(operation);

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(1);
    });

    it('should retry on failure and eventually succeed', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 3,
        initialDelayMs: 10,
      });

      const operation = jest
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(new Error('network error 1'))
        .mockRejectedValueOnce(new Error('network error 2'))
        .mockResolvedValue('success');

      const result = await strategy.execute(operation);

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(3);
    });

    it('should fail after max retries', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 2,
        initialDelayMs: 10,
      });

      const operation = jest.fn<() => Promise<string>>().mockRejectedValue(new Error('network timeout'));

      await expect(strategy.execute(operation)).rejects.toThrow('network timeout');
      expect(operation).toHaveBeenCalledTimes(3); // initial + 2 retries
    });

    it('should not retry non-retryable errors', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 3,
        initialDelayMs: 10,
      });

      const operation = jest.fn<() => Promise<string>>().mockRejectedValue(new Error('validation error'));

      await expect(strategy.execute(operation)).rejects.toThrow('validation error');
      expect(operation).toHaveBeenCalledTimes(1); // No retries
    });

    it('should retry network errors', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 2,
        initialDelayMs: 10,
      });

      const operation = jest
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(new Error('network timeout'))
        .mockResolvedValue('success');

      const result = await strategy.execute(operation);

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(2);
    });

    it('should retry on 500 status code', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 2,
        initialDelayMs: 10,
      });

      const error = new Error('Server error');
      (error as any).statusCode = 500;

      const operation = jest.fn<() => Promise<string>>().mockRejectedValueOnce(error).mockResolvedValue('success');

      const result = await strategy.execute(operation);

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(2);
    });

    it('should retry on 429 rate limit', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 2,
        initialDelayMs: 10,
      });

      const error = new Error('Rate limited');
      (error as any).statusCode = 429;

      const operation = jest.fn<() => Promise<string>>().mockRejectedValueOnce(error).mockResolvedValue('success');

      const result = await strategy.execute(operation);

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(2);
    });

    it('should not retry on 400 status code', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 3,
        initialDelayMs: 10,
      });

      const error = new Error('Bad request');
      (error as any).statusCode = 400;

      const operation = jest.fn<() => Promise<string>>().mockRejectedValue(error);

      await expect(strategy.execute(operation)).rejects.toThrow('Bad request');
      expect(operation).toHaveBeenCalledTimes(1); // No retries
    });
  });

  describe('Exponential Backoff', () => {
    it('should increase delay exponentially', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 3,
        initialDelayMs: 100,
        backoffMultiplier: 2,
      });

      const delays: number[] = [];
      const onRetry = jest.fn((attempt: { delayMs: number }) => {
        delays.push(attempt.delayMs);
      });

      const operation = jest.fn<() => Promise<string>>().mockRejectedValue(new Error('network error'));

      await expect(strategy.execute(operation, onRetry)).rejects.toThrow();

      expect(delays).toEqual([100, 200, 400]);
    });

    it('should cap delay at maxDelayMs', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 5,
        initialDelayMs: 100,
        maxDelayMs: 500,
        backoffMultiplier: 2,
      });

      const delays: number[] = [];
      const onRetry = jest.fn((attempt: { delayMs: number }) => {
        delays.push(attempt.delayMs);
      });

      const operation = jest.fn<() => Promise<string>>().mockRejectedValue(new Error('network error'));

      await expect(strategy.execute(operation, onRetry)).rejects.toThrow();

      // 100, 200, 400, 500 (capped), 500 (capped)
      expect(delays).toEqual([100, 200, 400, 500, 500]);
    });
  });

  describe('Circuit Breaker', () => {
    it('should open circuit after threshold failures', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 0,
        initialDelayMs: 10,
      }).withCircuitBreaker({
        failureThreshold: 3,
        resetTimeoutMs: 1000,
        successThreshold: 2,
      });

      const operation = jest.fn<() => Promise<string>>().mockRejectedValue(new Error('fail'));

      // Cause 3 failures to open circuit
      await expect(strategy.execute(operation)).rejects.toThrow();
      await expect(strategy.execute(operation)).rejects.toThrow();
      await expect(strategy.execute(operation)).rejects.toThrow();

      expect(strategy.getCircuitState()).toBe(CircuitState.OPEN);

      // Next call should fail immediately due to open circuit
      await expect(strategy.execute(operation)).rejects.toThrow('Circuit breaker is OPEN');
    });

    it('should transition to half-open after reset timeout', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 0,
        initialDelayMs: 10,
      }).withCircuitBreaker({
        failureThreshold: 2,
        resetTimeoutMs: 50, // Short timeout for testing
        successThreshold: 1,
      });

      const operation = jest.fn<() => Promise<string>>().mockRejectedValue(new Error('fail'));

      // Open circuit
      await expect(strategy.execute(operation)).rejects.toThrow();
      await expect(strategy.execute(operation)).rejects.toThrow();

      expect(strategy.getCircuitState()).toBe(CircuitState.OPEN);

      // Wait for reset timeout
      await new Promise((resolve) => setTimeout(resolve, 60));

      // Next operation should be allowed (half-open)
      operation.mockResolvedValue('success');
      const result = await strategy.execute(operation);

      expect(result).toBe('success');
      expect(strategy.getCircuitState()).toBe(CircuitState.CLOSED);
    });

    it('should reset failure count on success', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 0,
        initialDelayMs: 10,
      }).withCircuitBreaker({
        failureThreshold: 3,
        resetTimeoutMs: 1000,
        successThreshold: 1,
      });

      const operation = jest.fn<() => Promise<string>>();

      // Two failures
      operation.mockRejectedValueOnce(new Error('fail 1'));
      await expect(strategy.execute(operation)).rejects.toThrow();

      operation.mockRejectedValueOnce(new Error('fail 2'));
      await expect(strategy.execute(operation)).rejects.toThrow();

      // Success - should reset counter
      operation.mockResolvedValueOnce('success');
      await strategy.execute(operation);

      // Another failure - should not open circuit yet
      operation.mockRejectedValueOnce(new Error('fail 3'));
      await expect(strategy.execute(operation)).rejects.toThrow();

      expect(strategy.getCircuitState()).toBe(CircuitState.CLOSED);
    });
  });

  describe('Custom Retry Condition', () => {
    it('should use custom retry condition', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 3,
        initialDelayMs: 10,
        isRetryable: (error: Error) => error.message.includes('retry me'),
      });

      // Should retry
      const retryableOp = jest
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(new Error('retry me'))
        .mockResolvedValue('success');

      const result1 = await strategy.execute(retryableOp);
      expect(result1).toBe('success');
      expect(retryableOp).toHaveBeenCalledTimes(2);

      // Should not retry
      const nonRetryableOp = jest.fn<() => Promise<string>>().mockRejectedValue(new Error('do not retry'));

      await expect(strategy.execute(nonRetryableOp)).rejects.toThrow('do not retry');
      expect(nonRetryableOp).toHaveBeenCalledTimes(1);
    });
  });

  describe('executeWhile', () => {
    it('should retry while condition is true', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 5,
        initialDelayMs: 10,
      });

      let attempts = 0;
      const operation = jest.fn<() => Promise<string>>().mockImplementation(() => {
        attempts++;
        if (attempts < 3) {
          throw new Error('not yet');
        }
        return Promise.resolve('success');
      });

      const result = await strategy.executeWhile(
        operation,
        (error, attempt) => attempt < 3
      );

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(3);
    });
  });

  describe('onRetry callback', () => {
    it('should call onRetry callback with attempt info', async () => {
      const strategy = new RetryStrategy({
        maxRetries: 2,
        initialDelayMs: 10,
      });

      const onRetry = jest.fn();
      const operation = jest
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(new Error('network error'))
        .mockResolvedValue('success');

      await strategy.execute(operation, onRetry);

      expect(onRetry).toHaveBeenCalledTimes(1);
      expect(onRetry).toHaveBeenCalledWith(
        expect.objectContaining({
          attemptNumber: 1,
          totalAttempts: 3,
          delayMs: 10,
          error: expect.any(Error),
        })
      );
    });
  });
});
