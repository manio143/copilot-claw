/**
 * Fork Workflow Integration Tests
 * Tests all fork strategies: full, recent, summary context cloning
 * 
 * PBI-2.7.2: Integration Tests
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../../src/composition/bootstrap.js';
import { ForkableSession } from '../../../src/agent/sub-agents/ForkableSession.js';
import { SmartCompactionSession } from '../../../src/agent/context/SmartCompactionSession.js';
import { IEventBus } from '../../../src/core/events/IEventBus.js';
import { SubAgentForkedEvent } from '../../../src/agent/sub-agents/events.js';

describe('Fork Workflow Integration', () => {
  let forkable: ForkableSession;
  let compactionSession: SmartCompactionSession;
  let eventBus: IEventBus;
  let forkedEvents: SubAgentForkedEvent[] = [];

  beforeEach(async () => {
    Container.reset();
    await bootstrap();

    forkable = Container.resolve<ForkableSession>(Tokens.ForkableSession);
    compactionSession = Container.resolve<SmartCompactionSession>(Tokens.SmartCompactionSession);
    eventBus = Container.resolve<IEventBus>(Tokens.EventBus);

    forkedEvents = [];

    // Subscribe to fork events
    eventBus.subscribe(SubAgentForkedEvent, async (event) => {
      forkedEvents.push(event);
    });
  });

  afterEach(async () => {
    shutdown();
  });

  describe('Full Context Fork Strategy', () => {
    it('should fork with full context from parent session', async () => {
      // Arrange
      const sessionResult = await compactionSession.createSession({
        label: 'parent-session',
        agentId: 'test-agent',
        initialContext: [
          { role: 'system', content: 'System message' },
          { role: 'user', content: 'Message 1' },
          { role: 'assistant', content: 'Response 1' },
          { role: 'user', content: 'Message 2' },
          { role: 'assistant', content: 'Response 2' },
        ],
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create parent session');
      }

      const parentSessionId = sessionResult.data;

      // Act
      const forkResult = await forkable.fork({
        task: 'Summarize all previous messages',
        parentSessionId,
        contextDepth: 'full',
        label: 'fork-full',
      });

      // Assert
      expect(forkResult).toBeDefined();
      expect(forkResult.agentId).toBeDefined();
      expect(forkResult.forkedFrom).toBe(parentSessionId);
      expect(forkResult.contextStrategy).toBe('full');

      // Event should be published
      expect(forkedEvents.length).toBe(1);
      expect(forkedEvents[0].parentSessionId).toBe(parentSessionId);
      expect(forkedEvents[0].strategy).toBe('full');
    });

    it('should include all messages from parent in forked context', async () => {
      // Arrange
      const messages = [
        { role: 'system', content: 'System' },
        { role: 'user', content: 'User 1' },
        { role: 'assistant', content: 'Assistant 1' },
        { role: 'user', content: 'User 2' },
        { role: 'assistant', content: 'Assistant 2' },
      ];

      const sessionResult = await compactionSession.createSession({
        label: 'parent-full',
        agentId: 'test-agent-full',
        initialContext: messages,
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      const forkResult = await forkable.fork({
        task: 'Process all context',
        parentSessionId: sessionResult.data,
        contextDepth: 'full',
        label: 'fork-full-messages',
      });

      // Assert
      expect(forkResult.contextMessageCount).toBe(messages.length);
    });
  });

  describe('Recent Context Fork Strategy', () => {
    it('should fork with recent N messages from parent', async () => {
      // Arrange
      const messages = Array.from({ length: 20 }, (_, i) => [
        { role: 'user' as const, content: `User message ${i}` },
        { role: 'assistant' as const, content: `Assistant message ${i}` },
      ]).flat();

      messages.unshift({ role: 'system', content: 'System message' });

      const sessionResult = await compactionSession.createSession({
        label: 'parent-recent',
        agentId: 'test-agent-recent',
        initialContext: messages,
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      const recentCount = 10;
      const forkResult = await forkable.fork({
        task: 'Analyze recent discussion',
        parentSessionId: sessionResult.data,
        contextDepth: 'recent',
        recentCount,
        label: 'fork-recent',
      });

      // Assert
      expect(forkResult).toBeDefined();
      expect(forkResult.contextStrategy).toBe('recent');
      expect(forkResult.contextMessageCount).toBeLessThanOrEqual(recentCount + 1); // +1 for system message
    });

    it('should default to recent strategy when no depth specified', async () => {
      // Arrange
      const sessionResult = await compactionSession.createSession({
        label: 'parent-default',
        agentId: 'test-agent-default',
        initialContext: [
          { role: 'system', content: 'System' },
          { role: 'user', content: 'User' },
        ],
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      const forkResult = await forkable.fork({
        task: 'Test default strategy',
        parentSessionId: sessionResult.data,
        label: 'fork-default',
      });

      // Assert
      expect(forkResult.contextStrategy).toBe('recent');
    });

    it('should handle recentCount larger than available messages', async () => {
      // Arrange
      const messages = [
        { role: 'system', content: 'System' },
        { role: 'user', content: 'User 1' },
        { role: 'assistant', content: 'Assistant 1' },
      ];

      const sessionResult = await compactionSession.createSession({
        label: 'parent-small',
        agentId: 'test-agent-small',
        initialContext: messages,
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      const forkResult = await forkable.fork({
        task: 'Test large recentCount',
        parentSessionId: sessionResult.data,
        contextDepth: 'recent',
        recentCount: 100,
        label: 'fork-large-count',
      });

      // Assert
      expect(forkResult.contextMessageCount).toBe(messages.length);
    });
  });

  describe('Summary Context Fork Strategy', () => {
    it('should fork with AI-generated summary of parent context', async () => {
      // Arrange
      const messages = [
        { role: 'system', content: 'System message' },
        { role: 'user', content: 'What is machine learning?' },
        { role: 'assistant', content: 'Machine learning is a subset of AI...' },
        { role: 'user', content: 'What are neural networks?' },
        { role: 'assistant', content: 'Neural networks are computing systems...' },
        { role: 'user', content: 'Explain backpropagation' },
        { role: 'assistant', content: 'Backpropagation is an algorithm...' },
      ];

      const sessionResult = await compactionSession.createSession({
        label: 'parent-summary',
        agentId: 'test-agent-summary',
        initialContext: messages,
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      const forkResult = await forkable.fork({
        task: 'What are the main topics discussed?',
        parentSessionId: sessionResult.data,
        contextDepth: 'summary',
        label: 'fork-summary',
      });

      // Assert
      expect(forkResult).toBeDefined();
      expect(forkResult.contextStrategy).toBe('summary');
      expect(forkResult.contextMessageCount).toBeLessThan(messages.length);
    });

    it('should create compact summary for large contexts', async () => {
      // Arrange
      const largeMessages = Array.from({ length: 50 }, (_, i) => [
        { role: 'user' as const, content: `Question ${i}` },
        { role: 'assistant' as const, content: `Answer ${i}` },
      ]).flat();

      largeMessages.unshift({ role: 'system', content: 'System' });

      const sessionResult = await compactionSession.createSession({
        label: 'parent-large',
        agentId: 'test-agent-large',
        initialContext: largeMessages,
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      const forkResult = await forkable.fork({
        task: 'Summarize everything',
        parentSessionId: sessionResult.data,
        contextDepth: 'summary',
        label: 'fork-large-summary',
      });

      // Assert
      expect(forkResult.contextMessageCount).toBeLessThan(largeMessages.length);
      expect(forkResult.contextMessageCount).toBeGreaterThan(0);
    });
  });

  describe('Fork Strategy Comparison', () => {
    it('should demonstrate different context sizes for each strategy', async () => {
      // Arrange
      const messages = Array.from({ length: 30 }, (_, i) => [
        { role: 'user' as const, content: `Message ${i}` },
        { role: 'assistant' as const, content: `Response ${i}` },
      ]).flat();

      messages.unshift({ role: 'system', content: 'System' });

      const sessionResult = await compactionSession.createSession({
        label: 'parent-comparison',
        agentId: 'test-agent-comparison',
        initialContext: messages,
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      const parentId = sessionResult.data;

      // Act
      const fullFork = await forkable.fork({
        task: 'Full context',
        parentSessionId: parentId,
        contextDepth: 'full',
        label: 'fork-comp-full',
      });

      const recentFork = await forkable.fork({
        task: 'Recent context',
        parentSessionId: parentId,
        contextDepth: 'recent',
        recentCount: 10,
        label: 'fork-comp-recent',
      });

      const summaryFork = await forkable.fork({
        task: 'Summary context',
        parentSessionId: parentId,
        contextDepth: 'summary',
        label: 'fork-comp-summary',
      });

      // Assert
      expect(fullFork.contextMessageCount).toBe(messages.length);
      expect(recentFork.contextMessageCount).toBeLessThan(fullFork.contextMessageCount);
      expect(summaryFork.contextMessageCount).toBeLessThan(recentFork.contextMessageCount);
    });
  });

  describe('Fork with Task Execution', () => {
    it('should execute task with forked context', async () => {
      // Arrange
      const sessionResult = await compactionSession.createSession({
        label: 'parent-exec',
        agentId: 'test-agent-exec',
        initialContext: [
          { role: 'system', content: 'You are helpful' },
          { role: 'user', content: 'The color is blue' },
          { role: 'assistant', content: 'Got it, blue' },
        ],
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      const forkResult = await forkable.fork({
        task: 'What color was mentioned?',
        parentSessionId: sessionResult.data,
        contextDepth: 'full',
        label: 'fork-exec',
      });

      // Assert
      expect(forkResult.response).toBeDefined();
      expect(typeof forkResult.response).toBe('string');
    });
  });

  describe('Error Handling', () => {
    it('should handle invalid parent session ID', async () => {
      // Act & Assert
      await expect(
        forkable.fork({
          task: 'Test invalid parent',
          parentSessionId: 'invalid-session-id',
          label: 'fork-invalid',
        })
      ).rejects.toThrow();
    });

    it('should handle empty task', async () => {
      // Arrange
      const sessionResult = await compactionSession.createSession({
        label: 'parent-empty-task',
        agentId: 'test-agent-empty',
        initialContext: [{ role: 'system', content: 'System' }],
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act & Assert
      await expect(
        forkable.fork({
          task: '',
          parentSessionId: sessionResult.data,
          label: 'fork-empty-task',
        })
      ).rejects.toThrow();
    });
  });
});
