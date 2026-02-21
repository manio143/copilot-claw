/**
 * Unit tests for registerCore
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { registerCore } from '../../../src/composition/registerCore.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { IEventBus } from '../../../src/core/interfaces/IEventBus.js';
import { IPlatformPaths } from '../../../src/core/interfaces/IPlatformPaths.js';
import { LogLevel } from '../../../src/core/infrastructure/ConsoleLogger.js';

describe('registerCore', () => {
  beforeEach(() => {
    Container.reset();
  });

  afterEach(() => {
    Container.reset();
  });

  it('should register ILogger in container', () => {
    // Act
    registerCore();

    // Assert
    const logger = Container.resolve<ILogger>(Tokens.ILogger);
    expect(logger).toBeDefined();
    expect(typeof logger.info).toBe('function');
    expect(typeof logger.error).toBe('function');
  });

  it('should register IEventBus in container', () => {
    // Act
    registerCore();

    // Assert
    const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);
    expect(eventBus).toBeDefined();
    expect(typeof eventBus.publish).toBe('function');
    expect(typeof eventBus.subscribe).toBe('function');
  });

  it('should register IPlatformPaths in container', () => {
    // Act
    registerCore();

    // Assert
    const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
    expect(platformPaths).toBeDefined();
    expect(typeof platformPaths.getConfigDir).toBe('function');
    expect(typeof platformPaths.getDataDir).toBe('function');
  });

  it('should register services as singletons', () => {
    // Act
    registerCore();

    // Assert - resolve twice, should get same instance
    const logger1 = Container.resolve<ILogger>(Tokens.ILogger);
    const logger2 = Container.resolve<ILogger>(Tokens.ILogger);
    expect(logger1).toBe(logger2);

    const eventBus1 = Container.resolve<IEventBus>(Tokens.IEventBus);
    const eventBus2 = Container.resolve<IEventBus>(Tokens.IEventBus);
    expect(eventBus1).toBe(eventBus2);
  });

  it('should configure logger with provided log level', () => {
    // Act
    registerCore(LogLevel.DEBUG);

    // Assert
    const logger = Container.resolve<ILogger>(Tokens.ILogger);
    
    // Spy on console methods to verify debug level works
    const consoleSpy = jest.spyOn(console, 'debug').mockImplementation();
    logger.debug('test message');
    
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('should use INFO level by default', () => {
    // Act
    registerCore();

    // Assert
    const logger = Container.resolve<ILogger>(Tokens.ILogger);
    
    // Debug should not log at INFO level
    const consoleSpy = jest.spyOn(console, 'debug').mockImplementation();
    logger.debug('test message');
    
    expect(consoleSpy).not.toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('should create event bus with logger dependency', async () => {
    // Act
    registerCore();

    // Assert
    const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);

    // Event bus should be able to use logger (test by publishing event)
    await expect(
      eventBus.publish({
        eventName: 'test.event',
        occurredAt: new Date(),
        payload: {}
      })
    ).resolves.toBeUndefined();
  });
});
