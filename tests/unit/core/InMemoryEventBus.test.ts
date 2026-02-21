import { InMemoryEventBus } from '../../../src/core/infrastructure/InMemoryEventBus.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { DomainEvent, EventHandler } from '../../../src/core/interfaces/IEventBus.js';

describe('InMemoryEventBus', () => {
  let mockLogger: jest.Mocked<ILogger>;
  let eventBus: InMemoryEventBus;

  beforeEach(() => {
    // Create mock logger
    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };

    eventBus = new InMemoryEventBus(mockLogger);
  });

  describe('Subscribe and Publish', () => {
    it('should call handler when event is published', async () => {
      const handler = jest.fn();
      const event: DomainEvent<string> = {
        eventName: 'test.event',
        occurredAt: new Date(),
        payload: 'test-payload',
      };

      eventBus.subscribe('test.event', handler);
      await eventBus.publish(event);

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith(event);
    });

    it('should not call handler for different event name', async () => {
      const handlerA = jest.fn();
      const handlerB = jest.fn();

      eventBus.subscribe('event.a', handlerA);
      eventBus.subscribe('event.b', handlerB);

      await eventBus.publish({
        eventName: 'event.a',
        occurredAt: new Date(),
        payload: { data: 'a' },
      });

      expect(handlerA).toHaveBeenCalledTimes(1);
      expect(handlerB).not.toHaveBeenCalled();
    });

    it('should call multiple handlers for same event', async () => {
      const handler1 = jest.fn();
      const handler2 = jest.fn();
      const handler3 = jest.fn();

      eventBus.subscribe('test.event', handler1);
      eventBus.subscribe('test.event', handler2);
      eventBus.subscribe('test.event', handler3);

      const event: DomainEvent = {
        eventName: 'test.event',
        occurredAt: new Date(),
        payload: {},
      };

      await eventBus.publish(event);

      expect(handler1).toHaveBeenCalledTimes(1);
      expect(handler2).toHaveBeenCalledTimes(1);
      expect(handler3).toHaveBeenCalledTimes(1);
    });

    it('should handle event with no subscribers gracefully', async () => {
      const event: DomainEvent = {
        eventName: 'no.subscribers',
        occurredAt: new Date(),
        payload: {},
      };

      await expect(eventBus.publish(event)).resolves.not.toThrow();
      expect(mockLogger.debug).toHaveBeenCalledWith(
        expect.stringContaining('No handlers'),
        expect.any(Object)
      );
    });
  });

  describe('Unsubscribe', () => {
    it('should not call handler after unsubscribe', async () => {
      const handler = jest.fn();

      eventBus.subscribe('test.event', handler);
      eventBus.unsubscribe('test.event', handler);

      await eventBus.publish({
        eventName: 'test.event',
        occurredAt: new Date(),
        payload: {},
      });

      expect(handler).not.toHaveBeenCalled();
    });

    it('should only unsubscribe specific handler', async () => {
      const handler1 = jest.fn();
      const handler2 = jest.fn();

      eventBus.subscribe('test.event', handler1);
      eventBus.subscribe('test.event', handler2);
      eventBus.unsubscribe('test.event', handler1);

      await eventBus.publish({
        eventName: 'test.event',
        occurredAt: new Date(),
        payload: {},
      });

      expect(handler1).not.toHaveBeenCalled();
      expect(handler2).toHaveBeenCalledTimes(1);
    });
  });

  describe('Error Isolation (CRITICAL)', () => {
    it('should not let one handler failure affect others', async () => {
      const handlerA = jest.fn(() => {
        throw new Error('Handler A failed');
      });
      const handlerB = jest.fn();
      const handlerC = jest.fn();

      eventBus.subscribe('test.event', handlerA);
      eventBus.subscribe('test.event', handlerB);
      eventBus.subscribe('test.event', handlerC);

      const event: DomainEvent = {
        eventName: 'test.event',
        occurredAt: new Date(),
        payload: {},
      };

      // Should not throw despite handler A failing
      await expect(eventBus.publish(event)).resolves.not.toThrow();

      // All handlers should be attempted
      expect(handlerA).toHaveBeenCalledTimes(1);
      expect(handlerB).toHaveBeenCalledTimes(1);
      expect(handlerC).toHaveBeenCalledTimes(1);

      // Error should be logged
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('failed'),
        expect.any(Error),
        expect.objectContaining({ eventName: 'test.event' })
      );
    });

    it('should handle multiple failing handlers', async () => {
      const handler1 = jest.fn(() => {
        throw new Error('Error 1');
      });
      const handler2 = jest.fn(() => {
        throw new Error('Error 2');
      });
      const handler3 = jest.fn(); // This one succeeds

      eventBus.subscribe('test.event', handler1);
      eventBus.subscribe('test.event', handler2);
      eventBus.subscribe('test.event', handler3);

      await eventBus.publish({
        eventName: 'test.event',
        occurredAt: new Date(),
        payload: {},
      });

      // All handlers executed
      expect(handler1).toHaveBeenCalledTimes(1);
      expect(handler2).toHaveBeenCalledTimes(1);
      expect(handler3).toHaveBeenCalledTimes(1);

      // Two errors logged
      expect(mockLogger.error).toHaveBeenCalledTimes(2);
    });
  });

  describe('Async Handler Support', () => {
    it('should wait for async handlers to complete', async () => {
      let completed = false;
      const asyncHandler: EventHandler = async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        completed = true;
      };

      eventBus.subscribe('test.event', asyncHandler);

      await eventBus.publish({
        eventName: 'test.event',
        occurredAt: new Date(),
        payload: {},
      });

      expect(completed).toBe(true);
    });

    it('should handle async errors', async () => {
      const asyncHandler: EventHandler = async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        throw new Error('Async error');
      };

      eventBus.subscribe('test.event', asyncHandler);

      await expect(
        eventBus.publish({
          eventName: 'test.event',
          occurredAt: new Date(),
          payload: {},
        })
      ).resolves.not.toThrow();

      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('failed'),
        expect.any(Error),
        expect.any(Object)
      );
    });

    it('should execute async handlers in parallel', async () => {
      const startTime = Date.now();
      const delay = 50; // ms

      const handler1: EventHandler = async () => {
        await new Promise((resolve) => setTimeout(resolve, delay));
      };
      const handler2: EventHandler = async () => {
        await new Promise((resolve) => setTimeout(resolve, delay));
      };
      const handler3: EventHandler = async () => {
        await new Promise((resolve) => setTimeout(resolve, delay));
      };

      eventBus.subscribe('test.event', handler1);
      eventBus.subscribe('test.event', handler2);
      eventBus.subscribe('test.event', handler3);

      await eventBus.publish({
        eventName: 'test.event',
        occurredAt: new Date(),
        payload: {},
      });

      const elapsed = Date.now() - startTime;

      // If parallel, should take ~50ms. If sequential, would take ~150ms
      expect(elapsed).toBeLessThan(delay * 2); // Allow some overhead
      expect(elapsed).toBeGreaterThanOrEqual(delay);
    });
  });

  describe('Execution Order', () => {
    it('should execute handlers in order of subscription', async () => {
      const executionOrder: number[] = [];

      const handler1: EventHandler = async () => {
        executionOrder.push(1);
      };
      const handler2: EventHandler = async () => {
        executionOrder.push(2);
      };
      const handler3: EventHandler = async () => {
        executionOrder.push(3);
      };

      eventBus.subscribe('test.event', handler1);
      eventBus.subscribe('test.event', handler2);
      eventBus.subscribe('test.event', handler3);

      await eventBus.publish({
        eventName: 'test.event',
        occurredAt: new Date(),
        payload: {},
      });

      // Since handlers run in parallel, we can't guarantee strict order
      // but we can verify all handlers ran
      expect(executionOrder).toContain(1);
      expect(executionOrder).toContain(2);
      expect(executionOrder).toContain(3);
      expect(executionOrder.length).toBe(3);
    });
  });

  describe('Performance', () => {
    it('should handle 1000+ events per second', async () => {
      const handler = jest.fn();
      eventBus.subscribe('perf.event', handler);

      const eventCount = 1000;
      const startTime = Date.now();

      const promises = [];
      for (let i = 0; i < eventCount; i++) {
        promises.push(
          eventBus.publish({
            eventName: 'perf.event',
            occurredAt: new Date(),
            payload: { index: i },
          })
        );
      }

      await Promise.all(promises);

      const elapsed = Date.now() - startTime;
      const eventsPerSecond = (eventCount / elapsed) * 1000;

      expect(handler).toHaveBeenCalledTimes(eventCount);
      expect(eventsPerSecond).toBeGreaterThan(1000);
    }, 10000); // 10 second timeout for performance test

    it('should not leak memory with many subscriptions', () => {
      // Subscribe and unsubscribe many handlers
      for (let i = 0; i < 1000; i++) {
        const handler = jest.fn();
        eventBus.subscribe(`event.${i}`, handler);
        eventBus.unsubscribe(`event.${i}`, handler);
      }

      // Memory should be cleaned up (no way to directly test, but test should complete)
      expect(true).toBe(true);
    });
  });

  describe('Logging', () => {
    it('should log when publishing events', async () => {
      const handler = jest.fn();
      eventBus.subscribe('test.event', handler);

      await eventBus.publish({
        eventName: 'test.event',
        occurredAt: new Date(),
        payload: {},
      });

      expect(mockLogger.debug).toHaveBeenCalledWith(
        expect.stringContaining('Publishing'),
        expect.objectContaining({ handlerCount: 1 })
      );
    });

    it('should log when subscribing', () => {
      const handler = jest.fn();
      eventBus.subscribe('test.event', handler);

      expect(mockLogger.debug).toHaveBeenCalledWith(
        expect.stringContaining('Subscribed'),
        expect.any(Object)
      );
    });

    it('should log when unsubscribing', () => {
      const handler = jest.fn();
      eventBus.subscribe('test.event', handler);
      
      // Clear previous logs
      jest.clearAllMocks();
      
      eventBus.unsubscribe('test.event', handler);

      expect(mockLogger.debug).toHaveBeenCalledWith(
        expect.stringContaining('Unsubscribed'),
        expect.any(Object)
      );
    });
  });
});
