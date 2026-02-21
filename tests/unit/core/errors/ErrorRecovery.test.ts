import { describe, it, expect } from '@jest/globals';
import { ErrorRecovery, DegradationLevel } from '../../../../src/core/errors/ErrorRecovery.js';
import { Result } from '../../../../src/core/types/Result.js';

describe('ErrorRecovery', () => {
  describe('withFallback', () => {
    it('should return primary result on success', async () => {
      const primary = jest.fn().mockResolvedValue('primary success');
      const fallback = jest.fn().mockResolvedValue('fallback');

      const result = await ErrorRecovery.withFallback(primary, fallback);

      expect(result).toBe('primary success');
      expect(primary).toHaveBeenCalledTimes(1);
      expect(fallback).not.toHaveBeenCalled();
    });

    it('should use fallback on primary failure', async () => {
      const primary = jest.fn().mockRejectedValue(new Error('primary failed'));
      const fallback = jest.fn().mockReturnValue('fallback success');

      const result = await ErrorRecovery.withFallback(primary, fallback);

      expect(result).toBe('fallback success');
      expect(primary).toHaveBeenCalledTimes(1);
      expect(fallback).toHaveBeenCalledTimes(1);
      expect(fallback).toHaveBeenCalledWith(expect.any(Error));
    });

    it('should use async fallback', async () => {
      const primary = jest.fn().mockRejectedValue(new Error('failed'));
      const fallback = jest.fn().mockResolvedValue('async fallback');

      const result = await ErrorRecovery.withFallback(primary, fallback);

      expect(result).toBe('async fallback');
    });

    it('should respect shouldFallback predicate', async () => {
      const primary = jest.fn().mockRejectedValue(new Error('network error'));
      const fallback = jest.fn().mockReturnValue('fallback');

      // Only fallback for network errors
      const shouldFallback = (error: Error) => error.message.includes('network');

      const result = await ErrorRecovery.withFallback(primary, fallback, shouldFallback);

      expect(result).toBe('fallback');
      expect(fallback).toHaveBeenCalled();
    });

    it('should not use fallback if shouldFallback returns false', async () => {
      const primary = jest.fn().mockRejectedValue(new Error('validation error'));
      const fallback = jest.fn().mockReturnValue('fallback');

      // Only fallback for network errors
      const shouldFallback = (error: Error) => error.message.includes('network');

      await expect(
        ErrorRecovery.withFallback(primary, fallback, shouldFallback)
      ).rejects.toThrow('validation error');

      expect(fallback).not.toHaveBeenCalled();
    });

    it('should accept config object format', async () => {
      const primary = jest.fn().mockRejectedValue(new Error('failed'));
      const fallback = jest.fn().mockReturnValue('fallback success');

      const result = await ErrorRecovery.withFallback({
        operation: primary,
        fallback,
      });

      expect(result).toBe('fallback success');
    });
  });

  describe('withDegradation', () => {
    it('should return NONE degradation level on success', async () => {
      const primary = jest.fn().mockResolvedValue('full functionality');
      const degraded = jest.fn().mockReturnValue('basic functionality');

      const result = await ErrorRecovery.withDegradation(
        primary,
        degraded,
        DegradationLevel.PARTIAL
      );

      expect(result.value).toBe('full functionality');
      expect(result.level).toBe(DegradationLevel.NONE);
      expect(result.reason).toBeUndefined();
      expect(degraded).not.toHaveBeenCalled();
    });

    it('should return degraded result with level on failure', async () => {
      const primary = jest.fn().mockRejectedValue(new Error('advanced feature unavailable'));
      const degraded = jest.fn().mockReturnValue('basic functionality');

      const result = await ErrorRecovery.withDegradation(
        primary,
        degraded,
        DegradationLevel.PARTIAL,
        'Advanced features disabled'
      );

      expect(result.value).toBe('basic functionality');
      expect(result.level).toBe(DegradationLevel.PARTIAL);
      expect(result.reason).toBe('Advanced features disabled');
    });

    it('should include error message as reason if not provided', async () => {
      const primary = jest.fn().mockRejectedValue(new Error('feature failed'));
      const degraded = jest.fn().mockReturnValue('fallback');

      const result = await ErrorRecovery.withDegradation(
        primary,
        degraded,
        DegradationLevel.REDUCED
      );

      expect(result.reason).toBe('feature failed');
    });
  });

  describe('withDefault', () => {
    it('should return default value on failure', async () => {
      const operation = jest.fn().mockRejectedValue(new Error('failed'));
      const defaultValue = 'default';

      const result = await ErrorRecovery.withDefault(operation, defaultValue);

      expect(result).toBe('default');
    });

    it('should return operation result on success', async () => {
      const operation = jest.fn().mockResolvedValue('success');
      const defaultValue = 'default';

      const result = await ErrorRecovery.withDefault(operation, defaultValue);

      expect(result).toBe('success');
    });
  });

  describe('withTransform', () => {
    it('should transform errors', async () => {
      class CustomError extends Error {
        constructor(message: string) {
          super(message);
          this.name = 'CustomError';
        }
      }

      const operation = jest.fn().mockRejectedValue(new Error('original error'));
      const transform = (error: Error) => new CustomError(`Transformed: ${error.message}`);

      await expect(
        ErrorRecovery.withTransform(operation, transform)
      ).rejects.toThrow(CustomError);

      await expect(
        ErrorRecovery.withTransform(operation, transform)
      ).rejects.toThrow('Transformed: original error');
    });

    it('should not transform on success', async () => {
      const operation = jest.fn().mockResolvedValue('success');
      const transform = jest.fn();

      const result = await ErrorRecovery.withTransform(operation, transform);

      expect(result).toBe('success');
      expect(transform).not.toHaveBeenCalled();
    });
  });

  describe('toResult', () => {
    it('should convert success to Result.ok', async () => {
      const operation = jest.fn().mockResolvedValue('success');

      const result = await ErrorRecovery.toResult(operation);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toBe('success');
    });

    it('should convert error to Result.fail', async () => {
      const error = new Error('failed');
      const operation = jest.fn().mockRejectedValue(error);

      const result = await ErrorRecovery.toResult(operation);

      expect(result.isFailure()).toBe(true);
      expect(result.getError()).toBe(error);
    });
  });

  describe('firstSuccess', () => {
    it('should return first successful operation', async () => {
      const op1 = jest.fn().mockRejectedValue(new Error('fail 1'));
      const op2 = jest.fn().mockResolvedValue('success 2');
      const op3 = jest.fn().mockResolvedValue('success 3');

      const result = await ErrorRecovery.firstSuccess([op1, op2, op3]);

      expect(result).toBe('success 2');
      expect(op1).toHaveBeenCalled();
      expect(op2).toHaveBeenCalled();
      expect(op3).not.toHaveBeenCalled(); // Should stop after first success
    });

    it('should throw AggregateError if all fail', async () => {
      const op1 = jest.fn().mockRejectedValue(new Error('fail 1'));
      const op2 = jest.fn().mockRejectedValue(new Error('fail 2'));
      const op3 = jest.fn().mockRejectedValue(new Error('fail 3'));

      await expect(ErrorRecovery.firstSuccess([op1, op2, op3])).rejects.toThrow(
        'All 3 operations failed'
      );
    });

    it('should return immediately on first success', async () => {
      const op1 = jest.fn().mockResolvedValue('success 1');
      const op2 = jest.fn().mockResolvedValue('success 2');

      const result = await ErrorRecovery.firstSuccess([op1, op2]);

      expect(result).toBe('success 1');
      expect(op2).not.toHaveBeenCalled();
    });
  });

  describe('withTimeout', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.runOnlyPendingTimers();
      jest.useRealTimers();
    });

    it('should use fallback on timeout', async () => {
      const operation = jest.fn().mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve('too slow'), 1000))
      );
      const fallback = jest.fn().mockReturnValue('fallback');

      const resultPromise = ErrorRecovery.withTimeout(operation, 50, fallback);
      
      // Advance time to trigger timeout
      jest.advanceTimersByTime(50);
      
      const result = await resultPromise;

      expect(result).toBe('fallback');
      expect(fallback).toHaveBeenCalled();
    });

    it('should return operation result if completes in time', async () => {
      const operation = jest.fn().mockResolvedValue('fast');
      const fallback = jest.fn().mockReturnValue('fallback');

      const result = await ErrorRecovery.withTimeout(operation, 1000, fallback);

      expect(result).toBe('fast');
      expect(fallback).not.toHaveBeenCalled();
    });
  });

  describe('mapWithRecovery', () => {
    it('should map all items successfully', async () => {
      const items = [1, 2, 3];
      const mapper = jest.fn((x: number) => Promise.resolve(x * 2));

      const results = await ErrorRecovery.mapWithRecovery(items, mapper);

      expect(results).toEqual([2, 4, 6]);
      expect(mapper).toHaveBeenCalledTimes(3);
    });

    it('should continue on errors and return nulls', async () => {
      const items = [1, 2, 3];
      const mapper = jest.fn((x: number) => {
        if (x === 2) throw new Error('fail');
        return Promise.resolve(x * 2);
      });

      const results = await ErrorRecovery.mapWithRecovery(items, mapper);

      expect(results).toEqual([2, null, 6]);
    });

    it('should use onError handler', async () => {
      const items = [1, 2, 3];
      const mapper = jest.fn((x: number) => {
        if (x === 2) throw new Error('fail');
        return Promise.resolve(x * 2);
      });
      const onError = jest.fn((error, item) => item * 10);

      const results = await ErrorRecovery.mapWithRecovery(items, mapper, onError);

      expect(results).toEqual([2, 20, 6]);
      expect(onError).toHaveBeenCalledWith(expect.any(Error), 2, 1);
    });

    it('should pass index to mapper', async () => {
      const items = ['a', 'b'];
      const mapper = jest.fn((item, index) => Promise.resolve(`${item}${index}`));

      const results = await ErrorRecovery.mapWithRecovery(items, mapper);

      expect(results).toEqual(['a0', 'b1']);
    });
  });

  describe('filterSuccesses', () => {
    it('should filter out null values', () => {
      const results = [1, null, 2, null, 3];

      const successes = ErrorRecovery.filterSuccesses(results);

      expect(successes).toEqual([1, 2, 3]);
    });

    it('should return empty array if all null', () => {
      const results = [null, null, null];

      const successes = ErrorRecovery.filterSuccesses(results);

      expect(successes).toEqual([]);
    });
  });

  describe('partialSuccess', () => {
    it('should separate successes and failures', async () => {
      const op1 = jest.fn().mockResolvedValue('success 1');
      const op2 = jest.fn().mockRejectedValue(new Error('fail 1'));
      const op3 = jest.fn().mockResolvedValue('success 2');
      const op4 = jest.fn().mockRejectedValue(new Error('fail 2'));

      const result = await ErrorRecovery.partialSuccess([op1, op2, op3, op4]);

      expect(result.successes).toEqual(['success 1', 'success 2']);
      expect(result.failures).toHaveLength(2);
      expect(result.failures[0].index).toBe(1);
      expect(result.failures[1].index).toBe(3);
    });

    it('should handle all successes', async () => {
      const op1 = jest.fn().mockResolvedValue('success 1');
      const op2 = jest.fn().mockResolvedValue('success 2');

      const result = await ErrorRecovery.partialSuccess([op1, op2]);

      expect(result.successes).toEqual(['success 1', 'success 2']);
      expect(result.failures).toEqual([]);
    });

    it('should handle all failures', async () => {
      const op1 = jest.fn().mockRejectedValue(new Error('fail 1'));
      const op2 = jest.fn().mockRejectedValue(new Error('fail 2'));

      const result = await ErrorRecovery.partialSuccess([op1, op2]);

      expect(result.successes).toEqual([]);
      expect(result.failures).toHaveLength(2);
    });
  });

  describe('ignoreErrors', () => {
    it('should return result on success', async () => {
      const operation = jest.fn().mockResolvedValue('success');
      const shouldIgnore = jest.fn();

      const result = await ErrorRecovery.ignoreErrors(operation, shouldIgnore);

      expect(result).toBe('success');
      expect(shouldIgnore).not.toHaveBeenCalled();
    });

    it('should ignore specified errors', async () => {
      const operation = jest.fn().mockRejectedValue(new Error('ignorable'));
      const shouldIgnore = (error: Error) => error.message === 'ignorable';

      const result = await ErrorRecovery.ignoreErrors(operation, shouldIgnore);

      expect(result).toBeUndefined();
    });

    it('should return default value for ignored errors', async () => {
      const operation = jest.fn().mockRejectedValue(new Error('ignorable'));
      const shouldIgnore = (error: Error) => error.message === 'ignorable';

      const result = await ErrorRecovery.ignoreErrors(operation, shouldIgnore, 'default');

      expect(result).toBe('default');
    });

    it('should not ignore non-matching errors', async () => {
      const operation = jest.fn().mockRejectedValue(new Error('serious'));
      const shouldIgnore = (error: Error) => error.message === 'ignorable';

      await expect(
        ErrorRecovery.ignoreErrors(operation, shouldIgnore)
      ).rejects.toThrow('serious');
    });
  });

  describe('withRecoveryChain', () => {
    it('should return operation result on success', async () => {
      const operation = jest.fn().mockResolvedValue('success');
      const recovery1 = jest.fn().mockReturnValue('recovery 1');
      const recovery2 = jest.fn().mockReturnValue('recovery 2');

      const result = await ErrorRecovery.withRecoveryChain(operation, [recovery1, recovery2]);

      expect(result).toBe('success');
      expect(recovery1).not.toHaveBeenCalled();
      expect(recovery2).not.toHaveBeenCalled();
    });

    it('should try first recovery on failure', async () => {
      const operation = jest.fn().mockRejectedValue(new Error('failed'));
      const recovery1 = jest.fn().mockReturnValue('recovery 1');
      const recovery2 = jest.fn().mockReturnValue('recovery 2');

      const result = await ErrorRecovery.withRecoveryChain(operation, [recovery1, recovery2]);

      expect(result).toBe('recovery 1');
      expect(recovery1).toHaveBeenCalledWith(expect.any(Error));
      expect(recovery2).not.toHaveBeenCalled();
    });

    it('should try subsequent recoveries if first fails', async () => {
      const operation = jest.fn().mockRejectedValue(new Error('failed'));
      const recovery1 = jest.fn().mockRejectedValue(new Error('recovery 1 failed'));
      const recovery2 = jest.fn().mockReturnValue('recovery 2');
      const recovery3 = jest.fn().mockReturnValue('recovery 3');

      const result = await ErrorRecovery.withRecoveryChain(operation, [
        recovery1,
        recovery2,
        recovery3,
      ]);

      expect(result).toBe('recovery 2');
      expect(recovery1).toHaveBeenCalled();
      expect(recovery2).toHaveBeenCalled();
      expect(recovery3).not.toHaveBeenCalled();
    });

    it('should throw original error if all recoveries fail', async () => {
      const originalError = new Error('original failure');
      const operation = jest.fn().mockRejectedValue(originalError);
      const recovery1 = jest.fn().mockRejectedValue(new Error('recovery 1 failed'));
      const recovery2 = jest.fn().mockRejectedValue(new Error('recovery 2 failed'));

      await expect(
        ErrorRecovery.withRecoveryChain(operation, [recovery1, recovery2])
      ).rejects.toThrow('original failure');
    });
  });
});
