/**
 * Integration tests for ToolInvoker
 * 
 * Tests the full tool invocation flow with mocked dependencies.
 */

import { ToolInvoker } from '../../../src/tools/application/ToolExecutor.js';
import { IToolRegistry } from '../../../src/tools/domain/interfaces/IToolRegistry.js';
import { ITool } from '../../../src/tools/domain/interfaces/ITool.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer.js';
import { Result } from '../../../src/core/types/Result.js';
import {
  MockAddTool,
  MockEchoTool,
  MockErrorTool,
} from '../../helpers/MockTools.js';

// Mock logger (silent)
class MockLogger implements ILogger {
  debug(): void {}
  info(): void {}
  warn(): void {}
  error(): void {}
}

// Mock tracer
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

// Mock registry
class MockToolRegistry implements IToolRegistry {
  private tools = new Map<string, ITool>();

  async register(tool: ITool): Promise<Result<void, Error>> {
    this.tools.set(tool.name, tool);
    return Result.ok(undefined);
  }

  async unregister(toolName: string): Promise<Result<void, Error>> {
    this.tools.delete(toolName);
    return Result.ok(undefined);
  }

  async get(toolName: string): Promise<Result<ITool | null, Error>> {
    const tool = this.tools.get(toolName);
    return Result.ok(tool || null);
  }

  async list(): Promise<Result<ITool[], Error>> {
    return Result.ok(Array.from(this.tools.values()));
  }

  async listByPlugin(): Promise<Result<ITool[], Error>> {
    return Result.ok([]);
  }
}

describe('ToolInvoker', () => {
  let invoker: ToolInvoker;
  let registry: MockToolRegistry;
  let logger: MockLogger;
  let tracer: MockTracer;

  beforeEach(() => {
    registry = new MockToolRegistry();
    logger = new MockLogger();
    tracer = new MockTracer();
    invoker = new ToolInvoker(registry, logger, tracer);
  });

  describe('successful invocation', () => {
    it('should invoke tool successfully', async () => {
      const addTool = new MockAddTool();
      await registry.register(addTool);

      const result = await invoker.invoke('add', { a: 5, b: 3 });

      expect(result.isSuccess()).toBe(true);
      const toolResult = result.getValue();
      expect(toolResult.isSuccess()).toBe(true);
      expect(toolResult.getData()).toEqual({ result: 8 });
    });

    it('should invoke tool with complex parameters', async () => {
      const echoTool = new MockEchoTool();
      await registry.register(echoTool);

      const complexParams = {
        nested: { data: 'test', count: 5 },
        tags: ['a', 'b'],
        flag: true,
      };

      const result = await invoker.invoke('echo', complexParams);

      expect(result.isSuccess()).toBe(true);
      const toolResult = result.getValue();
      expect(toolResult.getData()).toEqual(complexParams);
    });

    it('should invoke tool with empty parameters', async () => {
      const echoTool = new MockEchoTool();
      await registry.register(echoTool);

      const result = await invoker.invoke('echo', {});

      expect(result.isSuccess()).toBe(true);
      const toolResult = result.getValue();
      expect(toolResult.getData()).toEqual({});
    });
  });

  describe('tool not found', () => {
    it('should fail when tool not found', async () => {
      const result = await invoker.invoke('nonexistent', {});

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toBe("Tool 'nonexistent' not found");
    });

    it('should fail gracefully with descriptive error', async () => {
      const result = await invoker.invoke('missing_tool', { param: 'value' });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('not found');
    });
  });

  describe('parameter validation', () => {
    it('should fail when parameters invalid', async () => {
      const addTool = new MockAddTool();
      await registry.register(addTool);

      // Missing required parameter 'b'
      const result = await invoker.invoke('add', { a: 5 });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Parameter validation failed');
      expect(result.getError().message).toContain('must have required property');
    });

    it('should fail when parameter type is wrong', async () => {
      const addTool = new MockAddTool();
      await registry.register(addTool);

      // Wrong type: 'a' should be number, not string
      const result = await invoker.invoke('add', { a: 'invalid', b: 3 });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Parameter validation failed');
      expect(result.getError().message).toContain('must be number');
    });

    it('should fail with multiple validation errors', async () => {
      const addTool = new MockAddTool();
      await registry.register(addTool);

      // Both parameters wrong type
      const result = await invoker.invoke('add', { a: 'x', b: 'y' });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Parameter validation failed');
    });

    it('should not invoke tool when validation fails', async () => {
      let toolExecuted = false;

      class SpyTool extends MockAddTool {
        async execute(parameters: unknown) {
          toolExecuted = true;
          return super.execute(parameters);
        }
      }

      const spyTool = new SpyTool();
      await registry.register(spyTool);

      // Invalid parameters
      await invoker.invoke('add', { a: 'invalid' });

      // Tool should not have been executed
      expect(toolExecuted).toBe(false);
    });
  });

  describe('tool execution errors', () => {
    it('should propagate tool execution error', async () => {
      const errorTool = new MockErrorTool();
      await registry.register(errorTool);

      const result = await invoker.invoke('error_tool', {});

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toBe('Tool execution failed');
    });

    it('should handle tool returning error result', async () => {
      const errorTool = new MockErrorTool();
      await registry.register(errorTool);

      const result = await invoker.invoke('error_tool', {});

      expect(result.isFailure()).toBe(true);
    });
  });

  describe('multiple invocations', () => {
    it('should handle multiple sequential invocations', async () => {
      const addTool = new MockAddTool();
      await registry.register(addTool);

      const result1 = await invoker.invoke('add', { a: 1, b: 2 });
      const result2 = await invoker.invoke('add', { a: 5, b: 10 });
      const result3 = await invoker.invoke('add', { a: 100, b: 200 });

      expect(result1.getValue().getData()).toEqual({ result: 3 });
      expect(result2.getValue().getData()).toEqual({ result: 15 });
      expect(result3.getValue().getData()).toEqual({ result: 300 });
    });

    it('should handle invocations of different tools', async () => {
      await registry.register(new MockAddTool());
      await registry.register(new MockEchoTool());

      const addResult = await invoker.invoke('add', { a: 10, b: 5 });
      const echoResult = await invoker.invoke('echo', { message: 'hello' });

      expect(addResult.getValue().getData()).toEqual({ result: 15 });
      expect(echoResult.getValue().getData()).toEqual({ message: 'hello' });
    });

    it('should not affect subsequent invocations if one fails', async () => {
      await registry.register(new MockAddTool());
      await registry.register(new MockErrorTool());

      const errorResult = await invoker.invoke('error_tool', {});
      const successResult = await invoker.invoke('add', { a: 1, b: 1 });

      expect(errorResult.isFailure()).toBe(true);
      expect(successResult.isSuccess()).toBe(true);
      expect(successResult.getValue().getData()).toEqual({ result: 2 });
    });
  });

  describe('edge cases', () => {
    it('should handle tool with no required parameters', async () => {
      const echoTool = new MockEchoTool();
      await registry.register(echoTool);

      const result = await invoker.invoke('echo', {});

      expect(result.isSuccess()).toBe(true);
    });

    it('should handle null parameters object', async () => {
      const echoTool = new MockEchoTool();
      await registry.register(echoTool);

      const result = await invoker.invoke('echo', null);

      // Should fail validation (parameters must be object)
      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Parameter validation failed');
    });

    it('should handle undefined parameters', async () => {
      const echoTool = new MockEchoTool();
      await registry.register(echoTool);

      const result = await invoker.invoke('echo', undefined);

      // Should fail validation
      expect(result.isFailure()).toBe(true);
    });

    it('should handle array parameters (invalid for tool schema)', async () => {
      const addTool = new MockAddTool();
      await registry.register(addTool);

      const result = await invoker.invoke('add', [1, 2, 3]);

      // Should fail validation (parameters must be object)
      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Parameter validation failed');
    });

    it('should handle string parameters (invalid for tool schema)', async () => {
      const addTool = new MockAddTool();
      await registry.register(addTool);

      const result = await invoker.invoke('add', 'not an object');

      // Should fail validation
      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Parameter validation failed');
    });
  });

  describe('registry errors', () => {
    it('should handle registry returning error', async () => {
      // Create registry that returns error on get
      class FailingRegistry extends MockToolRegistry {
        async get(): Promise<Result<ITool | null, Error>> {
          return Result.fail(new Error('Registry error'));
        }
      }

      const failingRegistry = new FailingRegistry();
      const failingInvoker = new ToolInvoker(failingRegistry, logger, tracer);

      const result = await failingInvoker.invoke('add', { a: 1, b: 2 });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toBe('Registry error');
    });
  });
});
