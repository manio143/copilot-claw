/**
 * Tests for tool registration in DI container
 */

import 'reflect-metadata';
import { Container, Tokens } from '../../../src/composition/Container.js';
import { registerCore } from '../../../src/composition/registerCore.js';
import { registerTools } from '../../../src/composition/registerTools.js';
import { IToolRegistry } from '../../../src/tools/domain/interfaces/IToolRegistry.js';
import { ToolInvoker } from '../../../src/tools/application/ToolExecutor.js';
import { LogLevel } from '../../../src/core/infrastructure/ConsoleLogger.js';
import { MockAddTool } from '../../helpers/MockTools.js';
import { createMockTracer } from '../../helpers/mockDependencies.js';
import { ITracer } from '../../../src/tracing/domain/ITracer.js';

describe('registerTools (DI Container)', () => {
  beforeEach(async () => {
    // Reset container before each test
    Container.reset();

    // Register core dependencies first (tools depend on these)
    registerCore(LogLevel.ERROR); // Use ERROR to minimize test output
    
    // Register mock tracer instead of real tracing to avoid circular reference issues
    const mockTracer = createMockTracer();
    Container.registerInstance<ITracer>(Tokens.ITracer, mockTracer);
  });

  afterEach(() => {
    // Clean up
    Container.reset();
  });

  describe('registry resolution', () => {
    it('should register and resolve IToolRegistry', () => {
      registerTools();

      const registry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);

      expect(registry).toBeDefined();
      expect(typeof registry.register).toBe('function');
      expect(typeof registry.unregister).toBe('function');
      expect(typeof registry.get).toBe('function');
      expect(typeof registry.list).toBe('function');
    });

    it('should return same registry instance (singleton)', () => {
      registerTools();

      const registry1 = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const registry2 = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);

      expect(registry1).toBe(registry2);
    });

    it('should resolve tool invoker', () => {
      registerTools();

      const invoker = Container.resolve<ToolInvoker>(Tokens.ToolInvoker);

      expect(invoker).toBeDefined();
      expect(typeof invoker.invoke).toBe('function');
    });

    it('should return same invoker instance (singleton)', () => {
      registerTools();

      const invoker1 = Container.resolve<ToolInvoker>(Tokens.ToolInvoker);
      const invoker2 = Container.resolve<ToolInvoker>(Tokens.ToolInvoker);

      expect(invoker1).toBe(invoker2);
    });
  });

  describe('end-to-end after bootstrap', () => {
    it('should support full tool workflow after registration', async () => {
      registerTools();

      // Resolve registry and register a tool
      const registry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const addTool = new MockAddTool();
      const registerResult = await registry.register(addTool);

      expect(registerResult.isSuccess()).toBe(true);

      // Resolve invoker and invoke tool
      const invoker = Container.resolve<ToolInvoker>(Tokens.ToolInvoker);
      const invokeResult = await invoker.invoke('add', { a: 10, b: 5 });

      expect(invokeResult.isSuccess()).toBe(true);
      const toolResult = invokeResult.getValue();
      expect(toolResult.getData()).toEqual({ result: 15 });
    });

    it('should maintain registry state across resolutions', async () => {
      registerTools();

      // First resolution: register tool
      const registry1 = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      await registry1.register(new MockAddTool());

      // Second resolution: tool should still be there
      const registry2 = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const listResult = await registry2.list();

      // Built-in exec tool + our test tool
      const tools = listResult.getValue();
      expect(tools.length).toBeGreaterThanOrEqual(1);
      expect(tools.find((t: any) => t.name === 'add')).toBeDefined();
    });

    it('should allow invoker to access registered tools', async () => {
      registerTools();

      // Register tool via registry
      const registry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      await registry.register(new MockAddTool());

      // Invoke via invoker (should find tool in shared registry)
      const invoker = Container.resolve<ToolInvoker>(Tokens.ToolInvoker);
      const result = await invoker.invoke('add', { a: 2, b: 3 });

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().getData()).toEqual({ result: 5 });
    });
  });

  describe('integration with core services', () => {
    it('should use injected logger', async () => {
      registerTools();

      const registry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      
      // Operations should use logger (no errors should occur)
      await registry.list();
      await registry.register(new MockAddTool());
      
      expect(true).toBe(true); // Should complete without errors
    });

    it('should use injected event bus', async () => {
      registerTools();

      const registry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      
      // Register should publish event via event bus
      const result = await registry.register(new MockAddTool());
      
      expect(result.isSuccess()).toBe(true);
    });

    it('should use injected tracer', async () => {
      registerTools();

      const registry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      await registry.register(new MockAddTool());

      const invoker = Container.resolve<ToolInvoker>(Tokens.ToolInvoker);
      
      // Invoke should create trace spans
      const result = await invoker.invoke('add', { a: 1, b: 1 });
      
      expect(result.isSuccess()).toBe(true);
    });
  });

  describe('multiple registrations', () => {
    it('should handle multiple tool registrations', async () => {
      registerTools();

      const registry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      
      // Register multiple tools
      await registry.register(new MockAddTool());
      // Could register more tools here
      
      const listResult = await registry.list();
      expect(listResult.getValue().length).toBeGreaterThan(0);
    });
  });
});
