/**
 * Unit tests for TestContainer and mock implementations
 */

import {
  TestContainer,
  MockLogger,
  MockTracer,
  MockEventBus,
  createMockLogger,
  createMockTracer,
  createMockEventBus,
  createTestEvent,
} from '../../helpers/index.js';
import { Container, Tokens } from '../../../src/composition/Container.js';
import { ISpan } from '../../../src/core/interfaces/ITracer.js';

describe('TestContainer', () => {
  describe('setup and teardown', () => {
    beforeEach(() => {
      Container.reset();
    });

    afterEach(() => {
      TestContainer.teardown();
    });

    it('should register mock logger in container', () => {
      // Act
      TestContainer.setup();

      // Assert
      const logger = Container.resolve<MockLogger>(Tokens.ILogger);
      expect(logger).toBeDefined();
      expect(logger.info).toBeDefined();
    });

    it('should register mock tracer in container', () => {
      // Act
      TestContainer.setup();

      // Assert
      const tracer = Container.resolve<MockTracer>(Tokens.ITracer);
      expect(tracer).toBeDefined();
      expect(tracer.span).toBeDefined();
    });

    it('should register mock event bus in container', () => {
      // Act
      TestContainer.setup();

      // Assert
      const eventBus = Container.resolve<MockEventBus>(Tokens.IEventBus);
      expect(eventBus).toBeDefined();
      expect(eventBus.publish).toBeDefined();
    });

    it('should clear container on teardown', () => {
      // Arrange
      TestContainer.setup();
      const logger = Container.resolve(Tokens.ILogger);
      expect(logger).toBeDefined();

      // Act
      TestContainer.teardown();

      // Assert
      expect(() => Container.resolve(Tokens.ILogger)).toThrow();
    });

    it('should return same mock instances via getters', () => {
      // Arrange
      TestContainer.setup();

      // Act
      const mockLogger1 = TestContainer.getMockLogger();
      const mockLogger2 = TestContainer.getMockLogger();
      const resolvedLogger = Container.resolve(Tokens.ILogger);

      // Assert
      expect(mockLogger1).toBe(mockLogger2);
      expect(mockLogger1).toBe(resolvedLogger);
    });
  });

  describe('MockLogger', () => {
    let mockLogger: MockLogger;

    beforeEach(() => {
      mockLogger = new MockLogger();
    });

    it('should track debug calls', () => {
      // Act
      mockLogger.debug('test message', { key: 'value' });

      // Assert
      expect(mockLogger.debug).toHaveBeenCalledWith('test message', { key: 'value' });
      expect(mockLogger.debug).toHaveBeenCalledTimes(1);
    });

    it('should track info calls', () => {
      // Act
      mockLogger.info('test message');

      // Assert
      expect(mockLogger.info).toHaveBeenCalledWith('test message');
      expect(mockLogger.info).toHaveBeenCalledTimes(1);
    });

    it('should track warn calls', () => {
      // Act
      mockLogger.warn('warning message');

      // Assert
      expect(mockLogger.warn).toHaveBeenCalledWith('warning message');
    });

    it('should track error calls', () => {
      // Act
      const error = new Error('test error');
      mockLogger.error('error message', error, { context: 'test' });

      // Assert
      expect(mockLogger.error).toHaveBeenCalledWith('error message', error, {
        context: 'test',
      });
    });

    it('should reset call counts', () => {
      // Arrange
      mockLogger.info('message 1');
      mockLogger.info('message 2');
      expect(mockLogger.info).toHaveBeenCalledTimes(2);

      // Act
      mockLogger.reset();

      // Assert
      expect(mockLogger.info).toHaveBeenCalledTimes(0);
    });
  });

  describe('MockTracer', () => {
    let mockTracer: MockTracer;

    beforeEach(() => {
      mockTracer = new MockTracer();
    });

    it('should execute span function', async () => {
      // Arrange
      const spanFn = jest.fn(async (span) => {
        span.setAttribute('test', 'value');
        return 'result';
      });

      // Act
      const result = await mockTracer.span('test.span', spanFn);

      // Assert
      expect(result).toBe('result');
      expect(spanFn).toHaveBeenCalled();
      expect(mockTracer.span).toHaveBeenCalledWith('test.span', spanFn);
    });

    it('should provide span with mock methods', async () => {
      // Act
      await mockTracer.span('test.span', (span: ISpan) => {
        span.setAttribute('key', 'value');
        span.addEvent('test.event');
        span.setStatus('ok');
      });

      // Assert
      expect(mockTracer.span).toHaveBeenCalled();
      // Span methods are called inside the function
    });

    it('should execute childSpan function', async () => {
      // Arrange
      const spanFn = jest.fn(async () => 'child result');

      // Act
      const result = await mockTracer.childSpan('child.span', spanFn);

      // Assert
      expect(result).toBe('child result');
      expect(mockTracer.childSpan).toHaveBeenCalled();
    });

    it('should reset call counts', async () => {
      // Arrange
      await mockTracer.span('span1', async () => {});
      await mockTracer.span('span2', async () => {});
      expect(mockTracer.span).toHaveBeenCalledTimes(2);

      // Act
      mockTracer.reset();

      // Assert
      expect(mockTracer.span).toHaveBeenCalledTimes(0);
    });
  });

  describe('MockEventBus', () => {
    let mockEventBus: MockEventBus;

    beforeEach(() => {
      mockEventBus = new MockEventBus();
    });

    it('should track published events', async () => {
      // Arrange
      const event = createTestEvent('test.event', { data: 'value' });

      // Act
      await mockEventBus.publish(event);

      // Assert
      expect(mockEventBus.publish).toHaveBeenCalledWith(event);
      expect(mockEventBus.getPublishedEvents()).toHaveLength(1);
      expect(mockEventBus.getPublishedEvents()[0]).toBe(event);
    });

    it('should track subscribe calls', () => {
      // Arrange
      const handler = jest.fn();

      // Act
      mockEventBus.subscribe('test.event', handler);

      // Assert
      expect(mockEventBus.subscribe).toHaveBeenCalledWith('test.event', handler);
    });

    it('should track unsubscribe calls', () => {
      // Arrange
      const handler = jest.fn();

      // Act
      mockEventBus.unsubscribe('test.event', handler);

      // Assert
      expect(mockEventBus.unsubscribe).toHaveBeenCalledWith('test.event', handler);
    });

    it('should get events by name', async () => {
      // Arrange
      await mockEventBus.publish(createTestEvent('event.a', { data: 1 }));
      await mockEventBus.publish(createTestEvent('event.b', { data: 2 }));
      await mockEventBus.publish(createTestEvent('event.a', { data: 3 }));

      // Act
      const eventAList = mockEventBus.getEventsByName('event.a');

      // Assert
      expect(eventAList).toHaveLength(2);
      expect(eventAList[0].eventName).toBe('event.a');
      expect(eventAList[1].eventName).toBe('event.a');
    });

    it('should clear events', async () => {
      // Arrange
      await mockEventBus.publish(createTestEvent('test.event', {}));
      expect(mockEventBus.getPublishedEvents()).toHaveLength(1);

      // Act
      mockEventBus.clearEvents();

      // Assert
      expect(mockEventBus.getPublishedEvents()).toHaveLength(0);
    });

    it('should reset call counts and events', async () => {
      // Arrange
      await mockEventBus.publish(createTestEvent('test.event', {}));
      expect(mockEventBus.publish).toHaveBeenCalledTimes(1);
      expect(mockEventBus.getPublishedEvents()).toHaveLength(1);

      // Act
      mockEventBus.reset();

      // Assert
      expect(mockEventBus.publish).toHaveBeenCalledTimes(0);
      expect(mockEventBus.getPublishedEvents()).toHaveLength(0);
    });
  });

  describe('factory functions', () => {
    it('should create standalone mock logger', () => {
      // Act
      const logger = createMockLogger();

      // Assert
      expect(logger).toBeDefined();
      expect(logger.info).toBeDefined();
      expect(typeof logger.info).toBe('function');
    });

    it('should create standalone mock tracer', () => {
      // Act
      const tracer = createMockTracer();

      // Assert
      expect(tracer).toBeDefined();
      expect(tracer.span).toBeDefined();
      expect(typeof tracer.span).toBe('function');
    });

    it('should create standalone mock event bus', () => {
      // Act
      const eventBus = createMockEventBus();

      // Assert
      expect(eventBus).toBeDefined();
      expect(eventBus.publish).toBeDefined();
      expect(typeof eventBus.publish).toBe('function');
    });

    it('should create test event with correct structure', () => {
      // Act
      const event = createTestEvent('test.event', { key: 'value' });

      // Assert
      expect(event.eventName).toBe('test.event');
      expect(event.payload).toEqual({ key: 'value' });
      expect(event.occurredAt).toBeInstanceOf(Date);
    });
  });
});
