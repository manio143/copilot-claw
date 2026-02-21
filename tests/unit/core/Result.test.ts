import { Result } from '../../../src/core/types/Result.js';

describe('Result<T,E>', () => {
  describe('creation and state inspection', () => {
    it('should create successful result', () => {
      const result = Result.ok(42);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toBe(42);
      expect(result.isFailure()).toBe(false);
    });

    it('should create failed result', () => {
      const error = new Error('test error');
      const result = Result.fail<number>(error);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toBe('test error');
      expect(result.isSuccess()).toBe(false);
    });
  });

  describe('getValue and getError type safety', () => {
    it('should throw when getting value from failure', () => {
      const result = Result.fail<number>(new Error('test'));

      expect(() => result.getValue()).toThrow('Cannot get value from failed result');
    });

    it('should throw when getting error from success', () => {
      const result = Result.ok(42);

      expect(() => result.getError()).toThrow('Cannot get error from successful result');
    });
  });

  describe('map', () => {
    it('should transform successful value', () => {
      const result = Result.ok(5);
      const mapped = result.map(x => x * 2);

      expect(mapped.isSuccess()).toBe(true);
      expect(mapped.getValue()).toBe(10);
    });

    it('should preserve failure', () => {
      const error = new Error('original error');
      const result = Result.fail<number>(error);
      const mapped = result.map(x => x * 2);

      expect(mapped.isFailure()).toBe(true);
      expect(mapped.getError()).toBe(error);
    });

    it('should chain multiple maps', () => {
      const result = Result.ok(5)
        .map(x => x * 2)
        .map(x => x + 1);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toBe(11);
    });
  });

  describe('flatMap', () => {
    it('should chain successful results', () => {
      const result = Result.ok(5);
      const chained = result.flatMap(x => Result.ok(x * 2));

      expect(chained.isSuccess()).toBe(true);
      expect(chained.getValue()).toBe(10);
    });

    it('should propagate failure from flatMap function', () => {
      const error = new Error('flatMap error');
      const result = Result.ok(5);
      const chained = result.flatMap(() => Result.fail<number>(error));

      expect(chained.isFailure()).toBe(true);
      expect(chained.getError()).toBe(error);
    });

    it('should short-circuit on initial failure', () => {
      const error1 = new Error('initial error');
      const result = Result.fail<number>(error1);
      const chained = result.flatMap(x => Result.ok(x * 2));

      expect(chained.isFailure()).toBe(true);
      expect(chained.getError()).toBe(error1);
    });
  });

  describe('match', () => {
    it('should call onSuccess for successful result', () => {
      const result = Result.ok(5);
      const value = result.match(
        val => val * 2,
        () => 0
      );

      expect(value).toBe(10);
    });

    it('should call onFailure for failed result', () => {
      const error = new Error('test error');
      const result = Result.fail<number>(error);
      const value = result.match<string | number>(
        () => 0,
        err => err.message
      );

      expect(value).toBe('test error');
    });
  });
});
