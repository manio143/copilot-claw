/**
 * Tests for InMemoryToolRegistry
 * 
 * Tests the tool registry implementation with mocked dependencies.
 */

import { InMemoryToolRegistry } from '../../../src/tools/infrastructure/InMemoryToolRegistry.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { IEventBus, DomainEvent } from '../../../src/core/interfaces/IEventBus.js';
import {
  MockAddTool,
  MockMultiplyTool,
  MockEchoTool,
} from '../../helpers/MockTools.js';
import { PluginId } from '../../../src/plugins/domain/value-objects/PluginId.js';

// Mock logger (silent)
class MockLogger implements ILogger {
  debug(): void {}
  info(): void {}
  warn(): void {}
  error(): void {}
}

// Mock event bus (captures events)
class MockEventBus implements IEventBus {
  private events: DomainEvent<unknown>[] = [];

  async publish<T>(event: DomainEvent<T>): Promise<void> {
    this.events.push(event as DomainEvent<unknown>);
  }

  subscribe(): void {}

  unsubscribe(): void {}

  getEvents(): DomainEvent<unknown>[] {
    return this.events;
  }

  getLastEvent(): DomainEvent<unknown> | undefined {
    return this.events[this.events.length - 1];
  }

  clearEvents(): void {
    this.events = [];
  }
}

describe('InMemoryToolRegistry', () => {
  let registry: InMemoryToolRegistry;
  let logger: MockLogger;
  let eventBus: MockEventBus;

  beforeEach(() => {
    logger = new MockLogger();
    eventBus = new MockEventBus();
    registry = new InMemoryToolRegistry(logger, eventBus);
  });

  describe('register', () => {
    it('should register tool successfully', async () => {
      const tool = new MockAddTool();

      const result = await registry.register(tool);

      expect(result.isSuccess()).toBe(true);

      // Verify tool is in registry
      const listResult = await registry.list();
      expect(listResult.getValue()).toHaveLength(1);
      expect(listResult.getValue()[0].name).toBe('add');

      // Verify event published
      expect(eventBus.getEvents()).toHaveLength(1);
      const event = eventBus.getLastEvent();
      expect(event?.eventName).toBe('tool.registered');
      expect((event?.payload as any).toolName).toBe('add');
    });

    it('should reject duplicate tool registration', async () => {
      const tool1 = new MockAddTool();
      const tool2 = new MockAddTool();

      // Register first tool
      const result1 = await registry.register(tool1);
      expect(result1.isSuccess()).toBe(true);

      // Try to register duplicate
      const result2 = await registry.register(tool2);

      expect(result2.isFailure()).toBe(true);
      expect(result2.getError().message).toBe("Tool 'add' already registered");

      // Verify only one tool in registry
      const listResult = await registry.list();
      expect(listResult.getValue()).toHaveLength(1);

      // Verify only one event published
      expect(eventBus.getEvents()).toHaveLength(1);
    });

    it('should register multiple different tools', async () => {
      const addTool = new MockAddTool();
      const multiplyTool = new MockMultiplyTool();
      const echoTool = new MockEchoTool();

      await registry.register(addTool);
      await registry.register(multiplyTool);
      await registry.register(echoTool);

      const listResult = await registry.list();
      const tools = listResult.getValue();

      expect(tools).toHaveLength(3);
      expect(tools.map((t) => t.name).sort()).toEqual([
        'add',
        'echo',
        'multiply',
      ]);

      // Verify three events published
      expect(eventBus.getEvents()).toHaveLength(3);
    });

    it('should handle tool registration from different plugins', async () => {
      const pluginA = PluginId.create('plugin-a');
      const pluginB = PluginId.create('plugin-b');

      const tool1 = new MockAddTool(pluginA);
      const tool2 = new MockMultiplyTool(pluginB);

      await registry.register(tool1);
      await registry.register(tool2);

      const listResult = await registry.list();
      expect(listResult.getValue()).toHaveLength(2);
    });
  });

  describe('unregister', () => {
    it('should unregister tool successfully', async () => {
      const tool = new MockAddTool();
      await registry.register(tool);

      eventBus.clearEvents();

      const result = await registry.unregister('add');

      expect(result.isSuccess()).toBe(true);

      // Verify tool removed from registry
      const listResult = await registry.list();
      expect(listResult.getValue()).toHaveLength(0);

      // Verify event published
      expect(eventBus.getEvents()).toHaveLength(1);
      const event = eventBus.getLastEvent();
      expect(event?.eventName).toBe('tool.unregistered');
      expect((event?.payload as any).toolName).toBe('add');
    });

    it('should fail when unregistering nonexistent tool', async () => {
      const result = await registry.unregister('nonexistent');

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toBe("Tool 'nonexistent' not found");

      // Verify no event published
      expect(eventBus.getEvents()).toHaveLength(0);
    });

    it('should allow re-registration after unregistration', async () => {
      const tool1 = new MockAddTool();
      await registry.register(tool1);
      await registry.unregister('add');

      const tool2 = new MockAddTool();
      const result = await registry.register(tool2);

      expect(result.isSuccess()).toBe(true);

      const listResult = await registry.list();
      expect(listResult.getValue()).toHaveLength(1);
    });
  });

  describe('get', () => {
    it('should get tool by name', async () => {
      const tool = new MockAddTool();
      await registry.register(tool);

      const result = await registry.get('add');

      expect(result.isSuccess()).toBe(true);
      const retrievedTool = result.getValue();
      expect(retrievedTool).not.toBeNull();
      expect(retrievedTool?.name).toBe('add');
      expect(retrievedTool?.description).toBe('Add two numbers together');
    });

    it('should return null for nonexistent tool', async () => {
      const result = await registry.get('nonexistent');

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toBeNull();
    });

    it('should return correct tool when multiple tools registered', async () => {
      await registry.register(new MockAddTool());
      await registry.register(new MockMultiplyTool());
      await registry.register(new MockEchoTool());

      const result = await registry.get('multiply');

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()?.name).toBe('multiply');
    });
  });

  describe('list', () => {
    it('should return empty array when no tools registered', async () => {
      const result = await registry.list();

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toEqual([]);
      expect(result.getValue()).toHaveLength(0);
    });

    it('should list all registered tools', async () => {
      await registry.register(new MockAddTool());
      await registry.register(new MockMultiplyTool());
      await registry.register(new MockEchoTool());

      const result = await registry.list();

      expect(result.isSuccess()).toBe(true);
      const tools = result.getValue();
      expect(tools).toHaveLength(3);
      expect(tools.map((t) => t.name).sort()).toEqual([
        'add',
        'echo',
        'multiply',
      ]);
    });

    it('should reflect changes after registration and unregistration', async () => {
      // Start with 2 tools
      await registry.register(new MockAddTool());
      await registry.register(new MockMultiplyTool());

      let result = await registry.list();
      expect(result.getValue()).toHaveLength(2);

      // Add one more
      await registry.register(new MockEchoTool());

      result = await registry.list();
      expect(result.getValue()).toHaveLength(3);

      // Remove one
      await registry.unregister('add');

      result = await registry.list();
      expect(result.getValue()).toHaveLength(2);
      expect(result.getValue().map((t) => t.name).sort()).toEqual([
        'echo',
        'multiply',
      ]);
    });
  });

  describe('listByPlugin', () => {
    it('should filter tools by plugin', async () => {
      const pluginA = PluginId.create('plugin-a');
      const pluginB = PluginId.create('plugin-b');

      await registry.register(new MockAddTool(pluginA));
      await registry.register(new MockMultiplyTool(pluginA));
      await registry.register(new MockEchoTool(pluginB));

      const result = await registry.listByPlugin(pluginA);

      expect(result.isSuccess()).toBe(true);
      const tools = result.getValue();
      expect(tools).toHaveLength(2);
      expect(tools.map((t) => t.name).sort()).toEqual(['add', 'multiply']);
    });

    it('should return empty array when plugin has no tools', async () => {
      const pluginA = PluginId.create('plugin-a');
      const pluginB = PluginId.create('plugin-b');

      await registry.register(new MockAddTool(pluginA));

      const result = await registry.listByPlugin(pluginB);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toEqual([]);
    });

    it('should return empty array when no tools registered', async () => {
      const pluginA = PluginId.create('plugin-a');

      const result = await registry.listByPlugin(pluginA);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toEqual([]);
    });

    it('should handle single-plugin scenario', async () => {
      const plugin = PluginId.create('test-plugin');

      await registry.register(new MockAddTool(plugin));
      await registry.register(new MockMultiplyTool(plugin));
      await registry.register(new MockEchoTool(plugin));

      const result = await registry.listByPlugin(plugin);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toHaveLength(3);
    });
  });

  describe('event publishing', () => {
    it('should publish correct event data on registration', async () => {
      const tool = new MockAddTool();

      await registry.register(tool);

      const event = eventBus.getLastEvent();
      expect(event?.eventName).toBe('tool.registered');
      expect(event?.occurredAt).toBeInstanceOf(Date);
      expect((event?.payload as any).toolName).toBe('add');
      expect((event?.payload as any).description).toBe(
        'Add two numbers together'
      );
      expect((event?.payload as any).pluginId).toBeDefined();
    });

    it('should publish correct event data on unregistration', async () => {
      await registry.register(new MockAddTool());

      eventBus.clearEvents();

      await registry.unregister('add');

      const event = eventBus.getLastEvent();
      expect(event?.eventName).toBe('tool.unregistered');
      expect((event?.payload as any).toolName).toBe('add');
    });
  });

  describe('isolation between tests', () => {
    it('should start with empty registry', async () => {
      const result = await registry.list();
      expect(result.getValue()).toHaveLength(0);
    });

    it('should not affect other tests', async () => {
      await registry.register(new MockAddTool());

      // Create new registry (simulating test isolation)
      const newRegistry = new InMemoryToolRegistry(logger, new MockEventBus());
      const result = await newRegistry.list();

      expect(result.getValue()).toHaveLength(0);
    });
  });
});
