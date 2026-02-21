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

    it('should handle Option.some(undefined) as Some', () => {
      const option = Option.some<undefined>(undefined);

      expect(option.isSome()).toBe(true);
      expect(option.isNone()).toBe(false);
      expect(option.unwrap()).toBe(undefined);
    });

    it('should handle Option.some(null) as Some', () => {
      const option = Option.some<null>(null);

      expect(option.isSome()).toBe(true);
      expect(option.isNone()).toBe(false);
      expect(option.unwrap()).toBe(null);
    });

    it('should distinguish Option.some(undefined) from Option.none()', () => {
      const some = Option.some<undefined>(undefined);
      const none = Option.none<undefined>();

      expect(some.isSome()).toBe(true);
      expect(none.isSome()).toBe(false);
      expect(some.isNone()).toBe(false);
      expect(none.isNone()).toBe(true);
    });

    it('should map over Option.some(undefined)', () => {
      const option = Option.some<undefined>(undefined);
      const mapped = option.map(() => 42);

      expect(mapped.isSome()).toBe(true);
      expect(mapped.unwrap()).toBe(42);
    });

    it('should handle unwrapOr with Option.some(undefined)', () => {
      const option = Option.some<string | undefined>(undefined);
      const value = option.unwrapOr('default');

      // Should return undefined (the Some value), not 'default'
      expect(value).toBe(undefined);
    });

    it('should handle false as a valid Some value', () => {
      const option = Option.some(false);

      expect(option.isSome()).toBe(true);
      expect(option.unwrap()).toBe(false);
    });
  });
});
