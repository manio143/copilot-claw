import { MCPServerConnection } from '../../../../src/mcp/application/MCPServerConnection.js';
import { MCPServer } from '../../../../src/mcp/domain/MCPServer.js';
import { ConnectionStatus } from '../../../../src/mcp/domain/IMCPServerConnection.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { ITracer } from '../../../../src/core/interfaces/ITracer.js';
import { IProcessManager } from '../../../../src/core/interfaces/IProcessManager.js';

// Mock MCP SDK
jest.mock('@modelcontextprotocol/sdk/client/index.js');
jest.mock('@modelcontextprotocol/sdk/client/stdio.js');
jest.mock('@modelcontextprotocol/sdk/client/streamableHttp.js');

describe('MCPServerConnection', () => {
  let connection: MCPServerConnection;
  let mockServer: MCPServer;
  let mockLogger: jest.Mocked<ILogger>;
  let mockTracer: jest.Mocked<ITracer>;
  let mockProcessManager: jest.Mocked<IProcessManager>;
  let mockClient: any;
  let mockTransport: any;
  
  beforeEach(() => {
    // Create mock server
    mockServer = MCPServer.create({
      id: 'test-server',
      name: 'Test Server',
      transport: 'stdio',
      config: {
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp']
      }
    });
    
    // Create mocks
    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn()
    } as any;
    
    mockTracer = {
      span: jest.fn((name, fn) => fn({
        setAttribute: jest.fn(),
        setStatus: jest.fn(),
        recordException: jest.fn(),
        addEvent: jest.fn(),
        end: jest.fn()
      })),
      childSpan: jest.fn()
    } as any;
    
    mockProcessManager = {
      spawn: jest.fn(),
      kill: jest.fn()
    } as any;
    
    // Create mock MCP client
    mockClient = {
      connect: jest.fn(),
      close: jest.fn(),
      listTools: jest.fn(),
      callTool: jest.fn()
    };
    
    mockTransport = {};
    
    // Mock SDK constructors
    const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
    const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
    
    (Client as jest.Mock).mockImplementation(() => mockClient);
    (StdioClientTransport as jest.Mock).mockImplementation(() => mockTransport);
    
    // Create connection
    connection = new MCPServerConnection(
      mockServer,
      mockProcessManager,
      mockLogger,
      mockTracer
    );
  });
  
  describe('connect', () => {
    it('should connect to stdio MCP server', async () => {
      mockClient.connect.mockResolvedValue(undefined);
      
      const result = await connection.connect();
      
      expect(result.isSuccess()).toBe(true);
      expect(connection.status).toBe(ConnectionStatus.Connected);
      expect(connection.isConnected()).toBe(true);
      expect(mockClient.connect).toHaveBeenCalledWith(mockTransport);
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('connected'),
        expect.any(Object)
      );
    });
    
    it('should fail if command is missing', async () => {
      const serverWithoutCommand = MCPServer.create({
        id: 'bad-server',
        name: 'Bad Server',
        transport: 'stdio',
        config: {} // No command
      });
      
      const badConnection = new MCPServerConnection(
        serverWithoutCommand,
        mockProcessManager,
        mockLogger,
        mockTracer
      );
      
      const result = await badConnection.connect();
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('MCP_CONNECTION_FAILED');
      expect(badConnection.status).toBe(ConnectionStatus.Failed);
    });
    
    it('should handle connection errors', async () => {
      mockClient.connect.mockRejectedValue(new Error('Connection refused'));
      
      const result = await connection.connect();
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('MCP_CONNECTION_FAILED');
      expect(connection.status).toBe(ConnectionStatus.Failed);
      expect(mockLogger.error).toHaveBeenCalled();
    });
  });
  
  describe('disconnect', () => {
    beforeEach(async () => {
      mockClient.connect.mockResolvedValue(undefined);
      await connection.connect();
    });
    
    it('should disconnect from server', async () => {
      mockClient.close.mockResolvedValue(undefined);
      
      const result = await connection.disconnect();
      
      expect(result.isSuccess()).toBe(true);
      expect(connection.status).toBe(ConnectionStatus.Disconnected);
      expect(connection.isConnected()).toBe(false);
      expect(mockClient.close).toHaveBeenCalled();
    });
    
    it('should handle disconnect errors', async () => {
      mockClient.close.mockRejectedValue(new Error('Close failed'));
      
      const result = await connection.disconnect();
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('MCP_DISCONNECT_FAILED');
    });
  });
  
  describe('listTools', () => {
    beforeEach(async () => {
      mockClient.connect.mockResolvedValue(undefined);
      await connection.connect();
    });
    
    it('should list tools from server', async () => {
      mockClient.listTools.mockResolvedValue({
        tools: [
          { name: 'read_file', description: 'Read a file', inputSchema: {} },
          { name: 'write_file', description: 'Write a file', inputSchema: {} }
        ]
      });
      
      const result = await connection.listTools();
      
      expect(result.isSuccess()).toBe(true);
      const tools = result.getValue();
      expect(tools).toHaveLength(2);
      expect(tools[0].name).toBe('read_file');
      expect(tools[0].namespacedName).toBe('test-server:read_file');
    });
    
    it('should fail if not connected', async () => {
      await connection.disconnect();
      
      const result = await connection.listTools();
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('not connected');
    });
    
    it('should handle listTools errors', async () => {
      mockClient.listTools.mockRejectedValue(new Error('List failed'));
      
      const result = await connection.listTools();
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('MCP_TOOL_ERROR');
    });
  });
  
  describe('callTool', () => {
    beforeEach(async () => {
      mockClient.connect.mockResolvedValue(undefined);
      await connection.connect();
    });
    
    it('should call tool on server', async () => {
      mockClient.callTool.mockResolvedValue({
        content: [{ type: 'text', text: 'File contents here' }]
      });
      
      const result = await connection.callTool('read_file', { path: '/test.txt' });
      
      expect(result.isSuccess()).toBe(true);
      expect(mockClient.callTool).toHaveBeenCalledWith({
        name: 'read_file',
        arguments: { path: '/test.txt' }
      });
    });
    
    it('should fail if not connected', async () => {
      await connection.disconnect();
      
      const result = await connection.callTool('read_file', {});
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('not connected');
    });
    
    it('should handle callTool errors', async () => {
      mockClient.callTool.mockRejectedValue(new Error('Tool execution failed'));
      
      const result = await connection.callTool('bad_tool', {});
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('MCP_TOOL_ERROR');
    });
  });
  
  describe('connect (HTTP transport)', () => {
    let mockHttpTransport: any;
    
    beforeEach(() => {
      // Mock HTTP transport
      jest.mock('@modelcontextprotocol/sdk/client/streamableHttp.js');
      const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
      
      mockHttpTransport = {};
      (StreamableHTTPClientTransport as jest.Mock).mockImplementation(() => mockHttpTransport);
      
      // Create HTTP server
      mockServer = MCPServer.create({
        id: 'http-server',
        name: 'HTTP Server',
        transport: 'http',
        config: {
          url: 'http://localhost:3000/mcp',
          headers: { 'Authorization': 'Bearer token123' }
        }
      });
      
      connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );
    });
    
    it('should connect to HTTP MCP server', async () => {
      mockClient.connect.mockResolvedValue(undefined);
      
      const result = await connection.connect();
      
      expect(result.isSuccess()).toBe(true);
      expect(connection.status).toBe(ConnectionStatus.Connected);
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('connected'),
        expect.objectContaining({
          serverId: 'http-server',
          transport: 'http',
          url: 'http://localhost:3000/mcp'
        })
      );
    });
    
    it('should fail if URL is missing', async () => {
      const badServer = MCPServer.create({
        id: 'bad-http',
        name: 'Bad HTTP',
        transport: 'http',
        config: {} // No URL
      });
      
      const badConnection = new MCPServerConnection(
        badServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );
      
      const result = await badConnection.connect();
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('url');
      expect(badConnection.status).toBe(ConnectionStatus.Failed);
    });
    
    it('should handle HTTP connection errors', async () => {
      mockClient.connect.mockRejectedValue(new Error('Connection refused'));
      
      const result = await connection.connect();
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('MCP_CONNECTION_FAILED');
      expect(connection.status).toBe(ConnectionStatus.Failed);
    });
  });
  
  describe('connect (unknown transport)', () => {
    it('should fail with unknown transport', async () => {
      const unknownServer = MCPServer.create({
        id: 'unknown-server',
        name: 'Unknown Server',
        transport: 'websocket' as any, // Unknown transport
        config: {}
      });
      
      const unknownConnection = new MCPServerConnection(
        unknownServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );
      
      const result = await unknownConnection.connect();
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Unknown transport');
      expect(unknownConnection.status).toBe(ConnectionStatus.Failed);
    });
  });
  
  describe('isConnected', () => {
    it('should return false when disconnected', () => {
      expect(connection.isConnected()).toBe(false);
    });
    
    it('should return true when connected', async () => {
      mockClient.connect.mockResolvedValue(undefined);
      await connection.connect();
      
      expect(connection.isConnected()).toBe(true);
    });
    
    it('should return false after disconnect', async () => {
      mockClient.connect.mockResolvedValue(undefined);
      mockClient.close.mockResolvedValue(undefined);
      
      await connection.connect();
      await connection.disconnect();
      
      expect(connection.isConnected()).toBe(false);
    });
  });
});
