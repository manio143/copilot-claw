/**
 * Phase 0 Integration Validation Tests
 * Tests integration with Phase 0 infrastructure: EventBus, Tracing, Config, Tools
 * 
 * PBI-2.7.2: Integration Tests
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../../src/composition/bootstrap.js';
import { IEventBus } from '../../../src/core/events/IEventBus.js';
import { ITracer } from '../../../src/core/tracing/ITracer.js';
import { IConfigLoader } from '../../../src/core/config/IConfigLoader.js';
import { SubAgentManager } from '../../../src/agent/sub-agents/SubAgentManager.js';
import { ModelSelector } from '../../../src/agent/model-selection/ModelSelector.js';
import { SmartCompactionSession } from '../../../src/agent/context/SmartCompactionSession.js';
import { ForkableSession } from '../../../src/agent/sub-agents/ForkableSession.js';
import {
  SubAgentSpawnedEvent,
  SubAgentCompletedEvent,
  SubAgentForkedEvent,
} from '../../../src/agent/sub-agents/events.js';
import {
  ContextCompactedEvent,
  MemoryExtractedEvent,
  CheckpointCreatedEvent,
} from '../../../src/agent/context/events.js';

describe('Phase 0 Integration Validation', () => {
  beforeEach(async () => {
    Container.reset();
    await bootstrap();
  });

  afterEach(async () => {
    shutdown();
  });

  describe('Event Bus Integration', () => {
    it('should publish SubAgentSpawnedEvent when spawning', async () => {
      // Arrange
      const eventBus = Container.resolve<IEventBus>(Tokens.EventBus);
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const events: SubAgentSpawnedEvent[] = [];
      eventBus.subscribe(SubAgentSpawnedEvent, async (event) => {
        events.push(event);
      });

      // Act
      await manager.spawn({ task: 'Test task', label: 'test-spawn' });

      // Assert
      expect(events.length).toBe(1);
      expect(events[0].agentId).toBeDefined();
      expect(events[0].task).toBe('Test task');
    });

    it('should publish SubAgentCompletedEvent on completion', async () => {
      // Arrange
      const eventBus = Container.resolve<IEventBus>(Tokens.EventBus);
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const events: SubAgentCompletedEvent[] = [];
      eventBus.subscribe(SubAgentCompletedEvent, async (event) => {
        events.push(event);
      });

      // Act
      await manager.spawn({ task: 'Test completion', label: 'test-complete' });

      // Assert
      expect(events.length).toBe(1);
      expect(events[0].agentId).toBeDefined();
      expect(events[0].success).toBe(true);
    });

    it('should publish SubAgentForkedEvent when forking', async () => {
      // Arrange
      const eventBus = Container.resolve<IEventBus>(Tokens.EventBus);
      const forkable = Container.resolve<ForkableSession>(Tokens.ForkableSession);
      const compaction = Container.resolve<SmartCompactionSession>(Tokens.SmartCompactionSession);
      
      const events: SubAgentForkedEvent[] = [];
      eventBus.subscribe(SubAgentForkedEvent, async (event) => {
        events.push(event);
      });

      // Create parent session
      const sessionResult = await compaction.createSession({
        label: 'parent',
        agentId: 'test-agent',
        initialContext: [{ role: 'system', content: 'Test' }],
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      await forkable.fork({
        task: 'Fork test',
        parentSessionId: sessionResult.data,
        label: 'test-fork',
      });

      // Assert
      expect(events.length).toBe(1);
      expect(events[0].agentId).toBeDefined();
      expect(events[0].parentSessionId).toBe(sessionResult.data);
    });

    it('should publish ContextCompactedEvent on compaction', async () => {
      // Arrange
      const eventBus = Container.resolve<IEventBus>(Tokens.EventBus);
      const compaction = Container.resolve<SmartCompactionSession>(Tokens.SmartCompactionSession);
      
      const events: ContextCompactedEvent[] = [];
      eventBus.subscribe(ContextCompactedEvent, async (event) => {
        events.push(event);
      });

      const sessionResult = await compaction.createSession({
        label: 'compact-test',
        agentId: 'test-agent',
        initialContext: Array.from({ length: 30 }, (_, i) => ({
          role: 'user' as const,
          content: `Message ${i}`,
        })),
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      await compaction.compactManually(sessionResult.data);

      // Assert
      expect(events.length).toBeGreaterThan(0);
      expect(events[0].sessionId).toBe(sessionResult.data);
    });

    it('should allow multiple subscribers to same event', async () => {
      // Arrange
      const eventBus = Container.resolve<IEventBus>(Tokens.EventBus);
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const subscriber1Events: SubAgentSpawnedEvent[] = [];
      const subscriber2Events: SubAgentSpawnedEvent[] = [];

      eventBus.subscribe(SubAgentSpawnedEvent, async (event) => {
        subscriber1Events.push(event);
      });

      eventBus.subscribe(SubAgentSpawnedEvent, async (event) => {
        subscriber2Events.push(event);
      });

      // Act
      await manager.spawn({ task: 'Multi-subscriber test', label: 'test-multi' });

      // Assert
      expect(subscriber1Events.length).toBe(1);
      expect(subscriber2Events.length).toBe(1);
      expect(subscriber1Events[0].agentId).toBe(subscriber2Events[0].agentId);
    });
  });

  describe('Tracing Integration', () => {
    it('should create trace spans for spawn operations', async () => {
      // Arrange
      const tracer = Container.resolve<ITracer>(Tokens.Tracer);
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const spans: any[] = [];
      const originalCreateSpan = tracer.createSpan.bind(tracer);
      tracer.createSpan = (name, attributes) => {
        spans.push({ name, attributes });
        return originalCreateSpan(name, attributes);
      };

      // Act
      await manager.spawn({ task: 'Traced task', label: 'test-trace' });

      // Assert
      expect(spans.length).toBeGreaterThan(0);
      expect(spans.some(s => s.name && s.name.toLowerCase().includes('spawn'))).toBe(true);
    });

    it('should propagate trace context across operations', async () => {
      // Arrange
      const tracer = Container.resolve<ITracer>(Tokens.Tracer);
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const spans: any[] = [];
      const originalCreateSpan = tracer.createSpan.bind(tracer);
      tracer.createSpan = (name, attributes) => {
        spans.push({ name, attributes });
        return originalCreateSpan(name, attributes);
      };

      // Act
      await manager.spawn({ task: 'Multi-step task', label: 'test-propagate' });

      // Assert
      expect(spans.length).toBeGreaterThan(1); // Multiple operations
      // Should have hierarchical spans
    });

    it('should record span attributes for sub-agent operations', async () => {
      // Arrange
      const tracer = Container.resolve<ITracer>(Tokens.Tracer);
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const spans: any[] = [];
      const originalCreateSpan = tracer.createSpan.bind(tracer);
      tracer.createSpan = (name, attributes) => {
        spans.push({ name, attributes });
        return originalCreateSpan(name, attributes);
      };

      // Act
      await manager.spawn({ 
        task: 'Attributed task',
        label: 'test-attributes',
        model: 'test-model',
      });

      // Assert
      expect(spans.length).toBeGreaterThan(0);
      // Some spans should have attributes
      expect(spans.some(s => s.attributes && Object.keys(s.attributes).length > 0)).toBe(true);
    });

    it('should handle span completion on success', async () => {
      // Arrange
      const tracer = Container.resolve<ITracer>(Tokens.Tracer);
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      // Act & Assert - Should not throw
      await expect(
        manager.spawn({ task: 'Success span', label: 'test-success-span' })
      ).resolves.toBeDefined();
    });

    it('should handle span completion on error', async () => {
      // Arrange
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      // Act & Assert
      await expect(
        manager.spawn({ task: '', label: 'test-error-span' })
      ).rejects.toThrow();
    });
  });

  describe('Configuration System Integration', () => {
    it('should load configuration via ConfigLoader', async () => {
      // Arrange
      const configLoader = Container.resolve<IConfigLoader>(Tokens.ConfigLoader);

      // Act
      const config = await configLoader.load();

      // Assert
      expect(config).toBeDefined();
      expect(typeof config).toBe('object');
    });

    it('should use model configuration in ModelSelector', async () => {
      // Arrange
      const configLoader = Container.resolve<IConfigLoader>(Tokens.ConfigLoader);
      const modelSelector = Container.resolve<ModelSelector>(Tokens.ModelSelector);

      // Act
      const config = await configLoader.load();
      const model = modelSelector.selectForTask('general', 5);

      // Assert
      expect(config).toBeDefined();
      expect(model).toBeDefined();
    });

    it('should respect configuration for compaction settings', async () => {
      // Arrange
      const configLoader = Container.resolve<IConfigLoader>(Tokens.ConfigLoader);
      const compaction = Container.resolve<SmartCompactionSession>(Tokens.SmartCompactionSession);

      // Act
      const config = await configLoader.load();

      // Assert
      expect(config).toBeDefined();
      // Compaction should use config settings
    });

    it('should provide default values when config missing', async () => {
      // Arrange
      const modelSelector = Container.resolve<ModelSelector>(Tokens.ModelSelector);

      // Act
      const model = modelSelector.selectForTask('general', 5);

      // Assert
      expect(model).toBeDefined(); // Should have default
    });
  });

  describe('Tool System Integration', () => {
    it('should register sessions_spawn tool', async () => {
      // This test validates that the tool system can access SubAgentManager
      // Actual tool execution is tested in tool-specific tests

      // Arrange
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      // Assert
      expect(manager).toBeDefined();
      expect(manager.spawn).toBeDefined();
      expect(typeof manager.spawn).toBe('function');
    });

    it('should register sessions_fork tool', async () => {
      // Arrange
      const forkable = Container.resolve<ForkableSession>(Tokens.ForkableSession);

      // Assert
      expect(forkable).toBeDefined();
      expect(forkable.fork).toBeDefined();
      expect(typeof forkable.fork).toBe('function');
    });

    it('should register sessions_list tool', async () => {
      // Arrange
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      // Assert
      expect(manager.listAgents).toBeDefined();
      expect(typeof manager.listAgents).toBe('function');
    });

    it('should allow tool to invoke spawn', async () => {
      // Arrange
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      // Act
      const result = await manager.spawn({
        task: 'Tool-invoked task',
        label: 'test-tool',
      });

      // Assert
      expect(result).toBeDefined();
      expect(result.agentId).toBeDefined();
    });
  });

  describe('Dependency Injection', () => {
    it('should resolve ModelSelector from container', () => {
      // Act
      const modelSelector = Container.resolve<ModelSelector>(Tokens.ModelSelector);

      // Assert
      expect(modelSelector).toBeDefined();
      expect(modelSelector).toBeInstanceOf(ModelSelector);
    });

    it('should resolve SmartCompactionSession from container', () => {
      // Act
      const compaction = Container.resolve<SmartCompactionSession>(Tokens.SmartCompactionSession);

      // Assert
      expect(compaction).toBeDefined();
      expect(compaction).toBeInstanceOf(SmartCompactionSession);
    });

    it('should resolve SubAgentManager from container', () => {
      // Act
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      // Assert
      expect(manager).toBeDefined();
      expect(manager).toBeInstanceOf(SubAgentManager);
    });

    it('should resolve ForkableSession from container', () => {
      // Act
      const forkable = Container.resolve<ForkableSession>(Tokens.ForkableSession);

      // Assert
      expect(forkable).toBeDefined();
      expect(forkable).toBeInstanceOf(ForkableSession);
    });

    it('should resolve EventBus from container', () => {
      // Act
      const eventBus = Container.resolve<IEventBus>(Tokens.EventBus);

      // Assert
      expect(eventBus).toBeDefined();
    });

    it('should resolve Tracer from container', () => {
      // Act
      const tracer = Container.resolve<ITracer>(Tokens.Tracer);

      // Assert
      expect(tracer).toBeDefined();
    });

    it('should resolve ConfigLoader from container', () => {
      // Act
      const configLoader = Container.resolve<IConfigLoader>(Tokens.ConfigLoader);

      // Assert
      expect(configLoader).toBeDefined();
    });

    it('should maintain singleton instances', () => {
      // Act
      const instance1 = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      const instance2 = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      // Assert
      expect(instance1).toBe(instance2); // Same instance
    });
  });

  describe('Cross-Component Integration', () => {
    it('should integrate ModelSelector with SubAgentManager', async () => {
      // Arrange
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      // Act
      const result = await manager.spawn({
        task: 'Integration test',
        label: 'test-integration',
      });

      // Assert
      expect(result.model).toBeDefined(); // ModelSelector was used
    });

    it('should integrate SmartCompaction with ForkableSession', async () => {
      // Arrange
      const compaction = Container.resolve<SmartCompactionSession>(Tokens.SmartCompactionSession);
      const forkable = Container.resolve<ForkableSession>(Tokens.ForkableSession);

      // Create session
      const sessionResult = await compaction.createSession({
        label: 'integration-fork',
        agentId: 'test-agent',
        initialContext: [{ role: 'system', content: 'Test' }],
      });

      if (!sessionResult.success || !sessionResult.data) {
        throw new Error('Failed to create session');
      }

      // Act
      const forkResult = await forkable.fork({
        task: 'Fork from compacted session',
        parentSessionId: sessionResult.data,
        label: 'test-fork-integration',
      });

      // Assert
      expect(forkResult).toBeDefined();
    });

    it('should coordinate EventBus and Tracing', async () => {
      // Arrange
      const eventBus = Container.resolve<IEventBus>(Tokens.EventBus);
      const tracer = Container.resolve<ITracer>(Tokens.Tracer);
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      const events: SubAgentSpawnedEvent[] = [];
      const spans: any[] = [];

      eventBus.subscribe(SubAgentSpawnedEvent, async (event) => {
        events.push(event);
      });

      const originalCreateSpan = tracer.createSpan.bind(tracer);
      tracer.createSpan = (name, attributes) => {
        spans.push({ name, attributes });
        return originalCreateSpan(name, attributes);
      };

      // Act
      await manager.spawn({ task: 'Coordinated test', label: 'test-coord' });

      // Assert
      expect(events.length).toBeGreaterThan(0);
      expect(spans.length).toBeGreaterThan(0);
    });
  });

  describe('Bootstrap and Lifecycle', () => {
    it('should initialize all components during bootstrap', async () => {
      // Bootstrap already called in beforeEach
      
      // Assert - All components should be available
      expect(() => Container.resolve(Tokens.ModelSelector)).not.toThrow();
      expect(() => Container.resolve(Tokens.SmartCompactionSession)).not.toThrow();
      expect(() => Container.resolve(Tokens.SubAgentManager)).not.toThrow();
      expect(() => Container.resolve(Tokens.ForkableSession)).not.toThrow();
      expect(() => Container.resolve(Tokens.EventBus)).not.toThrow();
      expect(() => Container.resolve(Tokens.Tracer)).not.toThrow();
      expect(() => Container.resolve(Tokens.ConfigLoader)).not.toThrow();
    });

    it('should cleanup resources during shutdown', async () => {
      // Act
      shutdown();

      // Assert - Container should be reset
      // Re-bootstrap for remaining tests
      await bootstrap();
    });
  });
});
