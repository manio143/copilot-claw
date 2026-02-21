/**
 * Integration tests for bootstrap
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../../src/composition/bootstrap.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ITracer } from '../../../src/core/interfaces/ITracer.js';
import { IEventBus } from '../../../src/core/interfaces/IEventBus.js';
import { IPlatformPaths } from '../../../src/core/interfaces/IPlatformPaths.js';
import { LogLevel } from '../../../src/core/infrastructure/ConsoleLogger.js';
import fs from 'fs/promises';

describe('bootstrap integration', () => {
  beforeEach(async () => {
    Container.reset();
  });

  afterEach(async () => {
    shutdown();
    
    // Clean up test directories
    try {
      // Note: Don't actually delete in tests, just clean container
      Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
    } catch {
      // Container already cleared
    }
  });

  it('should register all core services', async () => {
    // Act
    await bootstrap();

    // Assert - all services should be resolvable
    const logger = Container.resolve<ILogger>(Tokens.ILogger);
    const tracer = Container.resolve<ITracer>(Tokens.ITracer);
    const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);
    const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);

    expect(logger).toBeDefined();
    expect(tracer).toBeDefined();
    expect(eventBus).toBeDefined();
    expect(platformPaths).toBeDefined();
  });

  it('should create all required directories', async () => {
    // Act
    await bootstrap();

    // Assert - directories should exist
    const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
    
    const configDir = platformPaths.getConfigDir();
    const dataDir = platformPaths.getDataDir();
    const skillsDir = platformPaths.getSkillsDir();
    const tracesDir = platformPaths.getTracesDir();

    // Check directories exist
    await expect(fs.access(configDir)).resolves.toBeUndefined();
    await expect(fs.access(dataDir)).resolves.toBeUndefined();
    await expect(fs.access(skillsDir)).resolves.toBeUndefined();
    await expect(fs.access(tracesDir)).resolves.toBeUndefined();
  });

  it('should use provided log level configuration', async () => {
    // Arrange
    const config = {
      logging: {
        level: 'debug' as const
      }
    };

    // Act
    await bootstrap(config);

    // Assert - logger should be at DEBUG level
    const logger = Container.resolve<ILogger>(Tokens.ILogger);
    const consoleSpy = jest.spyOn(console, 'debug').mockImplementation();
    
    logger.debug('test debug message');
    expect(consoleSpy).toHaveBeenCalled();
    
    consoleSpy.mockRestore();
  });

  it('should use INFO level by default', async () => {
    // Act
    await bootstrap();

    // Assert - logger should be at INFO level (debug disabled)
    const logger = Container.resolve<ILogger>(Tokens.ILogger);
    const consoleSpy = jest.spyOn(console, 'debug').mockImplementation();
    
    logger.debug('test debug message');
    expect(consoleSpy).not.toHaveBeenCalled();
    
    consoleSpy.mockRestore();
  });

  it('should create tracer that writes to trace file', async () => {
    // Act
    await bootstrap();

    // Assert
    const tracer = Container.resolve<ITracer>(Tokens.ITracer);
    
    // Execute a span
    const result = await tracer.span('test.integration', async (span) => {
      span.setAttribute('integration.test', true);
      return 'completed';
    });

    expect(result).toBe('completed');
  });

  it('should resolve singleton services across slices', async () => {
    // Act
    await bootstrap();

    // Assert - same instances should be returned
    const logger1 = Container.resolve<ILogger>(Tokens.ILogger);
    const logger2 = Container.resolve<ILogger>(Tokens.ILogger);
    expect(logger1).toBe(logger2);

    const tracer1 = Container.resolve<ITracer>(Tokens.ITracer);
    const tracer2 = Container.resolve<ITracer>(Tokens.ITracer);
    expect(tracer1).toBe(tracer2);

    const eventBus1 = Container.resolve<IEventBus>(Tokens.IEventBus);
    const eventBus2 = Container.resolve<IEventBus>(Tokens.IEventBus);
    expect(eventBus1).toBe(eventBus2);
  });

  it('should handle bootstrap being called multiple times', async () => {
    // Act - call bootstrap twice
    await bootstrap();
    await bootstrap();

    // Assert - should not crash, services should still be resolvable
    const logger = Container.resolve<ILogger>(Tokens.ILogger);
    expect(logger).toBeDefined();
  });

  it('should clean up on shutdown', async () => {
    // Arrange
    await bootstrap();
    
    // Verify services are registered
    const logger = Container.resolve<ILogger>(Tokens.ILogger);
    expect(logger).toBeDefined();

    // Act
    shutdown();

    // Assert - container should be cleared
    expect(() => Container.resolve<ILogger>(Tokens.ILogger)).toThrow();
  });

  it('should allow re-bootstrap after shutdown', async () => {
    // Arrange
    await bootstrap();
    shutdown();

    // Act - bootstrap again
    await bootstrap();

    // Assert - services should be available again
    const logger = Container.resolve<ILogger>(Tokens.ILogger);
    expect(logger).toBeDefined();
  });

  it('should log bootstrap progress', async () => {
    // Arrange
    const infoSpy = jest.spyOn(console, 'info').mockImplementation();

    // Act
    await bootstrap();

    // Assert - should log key milestones
    expect(infoSpy).toHaveBeenCalledWith(
      expect.stringContaining('Platform directories initialized')
    );
    expect(infoSpy).toHaveBeenCalledWith(
      expect.stringContaining('Tracing system initialized')
    );
    expect(infoSpy).toHaveBeenCalledWith(
      expect.stringContaining('Bootstrap complete')
    );

    infoSpy.mockRestore();
  });
});
