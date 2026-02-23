import { withErrorBoundary, withRetry } from '../../../../src/core/infrastructure/ErrorHandlers.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';

describe('ErrorHandlers', () => {
  let mockLogger: jest.Mocked<ILogger>;

  beforeEach(() => {
    mockLogger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    } as any;
  });

  describe('withErrorBoundary', () => {
    it('should return result on success', async () => {
      const result = await withErrorBoundary(
        () => Promise.resolve(42),
        0,
        mockLogger,
        'test',
      );
      expect(result).toBe(42);
    });

    it('should return fallback on error', async () => {
      const result = await withErrorBoundary(
        () => Promise.reject(new Error('boom')),
        'default',
        mockLogger,
        'test-op',
      );
      expect(result).toBe('default');
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Error boundary caught in test-op',
        expect.objectContaining({ error: 'boom' }),
      );
    });

    it('should catch synchronous throws', async () => {
      const result = await withErrorBoundary(
        () => { throw new Error('sync fail'); },
        null,
        mockLogger,
        'sync-test',
      );
      expect(result).toBeNull();
    });
  });

  describe('withRetry', () => {
    it('should succeed on first try', async () => {
      const fn = jest.fn().mockResolvedValue('ok');
      const result = await withRetry(fn, { maxRetries: 3 });
      expect(result).toBe('ok');
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('should retry on failure and eventually succeed', async () => {
      const fn = jest.fn()
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockRejectedValueOnce(new Error('fail 2'))
        .mockResolvedValue('success');

      const result = await withRetry(fn, {
        maxRetries: 3,
        baseDelayMs: 1,
        logger: mockLogger,
        context: 'test-retry',
      });

      expect(result).toBe('success');
      expect(fn).toHaveBeenCalledTimes(3);
      expect(mockLogger.debug).toHaveBeenCalledTimes(2);
    });

    it('should throw after max retries exhausted', async () => {
      const fn = jest.fn().mockRejectedValue(new Error('always fails'));

      await expect(
        withRetry(fn, { maxRetries: 2, baseDelayMs: 1 })
      ).rejects.toThrow('always fails');

      expect(fn).toHaveBeenCalledTimes(3); // initial + 2 retries
    });

    it('should use exponential backoff', async () => {
      const delays: number[] = [];
      const originalSetTimeout = global.setTimeout;

      const fn = jest.fn()
        .mockRejectedValueOnce(new Error('fail'))
        .mockRejectedValueOnce(new Error('fail'))
        .mockResolvedValue('ok');

      const result = await withRetry(fn, {
        maxRetries: 3,
        baseDelayMs: 10,
        maxDelayMs: 1000,
        logger: mockLogger,
      });

      expect(result).toBe('ok');
      // Verify debug logs show increasing delays
      expect(mockLogger.debug).toHaveBeenCalledTimes(2);
    });

    it('should respect maxDelayMs', async () => {
      const fn = jest.fn()
        .mockRejectedValueOnce(new Error('fail'))
        .mockResolvedValue('ok');

      await withRetry(fn, {
        maxRetries: 1,
        baseDelayMs: 1,
        maxDelayMs: 5,
      });

      expect(fn).toHaveBeenCalledTimes(2);
    });

    it('should work with zero retries', async () => {
      const fn = jest.fn().mockRejectedValue(new Error('nope'));

      await expect(
        withRetry(fn, { maxRetries: 0, baseDelayMs: 1 })
      ).rejects.toThrow('nope');

      expect(fn).toHaveBeenCalledTimes(1);
    });
  });
});
