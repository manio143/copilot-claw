/**
 * MCP Reconnection Integration Tests
 * 
 * Tests MCP server connection resilience and reconnection behavior:
 * - Server process crashes and recovery
 * - Network disconnect simulation
 * - Server unresponsive scenarios
 * - Reconnection attempts and backoff
 * - Connection state management
 * - Error handling and cleanup
 * 
 * Phase 1 Testing Scope:
 * - Manual reconnection (no automatic retry yet)
 * - Graceful error handling
 * - Connection state consistency
 * - Resource cleanup on failures
 * 
 * Future: Automatic reconnection with exponential backoff (Phase 2+)
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { MCPServerConnection } from '../../../src/mcp/application/MCPServerConnection.js';
import { MCPServer } from '../../../src/mcp/domain/MCPServer.js';
import { ConnectionStatus } from '../../../src/mcp/domain/IMCPServerConnection.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ITracer } from '../../../src/core/interfaces/ITracer.js';
import { IProcessManager } from '../../../src/core/interfaces/IProcessManager.js';
import { ChildProcess } from 'child_process';

// Mock MCP SDK
jest.mock('@modelcontextprotocol/sdk/client/index.js');
jest.mock('@modelcontextprotocol/sdk/client/stdio.js');
jest.mock('@modelcontextprotocol/sdk/client/streamableHttp.js');

describe('MCP Reconnection Tests', () => {
  let mockServer: MCPServer;
  let mockLogger: jest.Mocked<ILogger>;
  let mockTracer: jest.Mocked<ITracer>;
  let mockProcessManager: jest.Mocked<IProcessManager>;
  let mockClient: any;
  let mockTransport: any;
  let mockChildProcess: jest.Mocked<ChildProcess>;

  beforeEach(() => {
    // Create mock server
    mockServer = MCPServer.create({
      id: 'test-server',
      name: 'Test Server',
      transport: 'stdio',
      config: {
        command: 'node',
        args: ['test-mcp-server.js']
      }
    });

    // Mock logger
    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn()
    } as any;

    // Mock tracer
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

    // Mock process manager
    mockProcessManager = {
      spawn: jest.fn(),
      kill: jest.fn()
    } as any;

    // Mock child process
    mockChildProcess = {
      pid: 12345,
      kill: jest.fn(),
      on: jest.fn(),
      stdin: {} as any,
      stdout: {} as any,
      stderr: {} as any
    } as any;

    // Mock MCP client
    mockClient = {
      connect: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
      listTools: jest.fn().mockResolvedValue({ tools: [] }),
      callTool: jest.fn()
    };

    mockTransport = {
      close: jest.fn()
    };

    // Mock SDK constructors
    const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
    const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');

    (Client as jest.Mock).mockImplementation(() => mockClient);
    (StdioClientTransport as jest.Mock).mockImplementation(() => mockTransport);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Scenario 1: Server Process Crashes', () => {
    it('should detect when server process crashes', async () => {
      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      // Connect successfully
      const connectResult = await connection.connect();
      expect(connectResult.isSuccess()).toBe(true);
      expect(connection.status).toBe(ConnectionStatus.Connected);

      // Simulate server crash - make subsequent calls fail
      mockClient.listTools.mockRejectedValue(new Error('EPIPE: broken pipe'));

      // Attempt to use connection after crash
      const toolsResult = await connection.listTools();

      // Should fail gracefully
      expect(toolsResult.isFailure()).toBe(true);
      expect(toolsResult.getError().message).toContain('Failed to list tools');
    });

    it('should allow manual reconnection after crash', async () => {
      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      // Initial connection
      await connection.connect();
      expect(connection.status).toBe(ConnectionStatus.Connected);

      // Simulate crash
      mockClient.close.mockResolvedValue(undefined);
      await connection.disconnect();
      expect(connection.status).toBe(ConnectionStatus.Disconnected);

      // Reset mock for reconnection
      mockClient.connect.mockResolvedValue(undefined);

      // Reconnect
      const reconnectResult = await connection.connect();
      expect(reconnectResult.isSuccess()).toBe(true);
      expect(connection.status).toBe(ConnectionStatus.Connected);

      // Verify connection is functional
      mockClient.listTools.mockResolvedValue({ tools: [] });
      const toolsResult = await connection.listTools();
      expect(toolsResult.isSuccess()).toBe(true);
    });

    it('should handle rapid reconnection attempts', async () => {
      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      // Connect, disconnect, reconnect rapidly
      await connection.connect();
      await connection.disconnect();

      mockClient.connect.mockResolvedValue(undefined);
      const result = await connection.connect();

      expect(result.isSuccess()).toBe(true);
      expect(connection.status).toBe(ConnectionStatus.Connected);
    });
  });

  describe('Scenario 2: Network Disconnect Simulation', () => {
    it('should handle stdin/stdout stream closure', async () => {
      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      // Connect successfully
      await connection.connect();

      // Simulate stream closure - callTool fails
      mockClient.callTool.mockRejectedValue(new Error('Stream closed'));

      const result = await connection.callTool('test-tool', {});

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Tool call failed');
    });

    it('should handle connection timeout errors', async () => {
      mockClient.connect.mockRejectedValue(new Error('Connection timeout'));

      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      const result = await connection.connect();

      expect(result.isFailure()).toBe(true);
      expect(connection.status).toBe(ConnectionStatus.Failed);
      expect(mockLogger.error).toHaveBeenCalled();
    });

    it('should handle ECONNREFUSED errors', async () => {
      mockClient.connect.mockRejectedValue(new Error('ECONNREFUSED'));

      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      const result = await connection.connect();

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('ECONNREFUSED');
    });
  });

  describe('Scenario 3: Server Becomes Unresponsive', () => {
    it('should handle delayed responses (timeout simulation)', async () => {
      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      await connection.connect();

      // Simulate very slow response
      mockClient.callTool.mockImplementation(() => 
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Operation timeout')), 100);
        })
      );

      const result = await connection.callTool('slow-tool', {});

      expect(result.isFailure()).toBe(true);
    });

    it('should handle server that accepts connection but never responds', async () => {
      // Simulate connection succeeds but listTools hangs
      mockClient.listTools.mockImplementation(() => 
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Request timeout')), 100);
        })
      );

      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      await connection.connect();
      const result = await connection.listTools();

      expect(result.isFailure()).toBe(true);
    });
  });

  describe('Scenario 4: Connection State Management', () => {
    it('should prevent operations when not connected', async () => {
      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      // Don't connect - try to use immediately
      const listResult = await connection.listTools();
      expect(listResult.isFailure()).toBe(true);
      expect(listResult.getError().message).toContain('not connected');

      const callResult = await connection.callTool('test', {});
      expect(callResult.isFailure()).toBe(true);
      expect(callResult.getError().message).toContain('not connected');
    });

    it('should track connection status through lifecycle', async () => {
      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      // Initial state
      expect(connection.status).toBe(ConnectionStatus.Disconnected);
      expect(connection.isConnected()).toBe(false);

      // Connecting
      const connectPromise = connection.connect();
      // Note: Can't test Connecting state here due to async nature

      await connectPromise;
      expect(connection.status).toBe(ConnectionStatus.Connected);
      expect(connection.isConnected()).toBe(true);

      // Disconnecting
      await connection.disconnect();
      expect(connection.status).toBe(ConnectionStatus.Disconnected);
      expect(connection.isConnected()).toBe(false);
    });

    it('should handle failed connection state correctly', async () => {
      mockClient.connect.mockRejectedValue(new Error('Connection failed'));

      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      const result = await connection.connect();

      expect(result.isFailure()).toBe(true);
      expect(connection.status).toBe(ConnectionStatus.Failed);
      expect(connection.isConnected()).toBe(false);
    });

    it('should allow disconnect even when already disconnected', async () => {
      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      // Disconnect without connecting first
      const result = await connection.disconnect();

      expect(result.isSuccess()).toBe(true);
      expect(connection.status).toBe(ConnectionStatus.Disconnected);
    });
  });

  describe('Scenario 5: Error Recovery and Cleanup', () => {
    it('should clean up resources on connection failure', async () => {
      mockClient.connect.mockRejectedValue(new Error('Fatal error'));

      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      await connection.connect();

      // Status should be Failed, resources cleaned
      expect(connection.status).toBe(ConnectionStatus.Failed);
      expect(connection.isConnected()).toBe(false);
    });

    it('should handle disconnect errors gracefully', async () => {
      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      await connection.connect();

      // Simulate disconnect error
      mockClient.close.mockRejectedValue(new Error('Close failed'));

      const result = await connection.disconnect();

      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('MCP_DISCONNECT_FAILED');
    });

    it('should properly disconnect before reconnecting', async () => {
      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      // Connect
      await connection.connect();
      expect(connection.isConnected()).toBe(true);

      // Disconnect explicitly
      await connection.disconnect();
      expect(connection.isConnected()).toBe(false);

      // Reconnect
      mockClient.connect.mockResolvedValue(undefined);
      await connection.connect();
      expect(connection.isConnected()).toBe(true);

      // Client should have been closed and recreated
      expect(mockClient.close).toHaveBeenCalledTimes(1);
    });
  });

  describe('Scenario 6: HTTP Transport Reconnection', () => {
    beforeEach(() => {
      mockServer = MCPServer.create({
        id: 'http-server',
        name: 'HTTP Test Server',
        transport: 'http',
        config: {
          url: 'http://localhost:3000/mcp'
        }
      });

      const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
      (StreamableHTTPClientTransport as jest.Mock).mockImplementation(() => mockTransport);
    });

    it('should handle HTTP connection failures', async () => {
      mockClient.connect.mockRejectedValue(new Error('HTTP 503 Service Unavailable'));

      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      const result = await connection.connect();

      expect(result.isFailure()).toBe(true);
      expect(connection.status).toBe(ConnectionStatus.Failed);
    });

    it('should handle HTTP network errors', async () => {
      mockClient.connect.mockRejectedValue(new Error('fetch failed'));

      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      const result = await connection.connect();

      expect(result.isFailure()).toBe(true);
      expect(mockLogger.error).toHaveBeenCalled();
    });

    it('should allow reconnection after HTTP failure', async () => {
      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      // First attempt fails
      mockClient.connect.mockRejectedValueOnce(new Error('Network error'));
      await connection.connect();
      expect(connection.status).toBe(ConnectionStatus.Failed);

      // Second attempt succeeds
      mockClient.connect.mockResolvedValue(undefined);
      const result = await connection.connect();

      expect(result.isSuccess()).toBe(true);
      expect(connection.status).toBe(ConnectionStatus.Connected);
    });
  });

  describe('Scenario 7: Concurrent Connection Attempts', () => {
    it('should handle multiple concurrent connect calls', async () => {
      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      // Simulate slow connection
      mockClient.connect.mockImplementation(() => 
        new Promise(resolve => setTimeout(resolve, 50))
      );

      // Attempt concurrent connections
      const results = await Promise.all([
        connection.connect(),
        connection.connect(),
        connection.connect()
      ]);

      // All should succeed (or at least not cause errors)
      results.forEach(result => {
        expect(result.isSuccess()).toBe(true);
      });
    });
  });

  describe('Scenario 8: Tools Available After Reconnect', () => {
    it('should re-discover tools after reconnection', async () => {
      const connection = new MCPServerConnection(
        mockServer,
        mockProcessManager,
        mockLogger,
        mockTracer
      );

      // Connect and list tools
      await connection.connect();
      mockClient.listTools.mockResolvedValue({
        tools: [
          { name: 'tool1', description: 'Tool 1', inputSchema: {} }
        ]
      });

      let tools = await connection.listTools();
      expect(tools.isSuccess()).toBe(true);
      expect(tools.getValue()).toHaveLength(1);

      // Disconnect
      await connection.disconnect();

      // Reconnect
      mockClient.connect.mockResolvedValue(undefined);
      await connection.connect();

      // List tools again
      mockClient.listTools.mockResolvedValue({
        tools: [
          { name: 'tool1', description: 'Tool 1', inputSchema: {} },
          { name: 'tool2', description: 'Tool 2', inputSchema: {} }
        ]
      });

      tools = await connection.listTools();
      expect(tools.isSuccess()).toBe(true);
      expect(tools.getValue()).toHaveLength(2);
    });
  });
});
