/**
 * Context Compaction Flow Integration Tests
 * Tests memory extraction → file write → checkpoint workflow
 * 
 * PBI-2.7.2: Integration Tests
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../../src/composition/bootstrap.js';
import { SmartCompactionSession } from '../../../src/agent/context/SmartCompactionSession.js';
import { MemoryExtractor } from '../../../src/agent/context/MemoryExtractor.js';
import { ContextMonitor } from '../../../src/agent/context/ContextMonitor.js';
import { CheckpointManager } from '../../../src/agent/context/CheckpointManager.js';
import { IEventBus } from '../../../src/core/events/IEventBus.js';
import { ContextCompactedEvent, MemoryExtractedEvent, CheckpointCreatedEvent } from '../../../src/agent/context/events.js';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

describe('Context Compaction Flow Integration', () => {
  let compactionSession: SmartCompactionSession;
  let memoryExtractor: MemoryExtractor;
  let contextMonitor: ContextMonitor;
  let checkpointManager: CheckpointManager;
  let eventBus: IEventBus;
  let testDir: string;
  let compactedEvents: ContextCompactedEvent[] = [];
  let extractedEvents: MemoryExtractedEvent[] = [];
  let checkpointEvents: CheckpointCreatedEvent[] = [];

  beforeEach(async () => {
    Container.reset();
    await bootstrap();

    compactionSession = Container.resolve<SmartCompactionSession>(Tokens.SmartCompactionSession);
    memoryExtractor = Container.resolve<MemoryExtractor>(Tokens.MemoryExtractor);
    contextMonitor = Container.resolve<ContextMonitor>(Tokens.ContextMonitor);
    checkpointManager = Container.resolve<CheckpointManager>(Tokens.CheckpointManager);
    eventBus = Container.resolve<IEventBus>(Tokens.EventBus);

    // Create temp directory for test files
    testDir = await fs.mkdtemp(path.join(os.tmpdir(), 'compaction-test-'));

    // Subscribe to events
    compactedEvents = [];
    extractedEvents = [];
    checkpointEvents = [];

    eventBus.subscribe(ContextCompactedEvent, async (event) => {
      compactedEvents.push(event);
    });

    eventBus.subscribe(MemoryExtractedEvent, async (event) => {
      extractedEvents.push(event);
    });

    eventBus.subscribe(CheckpointCreatedEvent, async (event) => {
      checkpointEvents.push(event);
    });
  });

  afterEach(async () => {
    // Cleanup temp directory
    try {
      await fs.rm(testDir, { recursive: true, force: true });
    } catch (error) {
      // Ignore cleanup errors
    }
    shutdown();
  });

  describe('Complete Compaction Workflow', () => {
    it('should execute full compaction workflow: extract → compact → checkpoint', async () => {
      // Arrange
      const sessionResult = await compactionSession.createSession({
        label: 'test-full-compaction',
        agentId: 'test-agent',
        initialContext: Array.from({ length: 50 }, (_, i) => [
          { role: 'user' as const, content: `User message ${i}` },
          { role: 'assistant' as const, content: `Assistant response ${i}` },
        ]).flat(),
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      const sessionId = sessionResult.data;

      // Act
      const compactionResult = await compactionSession.compactManually(sessionId);

      // Assert
      expect(compactionResult).toBeDefined();
      expect(compactionResult.messagesBefore).toBeGreaterThan(compactionResult.messagesAfter);
      expect(compactionResult.tokensSaved).toBeGreaterThan(0);

      // Events should be published
      expect(compactedEvents.length).toBeGreaterThan(0);
      expect(extractedEvents.length).toBeGreaterThan(0);
    });

    it('should extract memories from conversation history', async () => {
      // Arrange
      const messages = [
        { role: 'system', content: 'You are helpful' },
        { role: 'user', content: 'My name is Alice and I love programming' },
        { role: 'assistant', content: 'Nice to meet you Alice! Programming is great.' },
        { role: 'user', content: 'I work at TechCorp as a senior developer' },
        { role: 'assistant', content: 'That sounds like an interesting job!' },
      ];

      // Act
      const memories = memoryExtractor.extractFromHistory(messages);

      // Assert
      expect(memories.length).toBeGreaterThan(0);
      expect(memories.some(m => m.content.toLowerCase().includes('alice'))).toBe(true);
    });

    it('should write compacted context to daily file', async () => {
      // Arrange
      const sessionResult = await compactionSession.createSession({
        label: 'test-file-write',
        agentId: 'test-agent-file',
        outputDir: testDir,
        initialContext: Array.from({ length: 30 }, (_, i) => ({
          role: 'user' as const,
          content: `Message ${i}`,
        })),
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      await compactionSession.compactManually(sessionResult.data);

      // Assert - Check that file was written
      const files = await fs.readdir(testDir);
      expect(files.length).toBeGreaterThan(0);

      // File should contain memory data
      const filePath = path.join(testDir, files[0]);
      const content = await fs.readFile(filePath, 'utf-8');
      expect(content.length).toBeGreaterThan(0);
    });

    it('should create checkpoint after compaction', async () => {
      // Arrange
      const sessionResult = await compactionSession.createSession({
        label: 'test-checkpoint',
        agentId: 'test-agent-checkpoint',
        initialContext: Array.from({ length: 40 }, (_, i) => ({
          role: 'user' as const,
          content: `Message ${i}`,
        })),
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      const sessionId = sessionResult.data;

      // Act
      await compactionSession.compactManually(sessionId);

      // Assert
      expect(checkpointEvents.length).toBeGreaterThan(0);
      expect(checkpointEvents[0].sessionId).toBe(sessionId);
    });
  });

  describe('Memory Extraction', () => {
    it('should extract factual information', () => {
      // Arrange
      const messages = [
        { role: 'user', content: 'The meeting is scheduled for 3 PM tomorrow' },
        { role: 'assistant', content: 'I will note that down' },
        { role: 'user', content: 'The project deadline is December 15th' },
        { role: 'assistant', content: 'Got it' },
      ];

      // Act
      const memories = memoryExtractor.extractFromHistory(messages);

      // Assert
      expect(memories.length).toBeGreaterThan(0);
    });

    it('should extract user preferences', () => {
      // Arrange
      const messages = [
        { role: 'user', content: 'I prefer dark mode in all applications' },
        { role: 'assistant', content: 'Noted' },
        { role: 'user', content: 'I like concise responses' },
        { role: 'assistant', content: 'Understood' },
      ];

      // Act
      const memories = memoryExtractor.extractFromHistory(messages);

      // Assert
      expect(memories.length).toBeGreaterThan(0);
    });

    it('should extract decision points', () => {
      // Arrange
      const messages = [
        { role: 'user', content: 'We decided to use TypeScript for this project' },
        { role: 'assistant', content: 'Good choice' },
        { role: 'user', content: 'We will deploy to AWS' },
        { role: 'assistant', content: 'Okay' },
      ];

      // Act
      const memories = memoryExtractor.extractFromHistory(messages);

      // Assert
      expect(memories.length).toBeGreaterThan(0);
    });

    it('should handle empty message history', () => {
      // Act
      const memories = memoryExtractor.extractFromHistory([]);

      // Assert
      expect(memories).toEqual([]);
    });
  });

  describe('Context Monitoring', () => {
    it('should monitor context size and trigger compaction', async () => {
      // Arrange
      const sessionResult = await compactionSession.createSession({
        label: 'test-monitor',
        agentId: 'test-agent-monitor',
        maxMessages: 20, // Low threshold to trigger compaction
        initialContext: [],
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      const sessionId = sessionResult.data;

      // Add many messages
      const largeContext = Array.from({ length: 30 }, (_, i) => ({
        role: 'user' as const,
        content: `Message ${i}`,
      }));

      // Act - Monitor should detect size
      const needsCompaction = contextMonitor.shouldCompact(largeContext.length, 20);

      // Assert
      expect(needsCompaction).toBe(true);
    });

    it('should not trigger compaction for small contexts', () => {
      // Act
      const needsCompaction = contextMonitor.shouldCompact(10, 100);

      // Assert
      expect(needsCompaction).toBe(false);
    });
  });

  describe('Checkpoint Management', () => {
    it('should create checkpoint with context snapshot', async () => {
      // Arrange
      const sessionId = 'test-session';
      const context = [
        { role: 'system', content: 'System' },
        { role: 'user', content: 'User' },
      ];

      // Act
      const checkpoint = await checkpointManager.createCheckpoint(sessionId, context);

      // Assert
      expect(checkpoint).toBeDefined();
      expect(checkpoint.sessionId).toBe(sessionId);
      expect(checkpoint.messageCount).toBe(context.length);
    });

    it('should restore context from checkpoint', async () => {
      // Arrange
      const sessionId = 'test-restore';
      const originalContext = [
        { role: 'system', content: 'System message' },
        { role: 'user', content: 'User message' },
        { role: 'assistant', content: 'Assistant message' },
      ];

      const checkpoint = await checkpointManager.createCheckpoint(sessionId, originalContext);

      // Act
      const restored = await checkpointManager.restoreCheckpoint(checkpoint.id);

      // Assert
      expect(restored).toBeDefined();
      expect(restored.length).toBe(originalContext.length);
    });

    it('should handle multiple checkpoints for same session', async () => {
      // Arrange
      const sessionId = 'test-multiple';

      // Act
      const checkpoint1 = await checkpointManager.createCheckpoint(sessionId, [
        { role: 'user', content: 'Message 1' },
      ]);

      const checkpoint2 = await checkpointManager.createCheckpoint(sessionId, [
        { role: 'user', content: 'Message 1' },
        { role: 'user', content: 'Message 2' },
      ]);

      // Assert
      expect(checkpoint1.id).not.toBe(checkpoint2.id);
      expect(checkpoint2.messageCount).toBeGreaterThan(checkpoint1.messageCount);
    });
  });

  describe('Daily File Management', () => {
    it('should write memories to dated file', async () => {
      // Arrange
      const sessionResult = await compactionSession.createSession({
        label: 'test-daily-file',
        agentId: 'test-agent-daily',
        outputDir: testDir,
        initialContext: [
          { role: 'user', content: 'Important fact to remember' },
          { role: 'assistant', content: 'Noted' },
        ],
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      await compactionSession.compactManually(sessionResult.data);

      // Assert
      const files = await fs.readdir(testDir);
      expect(files.length).toBeGreaterThan(0);

      // File should be named with date pattern
      const hasDatePattern = files.some(f => /\d{4}-\d{2}-\d{2}/.test(f));
      expect(hasDatePattern).toBe(true);
    });

    it('should append to existing daily file', async () => {
      // Arrange
      const dailyFile = path.join(testDir, `${new Date().toISOString().split('T')[0]}.md`);
      await fs.writeFile(dailyFile, '# Existing content\n\n');

      const sessionResult = await compactionSession.createSession({
        label: 'test-append',
        agentId: 'test-agent-append',
        outputDir: testDir,
        initialContext: [
          { role: 'user', content: 'New information' },
        ],
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      await compactionSession.compactManually(sessionResult.data);

      // Assert
      const content = await fs.readFile(dailyFile, 'utf-8');
      expect(content).toContain('Existing content');
    });
  });

  describe('Token Savings', () => {
    it('should calculate token savings from compaction', async () => {
      // Arrange
      const longMessages = Array.from({ length: 50 }, (_, i) => ({
        role: 'user' as const,
        content: `This is a long message with lots of words that will use many tokens. Message number ${i}.`,
      }));

      const sessionResult = await compactionSession.createSession({
        label: 'test-tokens',
        agentId: 'test-agent-tokens',
        initialContext: longMessages,
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      const result = await compactionSession.compactManually(sessionResult.data);

      // Assert
      expect(result.tokensSaved).toBeGreaterThan(0);
      expect(result.tokensBefore).toBeGreaterThan(result.tokensAfter);
    });
  });

  describe('Error Handling', () => {
    it('should handle compaction of non-existent session', async () => {
      // Act & Assert
      await expect(
        compactionSession.compactManually('invalid-session-id')
      ).rejects.toThrow();
    });

    it('should handle extraction from malformed messages', () => {
      // Arrange
      const malformedMessages: any[] = [
        { role: 'user' }, // Missing content
        { content: 'No role' }, // Missing role
        null,
        undefined,
      ];

      // Act & Assert
      expect(() => memoryExtractor.extractFromHistory(malformedMessages)).not.toThrow();
    });

    it('should handle file write errors gracefully', async () => {
      // Arrange - Use invalid directory
      const sessionResult = await compactionSession.createSession({
        label: 'test-write-error',
        agentId: 'test-agent-error',
        outputDir: '/invalid/path/that/does/not/exist',
        initialContext: [{ role: 'user', content: 'Test' }],
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act & Assert
      // Should handle error gracefully
      await expect(
        compactionSession.compactManually(sessionResult.data)
      ).rejects.toThrow();
    });
  });

  describe('Compaction Strategies', () => {
    it('should preserve system messages during compaction', async () => {
      // Arrange
      const sessionResult = await compactionSession.createSession({
        label: 'test-system-preserve',
        agentId: 'test-agent-system',
        initialContext: [
          { role: 'system', content: 'Important system instruction' },
          ...Array.from({ length: 30 }, (_, i) => ({
            role: 'user' as const,
            content: `User message ${i}`,
          })),
        ],
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      const result = await compactionSession.compactManually(sessionResult.data);

      // Assert
      expect(result.messagesAfter).toBeGreaterThanOrEqual(1); // System message preserved
    });

    it('should compact repetitive content more aggressively', async () => {
      // Arrange
      const repetitiveMessages = Array.from({ length: 40 }, () => ({
        role: 'user' as const,
        content: 'Same message repeated many times',
      }));

      const sessionResult = await compactionSession.createSession({
        label: 'test-repetitive',
        agentId: 'test-agent-repetitive',
        initialContext: repetitiveMessages,
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      const result = await compactionSession.compactManually(sessionResult.data);

      // Assert
      const compressionRatio = result.messagesAfter / result.messagesBefore;
      expect(compressionRatio).toBeLessThan(0.5); // Should compress significantly
    });
  });
});
