import { Option } from '../../../src/core/types/Option.js';

describe('Option<T>', () => {
  describe('creation and state inspection', () => {
    it('should create some with value', () => {
      const option = Option.some(42);

      expect(option.isSome()).toBe(true);
      expect(option.unwrap()).toBe(42);
      expect(option.isNone()).toBe(false);
    });

    it('should create none', () => {
      const option = Option.none<number>();

      expect(option.isNone()).toBe(true);
      expect(option.isSome()).toBe(false);
    });
  });

  describe('unwrap', () => {
    it('should return value for some', () => {
      const option = Option.some(42);
      const value = option.unwrap();

      expect(value).toBe(42);
    });

    it('should throw for none', () => {
      const option = Option.none<number>();

      expect(() => option.unwrap()).toThrow('Cannot unwrap None');
    });
  });

  describe('unwrapOr', () => {
    it('should return value for some', () => {
      const option = Option.some(42);
      const value = option.unwrapOr(0);

      expect(value).toBe(42);
    });

    it('should return default for none', () => {
      const option = Option.none<number>();
      const value = option.unwrapOr(99);

      expect(value).toBe(99);
    });
  });

  describe('map', () => {
    it('should transform some value', () => {
      const option = Option.some(5);
      const mapped = option.map(x => x * 2);

      expect(mapped.isSome()).toBe(true);
      expect(mapped.unwrap()).toBe(10);
    });

    it('should preserve none', () => {
      const option = Option.none<number>();
      const mapped = option.map(x => x * 2);

      expect(mapped.isNone()).toBe(true);
    });

    it('should chain multiple maps', () => {
      const option = Option.some(5)
        .map(x => x * 2)
        .map(x => x + 1);

      expect(option.isSome()).toBe(true);
      expect(option.unwrap()).toBe(11);
    });
  });

  describe('edge cases', () => {
    it('should handle zero value', () => {
      const option = Option.some(0);

      expect(option.isSome()).toBe(true);
      expect(option.unwrap()).toBe(0);
    });

    it('should handle empty string', () => {
      const option = Option.some('');

      expect(option.isSome()).toBe(true);
      expect(option.unwrap()).toBe('');
    });
  });
});
