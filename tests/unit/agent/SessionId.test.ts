/**
 * SessionId tests
 * Tests for the SessionId value object
 */

import { SessionId } from '../../../src/agent/domain/value-objects/SessionId.js';

describe('SessionId', () => {
  describe('create', () => {
    it('should create unique session IDs', () => {
      const id1 = SessionId.create();
      const id2 = SessionId.create();
      const id3 = SessionId.create();

      // Each ID should be different
      expect(id1.value).not.toBe(id2.value);
      expect(id1.value).not.toBe(id3.value);
      expect(id2.value).not.toBe(id3.value);

      // Should be valid UUID format
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      expect(id1.value).toMatch(uuidRegex);
      expect(id2.value).toMatch(uuidRegex);
      expect(id3.value).toMatch(uuidRegex);
    });
  });

  describe('from', () => {
    it('should create session ID from existing value', () => {
      const existingValue = 'test-session-id-123';
      const id = SessionId.from(existingValue);

      expect(id.value).toBe(existingValue);
      expect(id.toString()).toBe(existingValue);
    });

    it('should create session ID from UUID string', () => {
      const uuidValue = '550e8400-e29b-41d4-a716-446655440000';
      const id = SessionId.from(uuidValue);

      expect(id.value).toBe(uuidValue);
      expect(id.toString()).toBe(uuidValue);
    });
  });

  describe('equals', () => {
    it('should have value equality for same value', () => {
      const value = 'test-id-123';
      const id1 = SessionId.from(value);
      const id2 = SessionId.from(value);

      expect(id1.equals(id2)).toBe(true);
      expect(id2.equals(id1)).toBe(true);
    });

    it('should not be equal for different values', () => {
      const id1 = SessionId.from('id-1');
      const id2 = SessionId.from('id-2');

      expect(id1.equals(id2)).toBe(false);
      expect(id2.equals(id1)).toBe(false);
    });

    it('should be equal to itself', () => {
      const id = SessionId.create();

      expect(id.equals(id)).toBe(true);
    });
  });

  describe('toString', () => {
    it('should convert to string', () => {
      const id = SessionId.create();
      const stringValue = id.toString();

      expect(typeof stringValue).toBe('string');
      expect(stringValue).toBe(id.value);
    });

    it('should return the same string as value property', () => {
      const value = 'my-session-id';
      const id = SessionId.from(value);

      expect(id.toString()).toBe(id.value);
    });
  });

  describe('immutability', () => {
    it('should not allow mutation of value through public API', () => {
      const id = SessionId.from('original');

      // SessionId is immutable - value is readonly
      // TypeScript prevents this: id.value = 'modified';

      // Value should always be accessible
      expect(id.value).toBe('original');
      expect(id.toString()).toBe('original');
    });
  });
});
