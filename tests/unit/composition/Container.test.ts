/**
 * Unit tests for DI Container
 */

import { Container, Tokens } from '../../../src/composition/Container.js';

// Test service interfaces
interface ITestService {
  getName(): string;
}

class TestService implements ITestService {
  getName(): string {
    return 'TestService';
  }
}

describe('Container', () => {
  beforeEach(() => {
    // Reset container before each test
    Container.reset();
  });

  afterEach(() => {
    // Clean up after each test
    Container.reset();
  });

  describe('register', () => {
    it('should register and resolve a service', () => {
      // Arrange
      const token = Symbol.for('ITestService');
      Container.register(token, TestService);

      // Act
      const resolved = Container.resolve<ITestService>(token);

      // Assert
      expect(resolved).toBeInstanceOf(TestService);
      expect(resolved.getName()).toBe('TestService');
    });

    it('should create new instance on each resolution (transient)', () => {
      // Arrange
      const token = Symbol.for('ITestService');
      Container.register(token, TestService);

      // Act
      const instance1 = Container.resolve<ITestService>(token);
      const instance2 = Container.resolve<ITestService>(token);

      // Assert
      expect(instance1).not.toBe(instance2); // Different instances
      expect(instance1).toBeInstanceOf(TestService);
      expect(instance2).toBeInstanceOf(TestService);
    });
  });

  describe('registerSingleton', () => {
    it('should register and resolve a singleton service', () => {
      // Arrange
      const token = Symbol.for('ITestService');
      Container.registerSingleton(token, TestService);

      // Act
      const resolved = Container.resolve<ITestService>(token);

      // Assert
      expect(resolved).toBeInstanceOf(TestService);
      expect(resolved.getName()).toBe('TestService');
    });

    it('should return same instance on multiple resolutions', () => {
      // Arrange
      const token = Symbol.for('ITestService');
      Container.registerSingleton(token, TestService);

      // Act
      const instance1 = Container.resolve<ITestService>(token);
      const instance2 = Container.resolve<ITestService>(token);

      // Assert
      expect(instance1).toBe(instance2); // Same instance
    });
  });

  describe('registerInstance', () => {
    it('should register and resolve a pre-created instance', () => {
      // Arrange
      const token = Symbol.for('ITestService');
      const instance = new TestService();
      Container.registerInstance(token, instance);

      // Act
      const resolved = Container.resolve<ITestService>(token);

      // Assert
      expect(resolved).toBe(instance); // Exact same instance
      expect(resolved.getName()).toBe('TestService');
    });

    it('should always return the same registered instance', () => {
      // Arrange
      const token = Symbol.for('ITestService');
      const instance = new TestService();
      Container.registerInstance(token, instance);

      // Act
      const resolved1 = Container.resolve<ITestService>(token);
      const resolved2 = Container.resolve<ITestService>(token);

      // Assert
      expect(resolved1).toBe(instance);
      expect(resolved2).toBe(instance);
      expect(resolved1).toBe(resolved2);
    });
  });

  describe('Tokens', () => {
    it('should have unique symbol tokens for all services', () => {
      // Assert - check all tokens exist and are symbols
      expect(typeof Tokens.ILogger).toBe('symbol');
      expect(typeof Tokens.ITracer).toBe('symbol');
      expect(typeof Tokens.IEventBus).toBe('symbol');
      expect(typeof Tokens.IPlatformPaths).toBe('symbol');
      expect(typeof Tokens.AppConfig).toBe('symbol');
    });

    it('should use Symbol.for() for consistency across modules', () => {
      // The tokens should be retrievable via Symbol.for()
      expect(Tokens.ILogger).toBe(Symbol.for('ILogger'));
      expect(Tokens.ITracer).toBe(Symbol.for('ITracer'));
      expect(Tokens.IEventBus).toBe(Symbol.for('IEventBus'));
    });

    it('should be usable as injection tokens', () => {
      // Arrange
      Container.registerInstance(Tokens.ILogger, { test: 'logger' } as any);

      // Act
      const resolved = Container.resolve(Tokens.ILogger);

      // Assert
      expect(resolved).toEqual({ test: 'logger' });
    });
  });

  describe('reset', () => {
    it('should clear all registered services', () => {
      // Arrange
      const token = Symbol.for('ITestService');
      Container.registerInstance(token, new TestService());
      
      // Verify registration worked
      expect(Container.resolve<ITestService>(token)).toBeDefined();

      // Act
      Container.reset();

      // Assert - should throw when trying to resolve after reset
      expect(() => Container.resolve<ITestService>(token)).toThrow();
    });

    it('should allow re-registration after reset', () => {
      // Arrange
      const token = Symbol.for('ITestService');
      Container.registerInstance(token, new TestService());
      Container.reset();

      // Act - register again
      Container.registerInstance(token, new TestService());
      const resolved = Container.resolve<ITestService>(token);

      // Assert
      expect(resolved).toBeInstanceOf(TestService);
    });
  });

  describe('getInstance', () => {
    it('should return the underlying tsyringe container', () => {
      // Act
      const instance = Container.getInstance();

      // Assert
      expect(instance).toBeDefined();
      expect(typeof instance.resolve).toBe('function');
      expect(typeof instance.register).toBe('function');
    });
  });

  describe('error handling', () => {
    it('should throw error when resolving unregistered token', () => {
      // Arrange
      const unregisteredToken = Symbol.for('IUnregisteredService');

      // Act & Assert
      expect(() => Container.resolve(unregisteredToken)).toThrow();
    });

    it('should allow multiple registrations (last wins)', () => {
      // Arrange
      const token = Symbol.for('ITestService');
      Container.registerInstance(token, { getName: () => 'first' } as ITestService);
      Container.registerInstance(token, { getName: () => 'second' } as ITestService);

      // Act
      const resolved = Container.resolve<ITestService>(token);

      // Assert
      expect(resolved.getName()).toBe('second'); // Last registration wins
    });
  });
});
