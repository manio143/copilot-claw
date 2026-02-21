import { ConsoleLogger, LogLevel } from '../../../src/core/infrastructure/ConsoleLogger.js';

describe('ConsoleLogger', () => {
  // Mock console methods
  let mockDebug: jest.SpyInstance;
  let mockInfo: jest.SpyInstance;
  let mockWarn: jest.SpyInstance;
  let mockError: jest.SpyInstance;

  beforeEach(() => {
    mockDebug = jest.spyOn(console, 'debug').mockImplementation(() => {});
    mockInfo = jest.spyOn(console, 'info').mockImplementation(() => {});
    mockWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    mockDebug.mockRestore();
    mockInfo.mockRestore();
    mockWarn.mockRestore();
    mockError.mockRestore();
  });

  describe('debug logging', () => {
    it('should log at DEBUG level', () => {
      const logger = new ConsoleLogger(LogLevel.DEBUG);
      logger.debug('test message', { key: 'value' });

      expect(mockDebug).toHaveBeenCalledTimes(1);
      const logged = mockDebug.mock.calls[0][0];
      expect(logged).toContain('DEBUG');
      expect(logged).toContain('test message');
      expect(logged).toContain('"key":"value"');
    });

    it('should not log at INFO level', () => {
      const logger = new ConsoleLogger(LogLevel.INFO);
      logger.debug('test message');

      expect(mockDebug).not.toHaveBeenCalled();
    });
  });

  describe('info logging', () => {
    it('should log at INFO level', () => {
      const logger = new ConsoleLogger(LogLevel.INFO);
      logger.info('test message', { user: 'alice' });

      expect(mockInfo).toHaveBeenCalledTimes(1);
      const logged = mockInfo.mock.calls[0][0];
      expect(logged).toContain('INFO');
      expect(logged).toContain('test message');
      expect(logged).toContain('"user":"alice"');
    });

    it('should not log at WARN level', () => {
      const logger = new ConsoleLogger(LogLevel.WARN);
      logger.info('test message');

      expect(mockInfo).not.toHaveBeenCalled();
    });
  });

  describe('warn logging', () => {
    it('should log at WARN level', () => {
      const logger = new ConsoleLogger(LogLevel.WARN);
      logger.warn('warning message', { code: 123 });

      expect(mockWarn).toHaveBeenCalledTimes(1);
      const logged = mockWarn.mock.calls[0][0];
      expect(logged).toContain('WARN');
      expect(logged).toContain('warning message');
      expect(logged).toContain('"code":123');
    });
  });

  describe('error logging', () => {
    it('should log with error object', () => {
      const logger = new ConsoleLogger(LogLevel.ERROR);
      const testError = new Error('test error');
      logger.error('error occurred', testError, { attempt: 1 });

      expect(mockError).toHaveBeenCalledTimes(1);
      const logged = mockError.mock.calls[0][0];
      expect(logged).toContain('ERROR');
      expect(logged).toContain('error occurred');
      expect(logged).toContain('test error');
      expect(logged).toContain('"attempt":1');
    });

    it('should log without error object', () => {
      const logger = new ConsoleLogger(LogLevel.ERROR);
      logger.error('error message', undefined, { code: 500 });

      expect(mockError).toHaveBeenCalledTimes(1);
      const logged = mockError.mock.calls[0][0];
      expect(logged).toContain('ERROR');
      expect(logged).toContain('error message');
      expect(logged).toContain('"code":500');
    });
  });

  describe('log format', () => {
    it('should include ISO timestamp', () => {
      const logger = new ConsoleLogger(LogLevel.INFO);
      logger.info('test');

      expect(mockInfo).toHaveBeenCalledTimes(1);
      const logged = mockInfo.mock.calls[0][0];
      // Match ISO 8601 format: [2026-02-20T08:00:00.000Z]
      expect(logged).toMatch(/\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\]/);
    });

    it('should include context as JSON', () => {
      const logger = new ConsoleLogger(LogLevel.INFO);
      logger.info('test', { nested: { key: 'value' } });

      expect(mockInfo).toHaveBeenCalledTimes(1);
      const logged = mockInfo.mock.calls[0][0];
      expect(logged).toContain('{"nested":{"key":"value"}}');
    });

    it('should work without context', () => {
      const logger = new ConsoleLogger(LogLevel.INFO);
      logger.info('test');

      expect(mockInfo).toHaveBeenCalledTimes(1);
      const logged = mockInfo.mock.calls[0][0];
      expect(logged).toContain('test');
      expect(logged).not.toContain('undefined');
      expect(logged).not.toContain('{}');
    });
  });

  describe('log level filtering', () => {
    it('should respect ERROR level for all methods', () => {
      const logger = new ConsoleLogger(LogLevel.ERROR);

      logger.debug('debug');
      logger.info('info');
      logger.warn('warn');
      logger.error('error');

      expect(mockDebug).not.toHaveBeenCalled();
      expect(mockInfo).not.toHaveBeenCalled();
      expect(mockWarn).not.toHaveBeenCalled();
      expect(mockError).toHaveBeenCalledTimes(1);
    });
  });
});
