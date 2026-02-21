/**
 * Unit tests for MemoryFileWriter
 */

import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { MemoryFileWriter } from '../../../src/agent/context/MemoryFileWriter';
import { ExtractedMemory } from '../../../src/agent/context/types';
import { MemoryWrittenEvent } from '../../../src/agent/context/events';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer';
import { IEventBus, DomainEvent } from '../../../src/core/interfaces/IEventBus';
import { Result } from '../../../src/core/types/Result';
import { AppConfig } from '../../../src/core/config/AppConfig';
import { ConfigurationError } from '../../../src/core/errors/ConfigurationError';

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
    return this.span(name, fn);
  }
}

class MockEventBus implements IEventBus {
  publishedEvents: Array<DomainEvent<unknown>> = [];

  async publish<T>(event: DomainEvent<T>): Promise<void> {
    this.publishedEvents.push(event);
  }

  subscribe<T>(_eventName: string, _handler: (event: DomainEvent<T>) => void | Promise<void>): void {
    // no-op
  }

  unsubscribe<T>(
    _eventName: string,
    _handler: (event: DomainEvent<T>) => void | Promise<void>
  ): void {
    // no-op
  }
}

/**
 * Mock ConfigLoader that returns workspace path
 */
class MockConfigLoader {
  constructor(private mockWorkspacePath: string) {}

  async load(): Promise<Result<AppConfig, ConfigurationError>> {
    return Result.ok({
      workspace: {
        path: this.mockWorkspacePath,
      },
    } as any as AppConfig);
  }
}

/**
 * Test suite
 */
describe('MemoryFileWriter', () => {
  let tempDir: string;
  let configLoader: MockConfigLoader;
  let tracer: MockTracer;
  let eventBus: MockEventBus;
  let writer: MemoryFileWriter;

  beforeEach(async () => {
    // Create temporary directory for tests
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'memory-writer-test-'));
    
    configLoader = new MockConfigLoader(tempDir);
    tracer = new MockTracer();
    eventBus = new MockEventBus();
    writer = new MemoryFileWriter(configLoader, tracer, eventBus);
    
    await writer.initialize();
  });

  afterEach(async () => {
    // Cleanup temporary directory
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch (error) {
      // Ignore cleanup errors
    }
  });

  describe('initialize', () => {
    it('should load workspace path from config', async () => {
      const workspacePath = writer.getWorkspacePath();
      expect(workspacePath).toBe(tempDir);
    });
  });

  describe('writeMemories', () => {
    it('should create file if not exists', async () => {
      const memories: ExtractedMemory[] = [
        {
          content: 'User prefers TypeScript',
          type: 'fact',
          confidence: 'high',
          timestamp: new Date(),
        },
      ];

      const filePath = await writer.writeMemories(memories, 'session-123');

      expect(filePath).toBeTruthy();
      
      // Verify file exists
      const fileExists = await fs.stat(filePath).then(() => true).catch(() => false);
      expect(fileExists).toBe(true);

      // Verify content
      const content = await fs.readFile(filePath, 'utf-8');
      expect(content).toContain('# 2');
      expect(content).toContain('Memory Log');
      expect(content).toContain('Session: session-123');
      expect(content).toContain('User prefers TypeScript');
    });

    it('should append to existing file (not overwrite)', async () => {
      const memories1: ExtractedMemory[] = [
        {
          content: 'First memory',
          type: 'fact',
          confidence: 'high',
          timestamp: new Date(),
        },
      ];

      const memories2: ExtractedMemory[] = [
        {
          content: 'Second memory',
          type: 'decision',
          confidence: 'high',
          timestamp: new Date(),
        },
      ];

      // Write first batch
      await writer.writeMemories(memories1, 'session-1');

      // Write second batch
      await writer.writeMemories(memories2, 'session-2');

      // Get file path
      const today = new Date().toISOString().split('T')[0];
      const filePath = path.join(tempDir, 'memory', `${today}.md`);

      // Verify both sessions are in the file
      const content = await fs.readFile(filePath, 'utf-8');
      expect(content).toContain('session-1');
      expect(content).toContain('session-2');
      expect(content).toContain('First memory');
      expect(content).toContain('Second memory');
    });

    it('should include timestamp and session ID', async () => {
      const memories: ExtractedMemory[] = [
        {
          content: 'Test memory',
          type: 'fact',
          confidence: 'high',
          timestamp: new Date(),
        },
      ];

      const filePath = await writer.writeMemories(memories, 'session-abc-123');

      const content = await fs.readFile(filePath, 'utf-8');
      expect(content).toContain('Session: session-abc-123');
      expect(content).toMatch(/\d{2}:\d{2}:\d{2} UTC/); // Timestamp format
    });

    it('should work on Windows and Linux paths', async () => {
      const memories: ExtractedMemory[] = [
        {
          content: 'Platform test',
          type: 'fact',
          confidence: 'high',
          timestamp: new Date(),
        },
      ];

      // Should not throw on either platform
      const filePath = await writer.writeMemories(memories, 'session-platform');

      expect(filePath).toBeTruthy();
      expect(path.isAbsolute(filePath)).toBe(true);
    });

    it('should create memory directory if missing', async () => {
      const memories: ExtractedMemory[] = [
        {
          content: 'Test',
          type: 'fact',
          confidence: 'high',
          timestamp: new Date(),
        },
      ];

      // Ensure directory doesn't exist
      const memoryDir = path.join(tempDir, 'memory');
      try {
        await fs.rm(memoryDir, { recursive: true });
      } catch {
        // Ignore if doesn't exist
      }

      // Should create directory
      await writer.writeMemories(memories, 'session-123');

      const dirExists = await fs.stat(memoryDir).then(() => true).catch(() => false);
      expect(dirExists).toBe(true);
    });

    it('should handle write errors gracefully', async () => {
      const memories: ExtractedMemory[] = [
        {
          content: 'Test',
          type: 'fact',
          confidence: 'high',
          timestamp: new Date(),
        },
      ];

      // Force an error by not initializing the writer
      const uninitializedWriter = new MemoryFileWriter(
        new MockConfigLoader(tempDir),
        tracer,
        eventBus
      );

      // Should throw because writer is not initialized
      await expect(
        uninitializedWriter.writeMemories(memories, 'session-123')
      ).rejects.toThrow('not initialized');

      // Should publish error event
      const errorEvents = eventBus.publishedEvents.filter(
        e => e.eventName === 'context.memory.write.error'
      );
      expect(errorEvents.length).toBeGreaterThan(0);
    });

    it('should format memory types correctly', async () => {
      const memories: ExtractedMemory[] = [
        {
          content: 'A fact',
          type: 'fact',
          confidence: 'high',
          timestamp: new Date(),
        },
        {
          content: 'A decision',
          type: 'decision',
          confidence: 'high',
          timestamp: new Date(),
        },
        {
          content: 'A preference',
          type: 'preference',
          confidence: 'medium',
          timestamp: new Date(),
        },
        {
          content: 'A todo item',
          type: 'todo',
          confidence: 'low',
          timestamp: new Date(),
        },
        {
          content: 'A learning',
          type: 'learning',
          confidence: 'high',
          timestamp: new Date(),
        },
      ];

      const filePath = await writer.writeMemories(memories, 'session-123');

      const content = await fs.readFile(filePath, 'utf-8');
      
      // Check section headers
      expect(content).toContain('### Facts');
      expect(content).toContain('### Decisions');
      expect(content).toContain('### Preferences');
      expect(content).toContain('### TODOs');
      expect(content).toContain('### Learnings');

      // Check TODOs have checkboxes
      expect(content).toContain('- [ ] A todo item');

      // Check other types are bullet points
      expect(content).toContain('- A fact');
      expect(content).toContain('- A decision');
    });

    it('should publish MemoryWrittenEvent', async () => {
      const memories: ExtractedMemory[] = [
        {
          content: 'Test',
          type: 'fact',
          confidence: 'high',
          timestamp: new Date(),
        },
      ];

      const filePath = await writer.writeMemories(memories, 'session-123');

      const event = eventBus.publishedEvents.find(
        e => e.eventName === 'context.memory.written'
      ) as MemoryWrittenEvent;

      expect(event).toBeDefined();
      expect(event.payload.sessionId).toBe('session-123');
      expect(event.payload.filePath).toBe(filePath);
      expect(event.payload.memoryCount).toBe(1);
    });

    it('should skip writing if no memories', async () => {
      const filePath = await writer.writeMemories([], 'session-empty');

      expect(filePath).toBe('');

      const span = tracer.spans.get('memory.file.write');
      expect(span?.attributes.get('skipped')).toBe('no-memories');
      expect(span?.status?.status).toBe('ok');
    });

    it('should create tracing span with attributes', async () => {
      const memories: ExtractedMemory[] = [
        {
          content: 'Test',
          type: 'fact',
          confidence: 'high',
          timestamp: new Date(),
        },
      ];

      await writer.writeMemories(memories, 'session-123');

      const span = tracer.spans.get('memory.file.write');
      expect(span).toBeDefined();
      expect(span?.attributes.get('sessionId')).toBe('session-123');
      expect(span?.attributes.get('memoryCount')).toBe(1);
      expect(span?.attributes.get('filePath')).toBeTruthy();
      expect(span?.status?.status).toBe('ok');
    });
  });
});
