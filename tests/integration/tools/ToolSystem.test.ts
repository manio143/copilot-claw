/**
 * Tool System Integration Tests
 * 
 * Tests the complete tool system end-to-end:
 * - Registry → Invoker → Tool execution
 * - Real components (not just mocks)
 */

import { InMemoryToolRegistry } from '../../../src/tools/infrastructure/InMemoryToolRegistry.js';
import { ToolInvoker } from '../../../src/tools/application/ToolExecutor.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer.js';
import { IEventBus, DomainEvent } from '../../../src/core/interfaces/IEventBus.js';
import {
  MockAddTool,
  MockMultiplyTool,
  MockEchoTool,
  MockErrorTool,
} from '../../helpers/MockTools.js';

// Mock implementations
class MockLogger implements ILogger {
  debug(): void {}
  info(): void {}
  warn(): void {}
  error(): void {}
}

class MockTracer implements ITracer {
  async span<T>(_name: string, fn: (span: ISpan) => Promise<T>): Promise<T> {
    const mockSpan: ISpan = {
      setAttribute: () => {},
      addEvent: () => {},
      setStatus: () => {},
      end: () => {},
    };
    return fn(mockSpan);
  }

  async childSpan<T>(_name: string, fn: (span: ISpan) => Promise<T>): Promise<T> {
    return this.span(_name, fn);
  }
}

class MockEventBus implements IEventBus {
  async publish<T>(_event: DomainEvent<T>): Promise<void> {}
  subscribe(): void {}
  unsubscribe(): void {}
}

describe('Tool System Integration', () => {
  let registry: InMemoryToolRegistry;
  let invoker: ToolInvoker;
  let logger: MockLogger;
  let tracer: MockTracer;
  let eventBus: MockEventBus;

  beforeEach(() => {
    logger = new MockLogger();
    tracer = new MockTracer();
    eventBus = new MockEventBus();
    registry = new InMemoryToolRegistry(logger, eventBus);
    invoker = new ToolInvoker(registry, logger, tracer);
  });

  describe('full flow: register → invoke → verify', () => {
    it('should complete full tool lifecycle', async () => {
      // Step 1: Register tool
      const addTool = new MockAddTool();
      const registerResult = await registry.register(addTool);
      expect(registerResult.isSuccess()).toBe(true);

      // Step 2: Verify tool in registry
      const listResult = await registry.list();
      expect(listResult.getValue()).toHaveLength(1);
      expect(listResult.getValue()[0].name).toBe('add');

      // Step 3: Invoke tool
      const invokeResult = await invoker.invoke('add', { a: 10, b: 5 });
      expect(invokeResult.isSuccess()).toBe(true);

      // Step 4: Verify result
      const toolResult = invokeResult.getValue();
      expect(toolResult.isSuccess()).toBe(true);
      expect(toolResult.getData()).toEqual({ result: 15 });
    });

    it('should handle multiple tools in system', async () => {
      // Register multiple tools
      await registry.register(new MockAddTool());
      await registry.register(new MockMultiplyTool());
      await registry.register(new MockEchoTool());

      // Verify all registered
      const listResult = await registry.list();
      expect(listResult.getValue()).toHaveLength(3);

      // Invoke each tool
      const addResult = await invoker.invoke('add', { a: 2, b: 3 });
      expect(addResult.getValue().getData()).toEqual({ result: 5 });

      const multiplyResult = await invoker.invoke('multiply', { a: 4, b: 5 });
      expect(multiplyResult.getValue().getData()).toEqual({ result: 20 });

      const echoResult = await invoker.invoke('echo', { message: 'test' });
      expect(echoResult.getValue().getData()).toEqual({ message: 'test' });
    });

    it('should support tool unregistration and re-registration', async () => {
      // Register tool
      const addTool = new MockAddTool();
      await registry.register(addTool);

      // Invoke successfully
      let result = await invoker.invoke('add', { a: 1, b: 1 });
      expect(result.isSuccess()).toBe(true);

      // Unregister
      await registry.unregister('add');

      // Invocation should fail (tool not found)
      result = await invoker.invoke('add', { a: 1, b: 1 });
      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('not found');

      // Re-register
      await registry.register(new MockAddTool());

      // Invocation should work again
      result = await invoker.invoke('add', { a: 2, b: 2 });
      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().getData()).toEqual({ result: 4 });
    });
  });

  describe('error handling', () => {
    it('should handle tool not found error', async () => {
      const result = await invoker.invoke('nonexistent', { param: 'value' });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toBe("Tool 'nonexistent' not found");
    });

    it('should handle invalid parameters error', async () => {
      await registry.register(new MockAddTool());

      const result = await invoker.invoke('add', { a: 'not-a-number' });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Parameter validation failed');
    });

    it('should handle tool execution error', async () => {
      await registry.register(new MockErrorTool());

      const result = await invoker.invoke('error_tool', {});

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toBe('Tool execution failed');
    });

    it('should isolate errors between tool invocations', async () => {
      await registry.register(new MockAddTool());
      await registry.register(new MockErrorTool());

      // Error tool fails
      const errorResult = await invoker.invoke('error_tool', {});
      expect(errorResult.isFailure()).toBe(true);

      // Add tool still works
      const successResult = await invoker.invoke('add', { a: 5, b: 5 });
      expect(successResult.isSuccess()).toBe(true);
      expect(successResult.getValue().getData()).toEqual({ result: 10 });
    });
  });

  describe('concurrent operations', () => {
    it('should handle concurrent tool invocations', async () => {
      await registry.register(new MockAddTool());
      await registry.register(new MockMultiplyTool());

      // Invoke tools concurrently
      const results = await Promise.all([
        invoker.invoke('add', { a: 1, b: 2 }),
        invoker.invoke('multiply', { a: 3, b: 4 }),
        invoker.invoke('add', { a: 5, b: 6 }),
      ]);

      // All should succeed
      expect(results[0].isSuccess()).toBe(true);
      expect(results[1].isSuccess()).toBe(true);
      expect(results[2].isSuccess()).toBe(true);

      // Verify results
      expect(results[0].getValue().getData()).toEqual({ result: 3 });
      expect(results[1].getValue().getData()).toEqual({ result: 12 });
      expect(results[2].getValue().getData()).toEqual({ result: 11 });
    });

    it('should handle concurrent registration', async () => {
      // Register tools concurrently
      await Promise.all([
        registry.register(new MockAddTool()),
        registry.register(new MockMultiplyTool()),
        registry.register(new MockEchoTool()),
      ]);

      // All should be registered
      const listResult = await registry.list();
      expect(listResult.getValue()).toHaveLength(3);
    });
  });

  describe('registry isolation', () => {
    it('should maintain separate registries', async () => {
      const registry1 = new InMemoryToolRegistry(logger, eventBus);
      const registry2 = new InMemoryToolRegistry(logger, eventBus);

      // Register tool only in registry1
      await registry1.register(new MockAddTool());

      // Registry1 has the tool
      const list1 = await registry1.list();
      expect(list1.getValue()).toHaveLength(1);

      // Registry2 does not have the tool
      const list2 = await registry2.list();
      expect(list2.getValue()).toHaveLength(0);
    });
  });

  describe('complex scenarios', () => {
    it('should handle tool chain (using result from one tool as input to another)', async () => {
      await registry.register(new MockAddTool());
      await registry.register(new MockMultiplyTool());

      // Step 1: Add 5 + 3 = 8
      const addResult = await invoker.invoke('add', { a: 5, b: 3 });
      const sum = (addResult.getValue().getData() as any).result;

      // Step 2: Multiply 8 * 2 = 16
      const multiplyResult = await invoker.invoke('multiply', {
        a: sum,
        b: 2,
      });
      const product = (multiplyResult.getValue().getData() as any).result;

      expect(product).toBe(16);
    });

    it('should validate parameters before execution', async () => {
      let executionCount = 0;

      class SpyAddTool extends MockAddTool {
        async execute(parameters: unknown) {
          executionCount++;
          return super.execute(parameters);
        }
      }

      await registry.register(new SpyAddTool());

      // Invalid parameters should not execute tool
      await invoker.invoke('add', { a: 'invalid' });
      expect(executionCount).toBe(0);

      // Valid parameters should execute tool
      await invoker.invoke('add', { a: 1, b: 2 });
      expect(executionCount).toBe(1);
    });
  });

  describe('system robustness', () => {
    it('should recover from transient errors', async () => {
      await registry.register(new MockAddTool());

      // Successful invocation
      const result1 = await invoker.invoke('add', { a: 1, b: 1 });
      expect(result1.isSuccess()).toBe(true);

      // Failed invocation (invalid params)
      const result2 = await invoker.invoke('add', { a: 'invalid' });
      expect(result2.isFailure()).toBe(true);

      // System should still work
      const result3 = await invoker.invoke('add', { a: 2, b: 2 });
      expect(result3.isSuccess()).toBe(true);
      expect(result3.getValue().getData()).toEqual({ result: 4 });
    });

    it('should maintain consistent state after errors', async () => {
      await registry.register(new MockAddTool());

      // Cause multiple errors
      await invoker.invoke('nonexistent', {});
      await invoker.invoke('add', { invalid: 'params' });
      await invoker.invoke('add', { a: 'not-number' });

      // Registry should still have the tool
      const listResult = await registry.list();
      expect(listResult.getValue()).toHaveLength(1);

      // Tool should still work
      const result = await invoker.invoke('add', { a: 10, b: 20 });
      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().getData()).toEqual({ result: 30 });
    });
  });
});
