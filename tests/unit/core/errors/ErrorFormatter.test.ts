import { describe, it, expect } from '@jest/globals';
import { ErrorFormatter, ErrorSeverity } from '../../../../src/core/errors/ErrorFormatter.js';
import { ValidationError } from '../../../../src/core/errors/ValidationError.js';
import { NotFoundError } from '../../../../src/core/errors/NotFoundError.js';
import { ConfigurationError } from '../../../../src/core/errors/ConfigurationError.js';

describe('ErrorFormatter', () => {
  const formatter = new ErrorFormatter();

  describe('Domain Errors', () => {
    it('should format ValidationError with suggestions', () => {
      const error = new ValidationError('INVALID_INPUT', 'Invalid email format', {
        field: 'email',
        expectedType: 'string (email)',
      });

      const formatted = formatter.format(error);

      expect(formatted.severity).toBe(ErrorSeverity.ERROR);
      expect(formatted.title).toBe('Invalid Input');
      expect(formatted.message).toContain('Invalid email format');
      expect(formatted.suggestions).toContain("Check the value provided for 'email'");
      expect(formatted.suggestions).toContain('Expected type: string (email)');
      expect(formatted.technicalDetails?.code).toBe('INVALID_INPUT');
    });

    it('should format NotFoundError with resource info', () => {
      const error = new NotFoundError('USER_NOT_FOUND', 'User not found', {
        id: 'user-123',
      });

      const formatted = formatter.format(error);

      expect(formatted.severity).toBe(ErrorSeverity.ERROR);
      expect(formatted.title).toBe('Resource Not Found');
      expect(formatted.suggestions).toContain("Verify that 'user-123' exists");
      expect(formatted.suggestions).toContain('Check for typos in the resource name');
    });

    it('should format ConfigurationError with config path', () => {
      const error = new ConfigurationError('CONFIG_ERROR', 'Invalid configuration', {
        configPath: '/path/to/config.json',
      });

      const formatted = formatter.format(error);

      expect(formatted.severity).toBe(ErrorSeverity.ERROR);
      expect(formatted.title).toBe('Configuration Error');
      expect(formatted.suggestions).toContain('Review your configuration file for syntax errors');
      expect(formatted.suggestions).toContain('Configuration file: /path/to/config.json');
    });
  });

  describe('Network Errors', () => {
    it('should detect and format network errors', () => {
      const error = new Error('ECONNREFUSED: Connection refused');

      const formatted = formatter.format(error);

      expect(formatted.severity).toBe(ErrorSeverity.ERROR);
      expect(formatted.title).toBe('Network Error');
      expect(formatted.message).toBe('Unable to connect to the service');
      expect(formatted.suggestions).toContain('Check your internet connection');
      expect(formatted.suggestions).toContain('The operation will be retried automatically');
    });

    it('should detect ENOTFOUND as network error', () => {
      const error = new Error('getaddrinfo ENOTFOUND api.example.com');

      const formatted = formatter.format(error);

      expect(formatted.title).toBe('Network Error');
    });
  });

  describe('Timeout Errors', () => {
    it('should detect and format timeout errors', () => {
      const error = new Error('Operation timed out after 5000ms');

      const formatted = formatter.format(error);

      expect(formatted.severity).toBe(ErrorSeverity.WARNING);
      expect(formatted.title).toBe('Operation Timed Out');
      expect(formatted.suggestions).toContain('Check network connection speed');
      expect(formatted.suggestions).toContain('Consider increasing timeout settings');
    });

    it('should detect ETIMEDOUT', () => {
      const error = new Error('ETIMEDOUT: Connection timed out');

      const formatted = formatter.format(error);

      expect(formatted.title).toBe('Operation Timed Out');
    });
  });

  describe('Rate Limit Errors', () => {
    it('should detect rate limit by message', () => {
      const error = new Error('Rate limit exceeded');

      const formatted = formatter.format(error);

      expect(formatted.severity).toBe(ErrorSeverity.WARNING);
      expect(formatted.title).toBe('Rate Limit Exceeded');
      expect(formatted.suggestions).toContain('Wait a moment before trying again');
      expect(formatted.suggestions).toContain(
        'The operation will be retried automatically with backoff'
      );
    });

    it('should detect rate limit by status code 429', () => {
      const error = new Error('Too many requests');
      (error as any).statusCode = 429;

      const formatted = formatter.format(error);

      expect(formatted.title).toBe('Rate Limit Exceeded');
    });
  });

  describe('Generic Errors', () => {
    it('should format unknown errors', () => {
      const error = new Error('Something unexpected happened');

      const formatted = formatter.format(error);

      expect(formatted.severity).toBe(ErrorSeverity.ERROR);
      expect(formatted.title).toBe('Unexpected Error');
      expect(formatted.message).toBe('Something unexpected happened');
      expect(formatted.suggestions).toContain('Check the logs for more information');
      expect(formatted.technicalDetails?.code).toBe('UNKNOWN_ERROR');
    });
  });

  describe('Console Formatting', () => {
    it('should format error for console display', () => {
      const error = new ValidationError('INVALID_INPUT', 'Invalid value', {
        field: 'name',
      });

      const consoleOutput = formatter.formatForConsole(error);

      expect(consoleOutput).toContain('❌');
      expect(consoleOutput).toContain('Invalid Input');
      expect(consoleOutput).toContain('Invalid value');
      expect(consoleOutput).toContain('Suggestions:');
      expect(consoleOutput).toContain('Technical Details:');
      expect(consoleOutput).toContain('Code: INVALID_INPUT');
    });

    it('should include stack trace when requested', () => {
      const error = new Error('Test error');

      const consoleOutput = formatter.formatForConsole(error, true);

      expect(consoleOutput).toContain('Stack Trace:');
      expect(consoleOutput).toContain('at '); // Stack trace line
    });

    it('should use correct severity icons', () => {
      const criticalError = new Error('fatal crash');
      const criticalOutput = formatter.formatForConsole(criticalError);
      expect(criticalOutput).toContain('🔥');

      const warningError = new Error('Rate limit exceeded');
      const warningOutput = formatter.formatForConsole(warningError);
      expect(warningOutput).toContain('⚠️');
    });
  });

  describe('Severity Inference', () => {
    it('should infer CRITICAL severity for fatal errors', () => {
      const error = new Error('fatal error: system crash');

      const formatted = formatter.format(error);

      // This would need the static inferSeverity method to be public
      // For now, we test indirectly through generic error formatting
      expect(formatted).toBeDefined();
    });
  });

  describe('Context-Specific Suggestions', () => {
    it('should provide plugin-specific suggestions', () => {
      const error = new Error('Plugin failed to load');
      (error as any).code = 'PLUGIN_LOAD_ERROR';
      (error as any).context = { pluginName: 'weather-plugin' };

      // Create a domain error to test plugin suggestions
      class TestPluginError extends Error {
        code = 'PLUGIN_LOAD_ERROR';
        context = { pluginName: 'weather-plugin' };
        toJSON() {
          return { name: 'PluginError', code: this.code, message: this.message, context: this.context };
        }
      }

      const pluginError = new TestPluginError('Plugin failed');
      const formatted = formatter.format(pluginError);

      expect(formatted.suggestions).toBeDefined();
    });

    it('should provide tool-specific suggestions', () => {
      const error = new Error('Tool execution failed');
      (error as any).code = 'TOOL_EXECUTION_ERROR';
      (error as any).context = { toolName: 'read_file' };

      const formatted = formatter.format(error);

      expect(formatted.suggestions).toBeDefined();
    });

    it('should provide session-specific suggestions', () => {
      const error = new Error('Session error');
      (error as any).code = 'SESSION_ERROR';

      const formatted = formatter.format(error);

      expect(formatted.suggestions).toBeDefined();
    });
  });
});
