/**
 * Tests for validateParameters pure function
 */

import { validateParameters } from '../../../src/tools/application/ToolExecutor.js';
import { JSONSchema } from '../../../src/tools/domain/types/JSONSchema.js';

describe('validateParameters', () => {
  describe('valid parameters', () => {
    it('should validate parameters matching schema', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          name: { type: 'string' },
          age: { type: 'number' },
        },
        required: ['name'],
      };

      const result = validateParameters({ name: 'Alice', age: 30 }, schema);

      expect(result.valid).toBe(true);
      expect(result.errors).toBeUndefined();
    });

    it('should allow missing optional parameters', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          name: { type: 'string' },
          age: { type: 'number' },
        },
        required: ['name'],
      };

      const result = validateParameters({ name: 'Alice' }, schema);

      expect(result.valid).toBe(true);
    });

    it('should validate nested objects', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          address: {
            type: 'object',
            properties: {
              city: { type: 'string' },
              zip: { type: 'string' },
            },
            required: ['city'],
          },
        },
        required: ['address'],
      };

      const result = validateParameters(
        {
          address: { city: 'London', zip: 'SW1A 1AA' },
        },
        schema
      );

      expect(result.valid).toBe(true);
    });

    it('should validate arrays', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          tags: {
            type: 'array',
            items: { type: 'string' },
          },
        },
      };

      const result = validateParameters(
        {
          tags: ['urgent', 'important'],
        },
        schema
      );

      expect(result.valid).toBe(true);
    });

    it('should allow additional properties by default', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      };

      const result = validateParameters(
        {
          name: 'Alice',
          extra: 'data',
        },
        schema
      );

      expect(result.valid).toBe(true);
    });

    it('should validate empty object when no properties required', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {},
      };

      const result = validateParameters({}, schema);

      expect(result.valid).toBe(true);
    });
  });

  describe('invalid parameters', () => {
    it('should reject missing required parameter', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      };

      const result = validateParameters({}, schema);

      expect(result.valid).toBe(false);
      expect(result.errors).toBeDefined();
      expect(result.errors).toHaveLength(1);
      expect(result.errors?.[0]).toContain("must have required property 'name'");
    });

    it('should reject wrong type', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          age: { type: 'number' },
        },
      };

      const result = validateParameters({ age: '30' }, schema);

      expect(result.valid).toBe(false);
      expect(result.errors).toBeDefined();
      expect(result.errors?.[0]).toContain('must be number');
    });

    it('should reject invalid nested object', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          address: {
            type: 'object',
            properties: {
              city: { type: 'string' },
            },
            required: ['city'],
          },
        },
        required: ['address'],
      };

      const result = validateParameters(
        {
          address: {},
        },
        schema
      );

      expect(result.valid).toBe(false);
      expect(result.errors?.[0]).toContain("must have required property 'city'");
    });

    it('should reject invalid array items', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          tags: {
            type: 'array',
            items: { type: 'string' },
          },
        },
      };

      const result = validateParameters(
        {
          tags: ['valid', 123, 'another'],
        },
        schema
      );

      expect(result.valid).toBe(false);
      expect(result.errors?.[0]).toContain('must be string');
    });

    it('should collect multiple errors', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          name: { type: 'string' },
          age: { type: 'number' },
          email: { type: 'string' },
        },
        required: ['name', 'age'],
      };

      const result = validateParameters({ email: 123 }, schema);

      expect(result.valid).toBe(false);
      expect(result.errors).toBeDefined();
      expect(result.errors!.length).toBeGreaterThan(1);
    });

    it('should validate enum values', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['active', 'inactive', 'pending'],
          },
        },
      };

      const result = validateParameters({ status: 'invalid' }, schema);

      expect(result.valid).toBe(false);
      expect(result.errors?.[0]).toContain('must be equal to one of the allowed values');
    });

    it('should validate minimum/maximum for numbers', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          age: {
            type: 'number',
            minimum: 0,
            maximum: 150,
          },
        },
      };

      const result = validateParameters({ age: 200 }, schema);

      expect(result.valid).toBe(false);
      expect(result.errors?.[0]).toContain('must be');
    });

    it('should validate minLength/maxLength for strings', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            minLength: 3,
            maxLength: 20,
          },
        },
      };

      const result = validateParameters({ name: 'ab' }, schema);

      expect(result.valid).toBe(false);
      expect(result.errors?.[0]).toContain('must NOT have fewer than 3 characters');
    });

    it('should validate minItems/maxItems for arrays', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          tags: {
            type: 'array',
            minItems: 1,
            maxItems: 5,
            items: { type: 'string' },
          },
        },
      };

      const result = validateParameters({ tags: [] }, schema);

      expect(result.valid).toBe(false);
      expect(result.errors?.[0]).toContain('must NOT have fewer than 1 items');
    });

    it('should reject non-object parameters', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {},
      };

      const result = validateParameters('not an object', schema);

      expect(result.valid).toBe(false);
      expect(result.errors?.[0]).toContain('must be object');
    });

    it('should reject null parameters', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {},
      };

      const result = validateParameters(null, schema);

      expect(result.valid).toBe(false);
      expect(result.errors?.[0]).toContain('must be object');
    });
  });

  describe('schema edge cases', () => {
    it('should handle pattern validation', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          email: {
            type: 'string',
            pattern: '^[a-z]+@[a-z]+\\.[a-z]+$',
          },
        },
      };

      const validResult = validateParameters(
        { email: 'user@example.com' },
        schema
      );
      expect(validResult.valid).toBe(true);

      const invalidResult = validateParameters(
        { email: 'invalid-email' },
        schema
      );
      expect(invalidResult.valid).toBe(false);
    });

    it('should handle multiple types', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          value: {
            type: ['string', 'number'],
          },
        },
      };

      const stringResult = validateParameters({ value: 'text' }, schema);
      expect(stringResult.valid).toBe(true);

      const numberResult = validateParameters({ value: 42 }, schema);
      expect(numberResult.valid).toBe(true);

      const invalidResult = validateParameters({ value: true }, schema);
      expect(invalidResult.valid).toBe(false);
    });

    it('should reject additional properties when explicitly disabled', () => {
      const schema: JSONSchema = {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        additionalProperties: false,
      };

      const result = validateParameters(
        {
          name: 'Alice',
          extra: 'not allowed',
        },
        schema
      );

      expect(result.valid).toBe(false);
      expect(result.errors?.[0]).toContain('must NOT have additional properties');
    });
  });
});
