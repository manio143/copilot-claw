/**
 * Unit tests for registerTracing
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { registerCore } from '../../../src/composition/registerCore.js';
import { registerTracing } from '../../../src/composition/registerTracing.js';
import { ITracer } from '../../../src/core/interfaces/ITracer.js';
import { IPlatformPaths } from '../../../src/core/interfaces/IPlatformPaths.js';

describe('registerTracing', () => {
  beforeEach(() => {
    Container.reset();
    // registerTracing depends on platform paths, so register core first
    registerCore();
  });

  afterEach(() => {
    Container.reset();
  });

  it('should register ITracer in container', () => {
    // Act
    registerTracing();

    // Assert
    const tracer = Container.resolve<ITracer>(Tokens.ITracer);
    expect(tracer).toBeDefined();
    expect(typeof tracer.span).toBe('function');
  });

  it('should register tracer as singleton', () => {
    // Act
    registerTracing();

    // Assert
    const tracer1 = Container.resolve<ITracer>(Tokens.ITracer);
    const tracer2 = Container.resolve<ITracer>(Tokens.ITracer);
    expect(tracer1).toBe(tracer2);
  });

  it('should use platform paths to determine trace file location', () => {
    // Arrange
    const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
    const tracesDir = platformPaths.getTracesDir();

    // Act
    registerTracing();

    // Assert - tracer should be created successfully
    const tracer = Container.resolve<ITracer>(Tokens.ITracer);
    expect(tracer).toBeDefined();
    // On Linux: ~/.local/share/openclaw-lite/traces
    // On Windows: %LOCALAPPDATA%/openclaw-lite/traces
    // On macOS: ~/Library/Application Support/openclaw-lite/traces
    expect(tracesDir).toContain('openclaw-lite');
    expect(tracesDir).toContain('traces');
  });

  it('should create tracer that can execute spans', async () => {
    // Act
    registerTracing();
    const tracer = Container.resolve<ITracer>(Tokens.ITracer);

    // Assert - tracer should execute span without errors
    const result = await tracer.span('test.span', async (span) => {
      span.setAttribute('test.key', 'test.value');
      return 'success';
    });

    expect(result).toBe('success');
  });

  it('should throw if registerTracing called before registerCore', () => {
    // Arrange - reset to clear core registration
    Container.reset();

    // Act & Assert
    expect(() => registerTracing()).toThrow();
  });
});
