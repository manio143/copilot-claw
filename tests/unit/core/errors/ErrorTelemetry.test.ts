import { describe, it, expect, beforeEach } from '@jest/globals';
import { ErrorTelemetry } from '../../../../src/core/errors/ErrorTelemetry.js';
import { IEventBus } from '../../../../src/core/interfaces/IEventBus.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { ErrorEvent } from '../../../../src/core/errors/ErrorEvent.js';

describe('ErrorTelemetry', () => {
  let mockEventBus: IEventBus;
  let mockLogger: ILogger;
  let telemetry: ErrorTelemetry;

  beforeEach(() => {
    mockEventBus = {
      publish: jest.fn(),
      subscribe: jest.fn(),
      unsubscribe: jest.fn(),
    };

    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };

    telemetry = new ErrorTelemetry(mockEventBus, mockLogger);
  });

  describe('recordError', () => {
    it('should emit error event', async () => {
      const error = new Error('Test error');

      await telemetry.recordError(error, 'TestSource');

      expect(mockEventBus.publish).toHaveBeenCalledTimes(1);
      const publishedEvent = (mockEventBus.publish as any).mock.calls[0][0];
      expect(publishedEvent.eventName).toBe(ErrorEvent.EVENT_NAME);
      expect(publishedEvent.payload.message).toBe('Test error');
      expect(publishedEvent.payload.source).toBe('TestSource');
    });

    it('should log error', async () => {
      const error = new Error('Test error');

      await telemetry.recordError(error, 'TestSource');

      expect(mockLogger.error).toHaveBeenCalled();
    });

    it('should update error counters', async () => {
      const error = new Error('Test error');
      (error as any).code = 'TEST_ERROR';

      await telemetry.recordError(error, 'TestSource');
      await telemetry.recordError(error, 'TestSource');

      const stats = telemetry.getStats();
      expect(stats.total).toBe(2);
      expect(stats.byCode['TEST_ERROR']).toBe(2);
    });

    it('should mark as recoverable when specified', async () => {
      const error = new Error('Recoverable error');

      await telemetry.recordError(error, 'TestSource', true, 'Retrying');

      const publishedEvent = (mockEventBus.publish as any).mock.calls[0][0];
      expect(publishedEvent.payload.recoverable).toBe(true);
      expect(publishedEvent.payload.recoveryAction).toBe('Retrying');
    });
  });

  describe('recordRecoverableError', () => {
    it('should record error as recoverable', async () => {
      const error = new Error('Recoverable error');

      await telemetry.recordRecoverableError(error, 'TestSource', 'Using fallback');

      const publishedEvent = (mockEventBus.publish as any).mock.calls[0][0];
      expect(publishedEvent.payload.recoverable).toBe(true);
      expect(publishedEvent.payload.recoveryAction).toBe('Using fallback');
    });
  });

  describe('recordCriticalError', () => {
    it('should mark error as critical', async () => {
      const error = new Error('Critical error');

      await telemetry.recordCriticalError(error, 'TestSource');

      const publishedEvent = (mockEventBus.publish as any).mock.calls[0][0];
      expect(publishedEvent.payload.severity).toBe('critical');
    });

    it('should log as critical error', async () => {
      const error = new Error('Critical error');

      await telemetry.recordCriticalError(error, 'TestSource');

      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('CRITICAL'),
        error,
        undefined // context is undefined when error doesn't have a context property
      );
    });
  });

  describe('getStats', () => {
    it('should return error statistics', async () => {
      const error1 = new Error('Error 1');
      (error1 as any).code = 'ERROR_1';
      const error2 = new Error('Error 2');
      (error2 as any).code = 'ERROR_2';

      await telemetry.recordError(error1, 'Source1');
      await telemetry.recordError(error1, 'Source1');
      await telemetry.recordError(error2, 'Source2');

      const stats = telemetry.getStats();

      expect(stats.total).toBe(3);
      expect(stats.byCode['ERROR_1']).toBe(2);
      expect(stats.byCode['ERROR_2']).toBe(1);
      expect(stats.recent).toHaveLength(2);
    });

    it('should return recent errors sorted by time', async () => {
      const error1 = new Error('Error 1');
      (error1 as any).code = 'ERROR_1';
      const error2 = new Error('Error 2');
      (error2 as any).code = 'ERROR_2';

      await telemetry.recordError(error1, 'Source1');
      await new Promise((resolve) => setTimeout(resolve, 10));
      await telemetry.recordError(error2, 'Source2');

      const stats = telemetry.getStats();

      expect(stats.recent[0].code).toBe('ERROR_2'); // Most recent first
      expect(stats.recent[1].code).toBe('ERROR_1');
    });

    it('should limit recent errors to 10', async () => {
      for (let i = 0; i < 15; i++) {
        const error = new Error(`Error ${i}`);
        (error as any).code = `ERROR_${i}`;
        await telemetry.recordError(error, 'Source');
      }

      const stats = telemetry.getStats();

      expect(stats.recent).toHaveLength(10);
    });
  });

  describe('isRecurring', () => {
    it('should detect recurring errors', async () => {
      const error = new Error('Recurring error');
      (error as any).code = 'RECURRING_ERROR';

      await telemetry.recordError(error, 'Source');

      expect(telemetry.isRecurring('RECURRING_ERROR', 60000)).toBe(true);
    });

    it('should return false for non-recurring errors', async () => {
      expect(telemetry.isRecurring('NON_EXISTENT_ERROR', 60000)).toBe(false);
    });

    it('should respect time window', async () => {
      const error = new Error('Error');
      (error as any).code = 'ERROR_CODE';

      await telemetry.recordError(error, 'Source');

      // Wait for time window to pass
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(telemetry.isRecurring('ERROR_CODE', 20)).toBe(false);
      expect(telemetry.isRecurring('ERROR_CODE', 100)).toBe(true);
    });
  });

  describe('getErrorCount', () => {
    it('should return error count for code', async () => {
      const error = new Error('Error');
      (error as any).code = 'ERROR_CODE';

      await telemetry.recordError(error, 'Source');
      await telemetry.recordError(error, 'Source');
      await telemetry.recordError(error, 'Source');

      expect(telemetry.getErrorCount('ERROR_CODE')).toBe(3);
    });

    it('should return 0 for unknown error code', () => {
      expect(telemetry.getErrorCount('UNKNOWN')).toBe(0);
    });
  });

  describe('reset', () => {
    it('should clear all statistics', async () => {
      const error = new Error('Error');
      (error as any).code = 'ERROR_CODE';

      await telemetry.recordError(error, 'Source');

      telemetry.reset();

      const stats = telemetry.getStats();
      expect(stats.total).toBe(0);
      expect(stats.byCode).toEqual({});
      expect(stats.recent).toEqual([]);
    });
  });

  describe('Logging by severity', () => {
    it('should log warnings for warning-level errors', async () => {
      const error = new Error('Rate limit exceeded');

      await telemetry.recordError(error, 'TestSource');

      expect(mockLogger.warn).toHaveBeenCalled();
    });

    it('should log info for info-level errors', async () => {
      const error = new Error('Resource not found');

      await telemetry.recordError(error, 'TestSource');

      expect(mockLogger.info).toHaveBeenCalled();
    });

    it('should log errors for error-level errors', async () => {
      const error = new Error('Something failed');

      await telemetry.recordError(error, 'TestSource');

      expect(mockLogger.error).toHaveBeenCalled();
    });
  });

  describe('Context tracking', () => {
    it('should preserve error context in event', async () => {
      const error = new Error('Error with context');
      (error as any).context = { userId: '123', action: 'load_plugin' };

      await telemetry.recordError(error, 'PluginLoader');

      const publishedEvent = (mockEventBus.publish as any).mock.calls[0][0];
      expect(publishedEvent.payload.context).toEqual({
        userId: '123',
        action: 'load_plugin',
      });
    });
  });
});
