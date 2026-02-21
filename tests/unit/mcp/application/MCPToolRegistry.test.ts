import { MCPToolRegistry } from '../../../../src/mcp/application/MCPToolRegistry.js';
import { MCPTool } from '../../../../src/mcp/domain/MCPTool.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';

describe('MCPToolRegistry', () => {
  let registry: MCPToolRegistry;
  let mockLogger: jest.Mocked<ILogger>;
  
  beforeEach(() => {
    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn()
    } as any;
    
    registry = new MCPToolRegistry(mockLogger);
  });
  
  describe('register', () => {
    it('should register tools', () => {
      const tools = [
        MCPTool.create('server1', { name: 'tool1', description: 'Tool 1' }),
        MCPTool.create('server1', { name: 'tool2', description: 'Tool 2' })
      ];
      
      const result = registry.register(tools);
      
      expect(result.isSuccess()).toBe(true);
      expect(registry.getAll()).toHaveLength(2);
    });
    
    it('should log registration', () => {
      const tools = [
        MCPTool.create('server1', { name: 'tool1' })
      ];
      
      registry.register(tools);
      
      expect(mockLogger.debug).toHaveBeenCalledWith(
        expect.stringContaining('Registered MCP tool'),
        expect.any(Object)
      );
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('Registered 1 MCP tools'),
        expect.any(Object)
      );
    });
  });
  
  describe('unregister', () => {
    beforeEach(() => {
      const tools = [
        MCPTool.create('server1', { name: 'tool1' }),
        MCPTool.create('server1', { name: 'tool2' }),
        MCPTool.create('server2', { name: 'tool3' })
      ];
      registry.register(tools);
    });
    
    it('should unregister tools from specific server', () => {
      const result = registry.unregister('server1');
      
      expect(result.isSuccess()).toBe(true);
      expect(registry.getAll()).toHaveLength(1);
      expect(registry.getAll()[0].serverId).toBe('server2');
    });
    
    it('should log unregistration', () => {
      registry.unregister('server1');
      
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('Unregistered 2 tools'),
        expect.any(Object)
      );
    });
  });
  
  describe('get', () => {
    beforeEach(() => {
      const tools = [
        MCPTool.create('server1', { name: 'tool1' })
      ];
      registry.register(tools);
    });
    
    it('should get tool by namespaced name', () => {
      const tool = registry.get('server1:tool1');
      
      expect(tool.isSome()).toBe(true);
      expect(tool.unwrap().name).toBe('tool1');
    });
    
    it('should return none for unknown tool', () => {
      const tool = registry.get('unknown:tool');
      
      expect(tool.isNone()).toBe(true);
    });
  });
  
  describe('getAll', () => {
    it('should return all tools', () => {
      const tools = [
        MCPTool.create('server1', { name: 'tool1' }),
        MCPTool.create('server2', { name: 'tool2' })
      ];
      registry.register(tools);
      
      const allTools = registry.getAll();
      
      expect(allTools).toHaveLength(2);
    });
    
    it('should return empty array when no tools', () => {
      expect(registry.getAll()).toEqual([]);
    });
  });
  
  describe('getByServer', () => {
    beforeEach(() => {
      const tools = [
        MCPTool.create('server1', { name: 'tool1' }),
        MCPTool.create('server1', { name: 'tool2' }),
        MCPTool.create('server2', { name: 'tool3' })
      ];
      registry.register(tools);
    });
    
    it('should return tools from specific server', () => {
      const tools = registry.getByServer('server1');
      
      expect(tools).toHaveLength(2);
      expect(tools.every(t => t.serverId === 'server1')).toBe(true);
    });
    
    it('should return empty array for unknown server', () => {
      expect(registry.getByServer('unknown')).toEqual([]);
    });
  });
  
  describe('clear', () => {
    it('should clear all tools', () => {
      const tools = [
        MCPTool.create('server1', { name: 'tool1' }),
        MCPTool.create('server2', { name: 'tool2' })
      ];
      registry.register(tools);
      
      registry.clear();
      
      expect(registry.getAll()).toEqual([]);
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('Cleared 2 MCP tools')
      );
    });
  });
});
