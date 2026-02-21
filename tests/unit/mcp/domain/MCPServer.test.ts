import { MCPServer } from '../../../../src/mcp/domain/MCPServer.js';

describe('MCPServer', () => {
  describe('create', () => {
    it('should create an MCP server with stdio transport', () => {
      const server = MCPServer.create({
        id: 'filesystem',
        name: 'Filesystem Server',
        transport: 'stdio',
        config: {
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp']
        }
      });
      
      expect(server.id).toBe('filesystem');
      expect(server.name).toBe('Filesystem Server');
      expect(server.transport).toBe('stdio');
      expect(server.config.command).toBe('npx');
    });
    
    it('should create an MCP server with http transport', () => {
      const server = MCPServer.create({
        id: 'remote',
        name: 'Remote Server',
        transport: 'http',
        config: {
          url: 'http://localhost:3000/sse'
        }
      });
      
      expect(server.id).toBe('remote');
      expect(server.transport).toBe('http');
      expect(server.config.url).toBe('http://localhost:3000/sse');
    });
  });
});
