/**
 * Tests for ToolParameter value object
 */

import { ToolParameter } from '../../../src/tools/domain/value-objects/ToolParameter.js';

describe('ToolParameter', () => {
  describe('create', () => {
    it('should create a valid ToolParameter', () => {
      const param = ToolParameter.create('location', 'London');

      expect(param.name).toBe('location');
      expect(param.value).toBe('London');
      expect(param.type).toBeUndefined();
    });

    it('should create ToolParameter with type', () => {
      const param = ToolParameter.create('count', 42, 'number');

      expect(param.name).toBe('count');
      expect(param.value).toBe(42);
      expect(param.type).toBe('number');
    });

    it('should create ToolParameter with complex types', () => {
      const complexValue = { nested: true, count: 5, tags: ['a', 'b'] };
      const param = ToolParameter.create('options', complexValue, 'object');

      expect(param.name).toBe('options');
      expect(param.value).toEqual(complexValue);
      expect(param.type).toBe('object');
    });

    it('should reject empty parameter name', () => {
      expect(() => ToolParameter.create('', 'value')).toThrow(
        'Parameter name cannot be empty'
      );
    });

    it('should reject whitespace-only parameter name', () => {
      expect(() => ToolParameter.create('   ', 'value')).toThrow(
        'Parameter name cannot be empty'
      );
    });

    it('should accept null as value', () => {
      const param = ToolParameter.create('optional', null);

      expect(param.name).toBe('optional');
      expect(param.value).toBeNull();
    });

    it('should accept undefined as value', () => {
      const param = ToolParameter.create('optional', undefined);

      expect(param.name).toBe('optional');
      expect(param.value).toBeUndefined();
    });
  });

  describe('fromObject', () => {
    it('should create multiple ToolParameters from object', () => {
      const params = ToolParameter.fromObject({
        location: 'London',
        units: 'metric',
        count: 5,
      });

      expect(params).toHaveLength(3);
      expect(params[0].name).toBe('location');
      expect(params[0].value).toBe('London');
      expect(params[1].name).toBe('units');
      expect(params[1].value).toBe('metric');
      expect(params[2].name).toBe('count');
      expect(params[2].value).toBe(5);
    });

    it('should handle empty object', () => {
      const params = ToolParameter.fromObject({});

      expect(params).toHaveLength(0);
      expect(params).toEqual([]);
    });

    it('should handle nested objects', () => {
      const params = ToolParameter.fromObject({
        config: { enabled: true, timeout: 30 },
      });

      expect(params).toHaveLength(1);
      expect(params[0].name).toBe('config');
      expect(params[0].value).toEqual({ enabled: true, timeout: 30 });
    });
  });

  describe('toObject', () => {
    it('should convert to plain object', () => {
      const param = ToolParameter.create('location', 'London', 'string');
      const obj = param.toObject();

      expect(obj).toEqual({
        name: 'location',
        value: 'London',
        type: 'string',
      });
    });

    it('should convert without type', () => {
      const param = ToolParameter.create('location', 'London');
      const obj = param.toObject();

      expect(obj).toEqual({
        name: 'location',
        value: 'London',
        type: undefined,
      });
    });
  });

  describe('isType', () => {
    it('should return true for matching type', () => {
      const param = ToolParameter.create('count', 42, 'number');

      expect(param.isType('number')).toBe(true);
    });

    it('should return false for non-matching type', () => {
      const param = ToolParameter.create('count', 42, 'number');

      expect(param.isType('string')).toBe(false);
    });

    it('should return false when type is not set', () => {
      const param = ToolParameter.create('count', 42);

      expect(param.isType('number')).toBe(false);
    });
  });

  describe('toString', () => {
    it('should create string representation with type', () => {
      const param = ToolParameter.create('location', 'London', 'string');

      expect(param.toString()).toBe('location (string): "London"');
    });

    it('should create string representation without type', () => {
      const param = ToolParameter.create('location', 'London');

      expect(param.toString()).toBe('location: "London"');
    });

    it('should handle complex values in string representation', () => {
      const param = ToolParameter.create('config', { enabled: true });

      expect(param.toString()).toBe('config: {"enabled":true}');
    });
  });
});
