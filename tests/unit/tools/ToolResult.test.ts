/**
 * Tests for ToolResult value object
 */

import { ToolResult } from '../../../src/tools/domain/value-objects/ToolResult.js';

describe('ToolResult', () => {
  describe('success', () => {
    it('should create a success result', () => {
      const result = ToolResult.success({ temperature: 20, condition: 'sunny' });

      expect(result.isSuccess()).toBe(true);
      expect(result.isError()).toBe(false);
      expect(result.getData()).toEqual({ temperature: 20, condition: 'sunny' });
    });

    it('should create success result with primitive data', () => {
      const result = ToolResult.success(42);

      expect(result.isSuccess()).toBe(true);
      expect(result.getData()).toBe(42);
    });

    it('should create success result with string data', () => {
      const result = ToolResult.success('Success message');

      expect(result.isSuccess()).toBe(true);
      expect(result.getData()).toBe('Success message');
    });

    it('should create success result with null data', () => {
      const result = ToolResult.success(null);

      expect(result.isSuccess()).toBe(true);
      expect(result.getData()).toBeNull();
    });

    it('should create success result with undefined data', () => {
      const result = ToolResult.success(undefined);

      expect(result.isSuccess()).toBe(true);
      expect(result.getData()).toBeUndefined();
    });

    it('should create success result with array data', () => {
      const result = ToolResult.success([1, 2, 3]);

      expect(result.isSuccess()).toBe(true);
      expect(result.getData()).toEqual([1, 2, 3]);
    });
  });

  describe('error', () => {
    it('should create an error result', () => {
      const error = new Error('API rate limit exceeded');
      const result = ToolResult.error(error);

      expect(result.isSuccess()).toBe(false);
      expect(result.isError()).toBe(true);
      expect(result.getError()).toBe(error);
      expect(result.getError().message).toBe('API rate limit exceeded');
    });

    it('should create error result with custom error', () => {
      class CustomError extends Error {
        constructor(message: string, public readonly code: string) {
          super(message);
          this.name = 'CustomError';
        }
      }

      const error = new CustomError('Something went wrong', 'ERR_CUSTOM');
      const result = ToolResult.error(error);

      expect(result.isError()).toBe(true);
      const retrievedError = result.getError() as CustomError;
      expect(retrievedError.code).toBe('ERR_CUSTOM');
    });
  });

  describe('getData', () => {
    it('should return data from success result', () => {
      const result = ToolResult.success({ value: 123 });

      expect(result.getData()).toEqual({ value: 123 });
    });

    it('should throw error when getting data from error result', () => {
      const result = ToolResult.error(new Error('Failed'));

      expect(() => result.getData()).toThrow('Cannot get data from error result');
    });
  });

  describe('getError', () => {
    it('should return error from error result', () => {
      const error = new Error('Something failed');
      const result = ToolResult.error(error);

      expect(result.getError()).toBe(error);
    });

    it('should throw error when getting error from success result', () => {
      const result = ToolResult.success({ value: 123 });

      expect(() => result.getError()).toThrow(
        'Cannot get error from success result'
      );
    });
  });

  describe('toObject', () => {
    it('should convert success result to plain object', () => {
      const result = ToolResult.success({ temperature: 20 });
      const obj = result.toObject();

      expect(obj).toEqual({
        success: true,
        data: { temperature: 20 },
      });
    });

    it('should convert error result to plain object', () => {
      const error = new Error('API error');
      error.name = 'APIError';
      const result = ToolResult.error(error);
      const obj = result.toObject();

      expect(obj).toEqual({
        success: false,
        error: {
          name: 'APIError',
          message: 'API error',
        },
      });
    });
  });

  describe('toString', () => {
    it('should create string representation for success', () => {
      const result = ToolResult.success({ value: 42 });

      expect(result.toString()).toBe('ToolResult.success({"value":42})');
    });

    it('should create string representation for error', () => {
      const result = ToolResult.error(new Error('Something failed'));

      expect(result.toString()).toBe('ToolResult.error(Something failed)');
    });

    it('should handle complex data in string representation', () => {
      const result = ToolResult.success({
        nested: { data: 'test', count: 5 },
        tags: ['a', 'b'],
      });

      expect(result.toString()).toContain('ToolResult.success');
      expect(result.toString()).toContain('nested');
    });
  });

  describe('state invariants', () => {
    it('should maintain success state consistency', () => {
      const result = ToolResult.success('data');

      expect(result.isSuccess()).toBe(true);
      expect(result.isError()).toBe(false);

      // Should not throw
      expect(() => result.getData()).not.toThrow();

      // Should throw
      expect(() => result.getError()).toThrow();
    });

    it('should maintain error state consistency', () => {
      const result = ToolResult.error(new Error('Failed'));

      expect(result.isSuccess()).toBe(false);
      expect(result.isError()).toBe(true);

      // Should throw
      expect(() => result.getData()).toThrow();

      // Should not throw
      expect(() => result.getError()).not.toThrow();
    });
  });
});
