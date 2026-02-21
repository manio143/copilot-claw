import { DomainError } from '../../../src/core/errors/DomainError.js';
import { ValidationError } from '../../../src/core/errors/ValidationError.js';
import { NotFoundError } from '../../../src/core/errors/NotFoundError.js';
import { ConfigurationError } from '../../../src/core/errors/ConfigurationError.js';
import { PluginError } from '../../../src/core/errors/PluginError.js';

describe('DomainError', () => {
  describe('creation and properties', () => {
    it('should create error with code and message', () => {
      const error = new ValidationError('INVALID_INPUT', 'Bad value');

      expect(error.code).toBe('INVALID_INPUT');
      expect(error.message).toBe('Bad value');
      expect(error.name).toBe('ValidationError');
    });

    it('should include context when provided', () => {
      const context = { field: 'email', value: 'invalid' };
      const error = new ValidationError('INVALID_EMAIL', 'Invalid email format', context);

      expect(error.context).toEqual(context);
      expect(error.context?.field).toBe('email');
    });

    it('should work without context', () => {
      const error = new ValidationError('CODE', 'Message');

      expect(error.context).toBeUndefined();
    });
  });

  describe('toJSON', () => {
    it('should serialize error correctly', () => {
      const context = { field: 'username' };
      const error = new ValidationError('INVALID_USER', 'Invalid username', context);
      const json = error.toJSON();

      expect(json.name).toBe('ValidationError');
      expect(json.code).toBe('INVALID_USER');
      expect(json.message).toBe('Invalid username');
      expect(json.context).toEqual(context);
    });

    it('should handle undefined context', () => {
      const error = new ValidationError('CODE', 'Message');
      const json = error.toJSON();

      expect(json).toHaveProperty('name');
      expect(json).toHaveProperty('code');
      expect(json).toHaveProperty('message');
      expect(json.context).toBeUndefined();
    });
  });

  describe('stack trace', () => {
    it('should capture stack trace', () => {
      const error = new ValidationError('CODE', 'Message');

      expect(error.stack).toBeDefined();
      expect(error.stack).toContain('ValidationError');
    });
  });

  describe('error hierarchy', () => {
    it('should create ValidationError with correct properties', () => {
      const error = new ValidationError('INVALID_EMAIL', 'Invalid format');

      expect(error).toBeInstanceOf(ValidationError);
      expect(error).toBeInstanceOf(DomainError);
      expect(error).toBeInstanceOf(Error);
      expect(error.code).toBe('INVALID_EMAIL');
    });

    it('should create NotFoundError with correct properties', () => {
      const error = new NotFoundError('PLUGIN_NOT_FOUND', 'Plugin missing');

      expect(error).toBeInstanceOf(NotFoundError);
      expect(error).toBeInstanceOf(DomainError);
      expect(error.code).toBe('PLUGIN_NOT_FOUND');
    });

    it('should create ConfigurationError with correct properties', () => {
      const error = new ConfigurationError('INVALID_CONFIG', 'Bad config');

      expect(error).toBeInstanceOf(ConfigurationError);
      expect(error).toBeInstanceOf(DomainError);
      expect(error.code).toBe('INVALID_CONFIG');
    });

    it('should create PluginError with correct properties', () => {
      const error = new PluginError('LOAD_FAILED', 'Failed to load');

      expect(error).toBeInstanceOf(PluginError);
      expect(error).toBeInstanceOf(DomainError);
      expect(error.code).toBe('LOAD_FAILED');
    });
  });
});
