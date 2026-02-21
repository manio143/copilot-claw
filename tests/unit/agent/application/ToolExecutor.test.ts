import 'reflect-metadata';
import { ToolExecutor } from '../../../../src/agent/application/ToolExecutor.js';
import { IToolRegistry } from '../../../../src/tools/domain/interfaces/IToolRegistry.js';
import { ITool } from '../../../../src/tools/domain/interfaces/ITool.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { ITracer } from '../../../../src/core/interfaces/ITracer.js';
import { IEventBus } from '../../../../src/core/interfaces/IEventBus.js';
import { Result } from '../../../../src/core/types/Result.js';
import { ToolResult } from '../../../../src/tools/domain/value-objects/ToolResult.js';
import { PluginId } from '../../../../src/plugins/domain/value-objects/PluginId.js';

describe('ToolExecutor', () => {
  let executor: ToolExecutor;
  let mockToolRegistry: jest.Mocked<IToolRegistry>;
  let mockLogger: jest.Mocked<ILogger>;
  let mockTracer: jest.Mocked<ITracer>;
  let mockEventBus: jest.Mocked<IEventBus>;
  
  beforeEach(() => {
    mockToolRegistry = {
      get: jest.fn(),
      list: jest.fn(),
      register: jest.fn(),
      unregister: jest.fn(),
      listByPlugin: jest.fn(),
    } as any;
    
    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as any;
    
    mockTracer = {
      span: jest.fn((name, fn) => fn({
        setAttribute: jest.fn(),
        addEvent: jest.fn(),
        setStatus: jest.fn(),
      })),
    } as any;
    
    mockEventBus = {
      publish: jest.fn().mockResolvedValue(undefined),
      subscribe: jest.fn(),
      unsubscribe: jest.fn(),
    } as any;
    
    executor = new ToolExecutor(
      mockToolRegistry,
      mockLogger,
      mockTracer,
      mockEventBus
    );
  });
  
  describe('execute', () => {
    it('should execute plugin tool successfully', async () => {
      const mockTool: ITool = {
        name: 'test-tool',
        description: 'Test tool',
        schema: { type: 'object', properties: {} },
        pluginId: PluginId.create('plugin-1'),
        execute: jest.fn().mockResolvedValue(
          Result.ok(ToolResult.success({ result: 'success' }))
        ),
      };
      
      jest.mocked(mockToolRegistry.get).mockResolvedValue(
        Result.ok(mockTool)
      );
      
      const result = await executor.execute('test-tool', { arg: 'value' });
      
      expect(result.isSuccess()).toBe(true);
      
      const execResult = result.getValue();
      expect(execResult.success).toBe(true);
      expect(execResult.output).toEqual({ result: 'success' });
      expect(execResult.durationMs).toBeGreaterThanOrEqual(0);
      
      // Check events emitted
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({ eventName: 'tool.before_execute' })
      );
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({ eventName: 'tool.executed' })
      );
    });
    
    it('should execute MCP tool successfully', async () => {
      const mockTool: ITool = {
        name: 'mcp:server.tool',
        description: 'MCP tool',
        schema: { type: 'object', properties: {} },
        pluginId: { toString: () => 'mcp:server' } as any,
        execute: jest.fn().mockResolvedValue(
          Result.ok(ToolResult.success({ data: 'mcp-result' }))
        ),
      };
      
      jest.mocked(mockToolRegistry.get).mockResolvedValue(
        Result.ok(mockTool)
      );
      
      const result = await executor.execute('mcp:server.tool', {});
      
      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().output).toEqual({ data: 'mcp-result' });
      
      // Verify source was detected as MCP
      const publishCalls = (mockEventBus.publish as jest.Mock).mock.calls;
      const executedEvent = publishCalls.find(
        (call) => call[0].eventName === 'tool.executed'
      );
      expect(executedEvent[0].payload.source).toBe('mcp');
    });
    
    it('should fail if tool not found', async () => {
      jest.mocked(mockToolRegistry.get).mockResolvedValue(
        Result.ok(null)
      );
      
      const result = await executor.execute('nonexistent', {});
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('TOOL_NOT_FOUND');
    });
    
    it('should handle tool execution error', async () => {
      const mockTool: ITool = {
        name: 'failing-tool',
        description: 'Failing tool',
        schema: { type: 'object', properties: {} },
        pluginId: PluginId.create('plugin-1'),
        execute: jest.fn().mockResolvedValue(
          Result.fail(new Error('Tool failed'))
        ),
      };
      
      jest.mocked(mockToolRegistry.get).mockResolvedValue(
        Result.ok(mockTool)
      );
      
      const result = await executor.execute('failing-tool', {});
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('TOOL_EXECUTION_ERROR');
      
      // Check failure event emitted
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({ eventName: 'tool.execute_failed' })
      );
    });
    
    it('should handle tool returning error result', async () => {
      const mockTool: ITool = {
        name: 'error-tool',
        description: 'Error tool',
        schema: { type: 'object', properties: {} },
        pluginId: PluginId.create('plugin-1'),
        execute: jest.fn().mockResolvedValue(
          Result.ok(ToolResult.error(new Error('Internal error')))
        ),
      };
      
      jest.mocked(mockToolRegistry.get).mockResolvedValue(
        Result.ok(mockTool)
      );
      
      const result = await executor.execute('error-tool', {});
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('TOOL_EXECUTION_ERROR');
      expect(result.getError().message).toContain('Internal error');
    });
    
    it('should track execution duration', async () => {
      const mockTool: ITool = {
        name: 'slow-tool',
        description: 'Slow tool',
        schema: { type: 'object', properties: {} },
        pluginId: PluginId.create('plugin-1'),
        execute: jest.fn().mockImplementation(async () => {
          await new Promise((resolve) => setTimeout(resolve, 100));
          return Result.ok(ToolResult.success({ done: true }));
        }),
      };
      
      jest.mocked(mockToolRegistry.get).mockResolvedValue(
        Result.ok(mockTool)
      );
      
      const result = await executor.execute('slow-tool', {});
      
      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().durationMs).toBeGreaterThanOrEqual(100);
    });

    it('should handle tool throwing exception', async () => {
      const mockTool: ITool = {
        name: 'exception-tool',
        description: 'Exception tool',
        schema: { type: 'object', properties: {} },
        pluginId: PluginId.create('plugin-1'),
        execute: jest.fn().mockRejectedValue(new Error('Unexpected error')),
      };
      
      jest.mocked(mockToolRegistry.get).mockResolvedValue(
        Result.ok(mockTool)
      );
      
      const result = await executor.execute('exception-tool', {});
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('TOOL_EXECUTION_ERROR');
      expect(result.getError().message).toContain('Unexpected error');
    });
  });
  
  describe('hasTool', () => {
    it('should return true if tool exists', async () => {
      const mockTool: ITool = {
        name: 'test-tool',
        description: 'Test tool',
        schema: { type: 'object', properties: {} },
        pluginId: PluginId.create('plugin-1'),
        execute: jest.fn(),
      };
      
      jest.mocked(mockToolRegistry.get).mockResolvedValue(
        Result.ok(mockTool)
      );
      
      const exists = await executor.hasTool('test-tool');
      expect(exists).toBe(true);
      expect(mockToolRegistry.get).toHaveBeenCalledWith('test-tool');
    });

    it('should return false if tool does not exist', async () => {
      jest.mocked(mockToolRegistry.get).mockResolvedValue(
        Result.ok(null)
      );
      
      const exists = await executor.hasTool('nonexistent');
      expect(exists).toBe(false);
    });

    it('should return false on registry error', async () => {
      jest.mocked(mockToolRegistry.get).mockResolvedValue(
        Result.fail(new Error('Registry error'))
      );
      
      const exists = await executor.hasTool('error-tool');
      expect(exists).toBe(false);
      expect(mockLogger.warn).toHaveBeenCalled();
    });
  });
  
  describe('getAvailableTools', () => {
    it('should return list of tool names', async () => {
      const mockTools: ITool[] = [
        {
          name: 'tool1',
          description: 'Tool 1',
          schema: { type: 'object', properties: {} },
          pluginId: PluginId.create('plugin-1'),
          execute: jest.fn(),
        },
        {
          name: 'tool2',
          description: 'Tool 2',
          schema: { type: 'object', properties: {} },
          pluginId: PluginId.create('plugin-2'),
          execute: jest.fn(),
        },
      ];
      
      jest.mocked(mockToolRegistry.list).mockResolvedValue(
        Result.ok(mockTools)
      );
      
      const tools = await executor.getAvailableTools();
      
      expect(tools).toEqual(['tool1', 'tool2']);
    });

    it('should return empty array on registry error', async () => {
      jest.mocked(mockToolRegistry.list).mockResolvedValue(
        Result.fail(new Error('Registry error'))
      );
      
      const tools = await executor.getAvailableTools();
      
      expect(tools).toEqual([]);
      expect(mockLogger.error).toHaveBeenCalled();
    });
  });
});
