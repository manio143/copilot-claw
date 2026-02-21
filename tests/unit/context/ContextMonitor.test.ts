/**
 * Tests for ContextMonitor
 */

import { ContextMonitor, ContextWarningEvent, ContextUrgentEvent } from '../../../src/agent/context/ContextMonitor';
import { IEventBus, DomainEvent } from '../../../src/core/interfaces/IEventBus';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer';

/**
 * Mock implementations
 */
class MockSpan implements ISpan {
  attributes: Map<string, string | number | boolean> = new Map();
  events: Array<{ name: string; attributes?: Record<string, unknown> }> = [];
  status?: { status: 'ok' | 'error'; message?: string };

  setAttribute(key: string, value: string | number | boolean): void {
    this.attributes.set(key, value);
  }

  addEvent(name: string, attributes?: Record<string, unknown>): void {
    this.events.push({ name, attributes });
  }

  setStatus(status: 'ok' | 'error', message?: string): void {
    this.status = { status, message };
  }

  end(): void {
    // no-op
  }
}

class MockTracer implements ITracer {
  spans: Map<string, MockSpan> = new Map();

  async span<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
    const span = new MockSpan();
    this.spans.set(name, span);
    const result = await fn(span);
    span.end();
    return result;
  }

  async childSpan<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
    const span = new MockSpan();
    this.spans.set(name, span);
    const result = await fn(span);
    span.end();
    return result;
  }
}

class MockEventBus implements IEventBus {
  publishedEvents: Array<DomainEvent<any>> = [];

  async publish<T>(event: DomainEvent<T>): Promise<void> {
    this.publishedEvents.push(event);
  }

  subscribe<T>(eventName: string, handler: (event: DomainEvent<T>) => void | Promise<void>): void {
    // no-op for tests
  }

  unsubscribe<T>(eventName: string, handler: (event: DomainEvent<T>) => void | Promise<void>): void {
    // no-op for tests
  }
}

describe('ContextMonitor', () => {
  let monitor: ContextMonitor;
  let mockEventBus: MockEventBus;
  let mockTracer: MockTracer;

  beforeEach(() => {
    mockEventBus = new MockEventBus();
    mockTracer = new MockTracer();
    monitor = new ContextMonitor(mockEventBus, mockTracer);
  });

  describe('monitorSession', () => {
    it('should start monitoring a new session', () => {
      monitor.monitorSession('session-1');

      const stats = monitor.getStats('session-1');
      expect(stats.messageCount).toBe(0);
      expect(stats.compactionCount).toBe(0);
      expect(mockTracer.spans.has('context.monitor.start')).toBe(true);
    });

    it('should not duplicate monitoring for same session', () => {
      monitor.monitorSession('session-1');
      monitor.monitorSession('session-1');

      const stats = monitor.getStats('session-1');
      expect(stats.messageCount).toBe(0);
    });
  });

  describe('recordMessage', () => {
    it('should track message count', () => {
      monitor.monitorSession('session-1');
      monitor.recordMessage('session-1');
      monitor.recordMessage('session-1');
      monitor.recordMessage('session-1');

      const stats = monitor.getStats('session-1');
      expect(stats.messageCount).toBe(3);
    });

    it('should auto-start monitoring if not started', () => {
      monitor.recordMessage('session-1');

      const stats = monitor.getStats('session-1');
      expect(stats.messageCount).toBe(1);
    });

    it('should estimate token usage', () => {
      monitor.monitorSession('session-1');

      // Record 100 messages (100 tokens each = 10,000 tokens)
      for (let i = 0; i < 100; i++) {
        monitor.recordMessage('session-1');
      }

      const stats = monitor.getStats('session-1');
      expect(stats.estimatedTokens).toBe(10000);
    });

    it('should calculate usage percentage', () => {
      monitor.monitorSession('session-1');

      // Record 960 messages (96,000 tokens = 75% of 128,000)
      for (let i = 0; i < 960; i++) {
        monitor.recordMessage('session-1');
      }

      const stats = monitor.getStats('session-1');
      expect(stats.usagePercent).toBe(75);
    });

    it('should log stats every 10 messages', () => {
      monitor.monitorSession('session-1');

      // Clear initial span
      mockTracer.spans.clear();

      // Record 10 messages
      for (let i = 0; i < 10; i++) {
        monitor.recordMessage('session-1');
      }

      // Should log stats once
      expect(mockTracer.spans.has('context.monitor.stats')).toBe(true);
    });
  });

  describe('recordCompaction', () => {
    it('should track compaction count', () => {
      monitor.monitorSession('session-1');
      monitor.recordCompaction('session-1');
      monitor.recordCompaction('session-1');

      const stats = monitor.getStats('session-1');
      expect(stats.compactionCount).toBe(2);
    });

    it('should track last compaction timestamp', () => {
      monitor.monitorSession('session-1');

      const beforeCompaction = new Date();
      monitor.recordCompaction('session-1');

      const stats = monitor.getStats('session-1');
      expect(stats.lastCompactionAt).toBeInstanceOf(Date);
      expect(stats.lastCompactionAt!.getTime()).toBeGreaterThanOrEqual(
        beforeCompaction.getTime()
      );
    });

    it('should trace compaction events', () => {
      monitor.monitorSession('session-1');
      monitor.recordCompaction('session-1');

      expect(mockTracer.spans.has('context.monitor.compaction')).toBe(true);
    });
  });

  describe('threshold warnings', () => {
    it('should publish warning event at 75% threshold', () => {
      monitor.monitorSession('session-1');

      // Record messages to reach 75% (960 messages)
      for (let i = 0; i < 960; i++) {
        monitor.recordMessage('session-1');
      }

      // Should have published warning event
      const warningEvents = mockEventBus.publishedEvents.filter(
        (e) => e instanceof ContextWarningEvent
      );
      expect(warningEvents.length).toBeGreaterThan(0);

      const event = warningEvents[0] as ContextWarningEvent;
      expect(event.payload.sessionId).toBe('session-1');
      expect(event.payload.stats.usagePercent).toBeGreaterThanOrEqual(75);
      expect(event.payload.threshold).toBe(75);
    });

    it('should publish urgent event at 90% threshold', () => {
      monitor.monitorSession('session-1');

      // Record messages to reach 90% (1152 messages)
      for (let i = 0; i < 1152; i++) {
        monitor.recordMessage('session-1');
      }

      // Should have published urgent event
      const urgentEvents = mockEventBus.publishedEvents.filter(
        (e) => e instanceof ContextUrgentEvent
      );
      expect(urgentEvents.length).toBeGreaterThan(0);

      const event = urgentEvents[0] as ContextUrgentEvent;
      expect(event.payload.sessionId).toBe('session-1');
      expect(event.payload.stats.usagePercent).toBeGreaterThanOrEqual(90);
      expect(event.payload.threshold).toBe(90);
    });

    it('should only publish each threshold event once', () => {
      monitor.monitorSession('session-1');

      // Record messages past 90% threshold
      for (let i = 0; i < 1200; i++) {
        monitor.recordMessage('session-1');
      }

      // Should have exactly one warning and one urgent event
      const warningEvents = mockEventBus.publishedEvents.filter(
        (e) => e instanceof ContextWarningEvent
      );
      const urgentEvents = mockEventBus.publishedEvents.filter(
        (e) => e instanceof ContextUrgentEvent
      );

      expect(warningEvents.length).toBe(1);
      expect(urgentEvents.length).toBe(1);
    });
  });

  describe('getStats', () => {
    it('should return stats for monitored session', () => {
      monitor.monitorSession('session-1');
      monitor.recordMessage('session-1');
      monitor.recordMessage('session-1');
      monitor.recordCompaction('session-1');

      const stats = monitor.getStats('session-1');

      expect(stats).toMatchObject({
        messageCount: 2,
        estimatedTokens: 200,
        compactionCount: 1,
        usagePercent: expect.any(Number),
      });
      expect(stats.lastCompactionAt).toBeInstanceOf(Date);
    });

    it('should return zero stats for unknown session', () => {
      const stats = monitor.getStats('unknown-session');

      expect(stats).toMatchObject({
        messageCount: 0,
        estimatedTokens: 0,
        compactionCount: 0,
        usagePercent: 0,
      });
      expect(stats.lastCompactionAt).toBeUndefined();
    });
  });

  describe('stopMonitoring', () => {
    it('should stop monitoring a session', () => {
      monitor.monitorSession('session-1');
      monitor.recordMessage('session-1');

      monitor.stopMonitoring('session-1');

      const stats = monitor.getStats('session-1');
      expect(stats.messageCount).toBe(0);
    });

    it('should trace stop event', () => {
      monitor.monitorSession('session-1');

      mockTracer.spans.clear();
      monitor.stopMonitoring('session-1');

      expect(mockTracer.spans.has('context.monitor.stop')).toBe(true);
    });
  });

  describe('event publishing', () => {
    it('should publish events with correct structure', () => {
      monitor.monitorSession('session-1');

      // Trigger warning
      for (let i = 0; i < 960; i++) {
        monitor.recordMessage('session-1');
      }

      const warningEvent = mockEventBus.publishedEvents.find(
        (e) => e instanceof ContextWarningEvent
      ) as ContextWarningEvent;

      expect(warningEvent).toBeDefined();
      expect(warningEvent.eventName).toBe('context.warning');
      expect(warningEvent.occurredAt).toBeInstanceOf(Date);
      expect(warningEvent.payload).toMatchObject({
        sessionId: 'session-1',
        stats: expect.any(Object),
        threshold: 75,
      });
    });
  });
});
