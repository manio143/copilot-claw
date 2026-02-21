/**
 * Test Container - Utilities for DI in tests
 * Provides mock implementations and setup/teardown helpers
 */

import { Container, Tokens } from '../../src/composition/Container.js';
import { ILogger } from '../../src/core/interfaces/ILogger.js';
import { ITracer, ISpan } from '../../src/core/interfaces/ITracer.js';
import { IEventBus, DomainEvent } from '../../src/core/interfaces/IEventBus.js';

/**
 * Mock Logger implementation for testing
 */
export class MockLogger implements ILogger {
  debug = jest.fn();
  info = jest.fn();
  warn = jest.fn();
  error = jest.fn();

  /**
   * Reset all call counts
   */
  reset(): void {
    this.debug.mockClear();
    this.info.mockClear();
    this.warn.mockClear();
    this.error.mockClear();
  }
}

/**
 * Mock Span implementation for testing
 */
class MockSpan implements ISpan {
  setAttribute = jest.fn();
  addEvent = jest.fn();
  setStatus = jest.fn();
  end = jest.fn();
}

/**
 * Mock Tracer implementation for testing
 */
export class MockTracer implements ITracer {
  span = jest.fn().mockImplementation(async <T>(
    _name: string,
    fn: (span: ISpan) => T | Promise<T>
  ): Promise<T> => {
    const mockSpan = new MockSpan();
    const result = await fn(mockSpan);
    mockSpan.end();
    return result;
  });

  childSpan = jest.fn().mockImplementation(async <T>(
    name: string,
    fn: (span: ISpan) => T | Promise<T>
  ): Promise<T> => {
    return this.span(name, fn);
  });

  /**
   * Reset all call counts
   */
  reset(): void {
    this.span.mockClear();
    this.childSpan.mockClear();
  }
}

/**
 * Mock Event Bus implementation for testing
 */
export class MockEventBus implements IEventBus {
  publish = jest.fn(async <T>(event: DomainEvent<T>): Promise<void> => {
    // Store published events
    this.publishedEvents.push(event);
  });

  subscribe = jest.fn();
  unsubscribe = jest.fn();

  /**
   * Track all published events
   */
  private publishedEvents: DomainEvent<unknown>[] = [];

  /**
   * Get all published events
   */
  getPublishedEvents(): DomainEvent<unknown>[] {
    return [...this.publishedEvents];
  }

  /**
   * Get published events by name
   */
  getEventsByName(eventName: string): DomainEvent<unknown>[] {
    return this.publishedEvents.filter(e => e.eventName === eventName);
  }

  /**
   * Clear all published events
   */
  clearEvents(): void {
    this.publishedEvents = [];
  }

  /**
   * Reset all call counts and events
   */
  reset(): void {
    this.publish.mockClear();
    this.subscribe.mockClear();
    this.unsubscribe.mockClear();
    this.clearEvents();
  }
}

/**
 * Test Container - Setup and teardown utilities for tests
 */
export class TestContainer {
  private static mockLogger: MockLogger;
  private static mockTracer: MockTracer;
  private static mockEventBus: MockEventBus;

  /**
   * Setup test container with mock implementations
   * Call in beforeEach() or at start of test
   */
  static setup(): void {
    // Clear any existing registrations
    Container.reset();

    // Create fresh mocks
    this.mockLogger = new MockLogger();
    this.mockTracer = new MockTracer();
    this.mockEventBus = new MockEventBus();

    // Register mocks in container
    Container.registerInstance<ILogger>(Tokens.ILogger, this.mockLogger);
    Container.registerInstance<ITracer>(Tokens.ITracer, this.mockTracer);
    Container.registerInstance<IEventBus>(Tokens.IEventBus, this.mockEventBus);
  }

  /**
   * Teardown test container
   * Call in afterEach() or at end of test
   */
  static teardown(): void {
    // Reset all mocks
    if (this.mockLogger) this.mockLogger.reset();
    if (this.mockTracer) this.mockTracer.reset();
    if (this.mockEventBus) this.mockEventBus.reset();

    // Clear container
    Container.reset();
  }

  /**
   * Get mock logger instance
   */
  static getMockLogger(): MockLogger {
    return this.mockLogger;
  }

  /**
   * Get mock tracer instance
   */
  static getMockTracer(): MockTracer {
    return this.mockTracer;
  }

  /**
   * Get mock event bus instance
   */
  static getMockEventBus(): MockEventBus {
    return this.mockEventBus;
  }

  /**
   * Create a standalone mock logger (not registered in container)
   */
  static createMockLogger(): MockLogger {
    return new MockLogger();
  }

  /**
   * Create a standalone mock tracer (not registered in container)
   */
  static createMockTracer(): MockTracer {
    return new MockTracer();
  }

  /**
   * Create a standalone mock event bus (not registered in container)
   */
  static createMockEventBus(): MockEventBus {
    return new MockEventBus();
  }
}
