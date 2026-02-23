/**
 * Mock dependencies - Factory functions for creating mock objects
 */

import { ILogger } from '../../src/core/interfaces/ILogger.js';
import { ITracer, ISpan } from '../../src/core/interfaces/ITracer.js';
import { IEventBus, DomainEvent } from '../../src/core/interfaces/IEventBus.js';
import { IPlatformPaths } from '../../src/core/interfaces/IPlatformPaths.js';

/**
 * Create a mock logger with jest spies
 */
export function createMockLogger(): ILogger {
  return {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };
}

/**
 * Create a mock span with jest spies
 */
export function createMockSpan(): ISpan {
  return {
    setAttribute: jest.fn(),
    addEvent: jest.fn(),
    setStatus: jest.fn(),
    end: jest.fn(),
  };
}

/**
 * Create a mock tracer with jest spies
 */
export function createMockTracer(): ITracer {
  return {
    span: jest.fn().mockImplementation(async <T>(
      _name: string,
      fn: (span: ISpan) => T | Promise<T>
    ): Promise<T> => {
      const mockSpan = createMockSpan();
      const result = await fn(mockSpan);
      mockSpan.end();
      return result;
    }),
    childSpan: jest.fn().mockImplementation(async <T>(
      _name: string,
      fn: (span: ISpan) => T | Promise<T>
    ): Promise<T> => {
      const mockSpan = createMockSpan();
      const result = await fn(mockSpan);
      mockSpan.end();
      return result;
    }),
  };
}

/**
 * Create a mock event bus with jest spies
 */
export function createMockEventBus(): IEventBus {
  const publishedEvents: DomainEvent<unknown>[] = [];

  return {
    publish: jest.fn(async (event: DomainEvent<unknown>) => {
      publishedEvents.push(event);
    }),
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
  };
}

/**
 * Create a test domain event
 */
export function createTestEvent<T>(
  eventName: string,
  payload: T
): DomainEvent<T> {
  return {
    eventName,
    occurredAt: new Date(),
    payload,
  };
}

/**
 * Create a mock platform paths with jest spies
 */
export function createMockPlatformPaths(): jest.Mocked<IPlatformPaths> {
  return {
    getConfigDir: jest.fn().mockReturnValue('/home/test/.config/openclaw-lite'),
    getDataDir: jest.fn().mockReturnValue('/home/test/.local/share/openclaw-lite'),
    getLogsDir: jest.fn().mockReturnValue('/home/test/.local/share/openclaw-lite/logs'),
    getSkillsDir: jest.fn().mockReturnValue('/home/test/.openclaw-lite/skills'),
    getWorkspaceDir: jest.fn().mockReturnValue('/home/test/workspace'),
    getTempDir: jest.fn().mockReturnValue('/home/test/.cache/openclaw-lite'),
    getTracesDir: jest.fn().mockReturnValue('/home/test/.local/share/openclaw-lite/traces'),
    getSessionsDir: jest.fn().mockReturnValue('/home/test/.local/share/openclaw-lite/sessions'),
    ensureDirectories: jest.fn().mockResolvedValue(undefined),
  };
}
