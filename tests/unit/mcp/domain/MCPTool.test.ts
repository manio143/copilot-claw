import { MCPTool } from '../../../../src/mcp/domain/MCPTool.js';

describe('MCPTool', () => {
  describe('create', () => {
    it('should create a namespaced tool', () => {
      const tool = MCPTool.create('filesystem', {
        name: 'read_file',
        description: 'Read a file',
        inputSchema: { type: 'object' }
      });
      
      expect(tool.serverId).toBe('filesystem');
      expect(tool.name).toBe('read_file');
      expect(tool.namespacedName).toBe('filesystem:read_file');
      expect(tool.description).toBe('Read a file');
      expect(tool.schema).toEqual({ type: 'object' });
    });
    
    it('should handle missing optional fields', () => {
      const tool = MCPTool.create('server', {
        name: 'tool'
      });
      
      expect(tool.description).toBe('');
      expect(tool.schema).toEqual({});
    });
  });
});
