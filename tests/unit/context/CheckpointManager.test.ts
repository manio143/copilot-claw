/**
 * Tests for CheckpointManager
 */

import fs from 'fs/promises';
import path from 'path';
import {
  CheckpointManager,
  SessionState,
  CheckpointSavedEvent,
  CheckpointRestoredEvent,
} from '../../../src/agent/context/CheckpointManager';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer';
import { IEventBus, DomainEvent } from '../../../src/core/interfaces/IEventBus';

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

describe('CheckpointManager', () => {
  let manager: CheckpointManager;
  let mockTracer: MockTracer;
  let mockEventBus: MockEventBus;
  let testCheckpointDir: string;

  beforeEach(async () => {
    mockTracer = new MockTracer();
    mockEventBus = new MockEventBus();

    // Use temp directory for tests
    testCheckpointDir = path.join(__dirname, '../../../.test-checkpoints');
    
    manager = new CheckpointManager(mockTracer, mockEventBus, {
      checkpointDir: testCheckpointDir,
      saveInterval: 20,
      retentionCount: 5,
    });

    // Clean up test directory
    try {
      await fs.rm(testCheckpointDir, { recursive: true });
    } catch {
      // Ignore if doesn't exist
    }
  });

  afterEach(async () => {
    // Clean up test directory
    try {
      await fs.rm(testCheckpointDir, { recursive: true });
    } catch {
      // Ignore errors
    }
  });

  describe('saveCheckpoint', () => {
    it('should save checkpoint to file', async () => {
      const state: SessionState = {
        sessionId: 'session-1',
        timestamp: new Date(),
        messageCount: 25,
        lastMessage: {
          role: 'user',
          content: 'Test message',
        },
        context: { foo: 'bar' },
      };

      await manager.saveCheckpoint('session-1', state);

      // Verify file was created
      const sessionDir = path.join(testCheckpointDir, 'session-1');
      const files = await fs.readdir(sessionDir);
      
      expect(files.length).toBeGreaterThan(0);
      expect(files[0]).toMatch(/^checkpoint-\d+\.json$/);
    });

    it('should publish CheckpointSavedEvent', async () => {
      const state: SessionState = {
        sessionId: 'session-1',
        timestamp: new Date(),
        messageCount: 25,
        lastMessage: { role: 'user', content: 'Test' },
      };

      await manager.saveCheckpoint('session-1', state);

      const savedEvents = mockEventBus.publishedEvents.filter(
        (e) => e instanceof CheckpointSavedEvent
      );

      expect(savedEvents.length).toBeGreaterThan(0);
      const event = savedEvents[0] as CheckpointSavedEvent;
      expect(event.payload.sessionId).toBe('session-1');
      expect(event.payload.messageCount).toBe(25);
    });

    it('should create tracing span', async () => {
      const state: SessionState = {
        sessionId: 'session-1',
        timestamp: new Date(),
        messageCount: 25,
        lastMessage: { role: 'user', content: 'Test' },
      };

      await manager.saveCheckpoint('session-1', state);

      const saveSpan = mockTracer.spans.get('context.checkpoint.save');
      expect(saveSpan).toBeDefined();
      expect(saveSpan?.attributes.get('sessionId')).toBe('session-1');
      expect(saveSpan?.attributes.get('messageCount')).toBe(25);
      expect(saveSpan?.status?.status).toBe('ok');
    });

    it('should use atomic write (temp file)', async () => {
      const state: SessionState = {
        sessionId: 'session-1',
        timestamp: new Date(),
        messageCount: 25,
        lastMessage: { role: 'user', content: 'Test' },
      };

      await manager.saveCheckpoint('session-1', state);

      // Verify no temp files left behind
      const sessionDir = path.join(testCheckpointDir, 'session-1');
      const files = await fs.readdir(sessionDir);
      const tempFiles = files.filter((f) => f.endsWith('.tmp'));
      
      expect(tempFiles.length).toBe(0);
    });

    it('should save checkpoint content correctly', async () => {
      const state: SessionState = {
        sessionId: 'session-1',
        timestamp: new Date('2024-01-01T12:00:00Z'),
        messageCount: 25,
        lastMessage: {
          role: 'assistant',
          content: 'Test response',
        },
        context: { key: 'value' },
      };

      await manager.saveCheckpoint('session-1', state);

      // Read back the checkpoint
      const sessionDir = path.join(testCheckpointDir, 'session-1');
      const files = await fs.readdir(sessionDir);
      const content = await fs.readFile(path.join(sessionDir, files[0]), 'utf-8');
      const saved = JSON.parse(content);

      expect(saved).toMatchObject({
        sessionId: 'session-1',
        messageCount: 25,
        lastMessage: {
          role: 'assistant',
          content: 'Test response',
        },
        context: { key: 'value' },
      });
      expect(saved.timestamp).toBeDefined();
    });
  });

  describe('restoreCheckpoint', () => {
    it('should restore most recent checkpoint', async () => {
      const state1: SessionState = {
        sessionId: 'session-1',
        timestamp: new Date('2024-01-01T10:00:00Z'),
        messageCount: 20,
        lastMessage: { role: 'user', content: 'First' },
      };

      const state2: SessionState = {
        sessionId: 'session-1',
        timestamp: new Date('2024-01-01T12:00:00Z'),
        messageCount: 40,
        lastMessage: { role: 'user', content: 'Second' },
      };

      await manager.saveCheckpoint('session-1', state1);
      // Small delay to ensure different timestamp
      await new Promise((resolve) => setTimeout(resolve, 10));
      await manager.saveCheckpoint('session-1', state2);

      const restored = await manager.restoreCheckpoint('session-1');

      expect(restored).toBeDefined();
      expect(restored?.messageCount).toBe(40);
      expect(restored?.lastMessage.content).toBe('Second');
    });

    it('should return null if no checkpoint exists', async () => {
      const restored = await manager.restoreCheckpoint('nonexistent-session');

      expect(restored).toBeNull();
    });

    it('should publish CheckpointRestoredEvent', async () => {
      const state: SessionState = {
        sessionId: 'session-1',
        timestamp: new Date(),
        messageCount: 25,
        lastMessage: { role: 'user', content: 'Test' },
      };

      await manager.saveCheckpoint('session-1', state);
      mockEventBus.publishedEvents = []; // Clear saved events

      await manager.restoreCheckpoint('session-1');

      const restoredEvents = mockEventBus.publishedEvents.filter(
        (e) => e instanceof CheckpointRestoredEvent
      );

      expect(restoredEvents.length).toBeGreaterThan(0);
      const event = restoredEvents[0] as CheckpointRestoredEvent;
      expect(event.payload.sessionId).toBe('session-1');
      expect(event.payload.messageCount).toBe(25);
    });

    it('should create tracing span', async () => {
      const state: SessionState = {
        sessionId: 'session-1',
        timestamp: new Date(),
        messageCount: 25,
        lastMessage: { role: 'user', content: 'Test' },
      };

      await manager.saveCheckpoint('session-1', state);
      mockTracer.spans.clear();

      await manager.restoreCheckpoint('session-1');

      const restoreSpan = mockTracer.spans.get('context.checkpoint.restore');
      expect(restoreSpan).toBeDefined();
      expect(restoreSpan?.attributes.get('sessionId')).toBe('session-1');
      expect(restoreSpan?.status?.status).toBe('ok');
    });

    it('should restore Date objects correctly', async () => {
      const state: SessionState = {
        sessionId: 'session-1',
        timestamp: new Date('2024-01-01T12:00:00Z'),
        messageCount: 25,
        lastMessage: { role: 'user', content: 'Test' },
      };

      await manager.saveCheckpoint('session-1', state);
      const restored = await manager.restoreCheckpoint('session-1');

      expect(restored?.timestamp).toBeInstanceOf(Date);
      expect(restored?.timestamp.toISOString()).toBe('2024-01-01T12:00:00.000Z');
    });
  });

  describe('cleanupOldCheckpoints', () => {
    it('should keep only specified number of checkpoints', async () => {
      // Create 7 checkpoints
      for (let i = 0; i < 7; i++) {
        const state: SessionState = {
          sessionId: 'session-1',
          timestamp: new Date(),
          messageCount: (i + 1) * 20,
          lastMessage: { role: 'user', content: `Message ${i}` },
        };
        await manager.saveCheckpoint('session-1', state);
        await new Promise((resolve) => setTimeout(resolve, 10)); // Small delay
      }

      // Cleanup should happen automatically, but let's call it explicitly
      await manager.cleanupOldCheckpoints(5, 'session-1');

      const sessionDir = path.join(testCheckpointDir, 'session-1');
      const files = await fs.readdir(sessionDir);
      const checkpoints = files.filter((f) => f.startsWith('checkpoint-'));

      expect(checkpoints.length).toBe(5);
    });

    it('should create tracing span', async () => {
      mockTracer.spans.clear();
      await manager.cleanupOldCheckpoints(5, 'session-1');

      const cleanupSpan = mockTracer.spans.get('context.checkpoint.cleanup');
      expect(cleanupSpan).toBeDefined();
      expect(cleanupSpan?.attributes.get('keepCount')).toBe(5);
    });

    it('should handle missing checkpoint directory gracefully', async () => {
      await expect(
        manager.cleanupOldCheckpoints(5, 'nonexistent-session')
      ).resolves.not.toThrow();
    });
  });

  describe('shouldSaveCheckpoint', () => {
    it('should return true at save interval', () => {
      expect(manager.shouldSaveCheckpoint(20)).toBe(true);
      expect(manager.shouldSaveCheckpoint(40)).toBe(true);
      expect(manager.shouldSaveCheckpoint(60)).toBe(true);
    });

    it('should return false between intervals', () => {
      expect(manager.shouldSaveCheckpoint(15)).toBe(false);
      expect(manager.shouldSaveCheckpoint(25)).toBe(false);
      expect(manager.shouldSaveCheckpoint(39)).toBe(false);
    });

    it('should return false for zero messages', () => {
      expect(manager.shouldSaveCheckpoint(0)).toBe(false);
    });
  });

  describe('getSaveInterval', () => {
    it('should return configured save interval', () => {
      expect(manager.getSaveInterval()).toBe(20);
    });
  });
});
