import { MCPManager } from '../../../../src/mcp/application/MCPManager.js';
import { MCPServer } from '../../../../src/mcp/domain/MCPServer.js';
import { ConnectionStatus } from '../../../../src/mcp/domain/IMCPServerConnection.js';
import { ConfigLoader } from '../../../../src/core/config/ConfigLoader.js';
import { IProcessManager } from '../../../../src/core/interfaces/IProcessManager.js';
import { IMCPToolRegistry } from '../../../../src/mcp/domain/IMCPToolRegistry.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { ITracer } from '../../../../src/core/interfaces/ITracer.js';
import { IEventBus } from '../../../../src/core/interfaces/IEventBus.js';
import { Result } from '../../../../src/core/types/Result.js';
import { Option } from '../../../../src/core/types/Option.js';

// Mock MCP SDK
jest.mock('@modelcontextprotocol/sdk/client/index.js');
jest.mock('@modelcontextprotocol/sdk/client/stdio.js');

describe('MCPManager', () => {
  let manager: MCPManager;
  let mockConfigLoader: jest.Mocked<ConfigLoader>;
  let mockProcessManager: jest.Mocked<IProcessManager>;
  let mockToolRegistry: jest.Mocked<IMCPToolRegistry>;
  let mockLogger: jest.Mocked<ILogger>;
  let mockTracer: jest.Mocked<ITracer>;
  let mockEventBus: jest.Mocked<IEventBus>;
  
  beforeEach(() => {
    mockConfigLoader = {
      load: jest.fn()
    } as any;
    
    mockProcessManager = {
      spawn: jest.fn(),
      kill: jest.fn()
    } as any;
    
    mockToolRegistry = {
      register: jest.fn().mockReturnValue(Result.ok(undefined)),
      unregister: jest.fn().mockReturnValue(Result.ok(undefined)),
      get: jest.fn().mockReturnValue(Option.none()),
      getAll: jest.fn().mockReturnValue([]),
      getByServer: jest.fn().mockReturnValue([]),
      clear: jest.fn()
    } as any;
    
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
        addEvent: jest.fn(),
        end: jest.fn()
      }))
    } as any;
    
    mockEventBus = {
      publish: jest.fn()
    } as any;
    
    // Mock MCP SDK
    const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
    const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
    
    (Client as jest.Mock).mockImplementation(() => ({
      connect: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
      listTools: jest.fn().mockResolvedValue({ tools: [] }),
      callTool: jest.fn()
    }));
    
    (StdioClientTransport as jest.Mock).mockImplementation(() => ({}));
    
    manager = new MCPManager(
      mockConfigLoader,
      mockProcessManager,
      mockToolRegistry,
      mockLogger,
      mockTracer,
      mockEventBus
    );
  });
  
  describe('initialize', () => {
    it('should initialize with MCP config', async () => {
      mockConfigLoader.load.mockResolvedValue(Result.ok({
        logging: { level: 'info' },
        agent: { model: {} },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
        mcp: {
          servers: {
            'filesystem': {
              command: 'npx',
              args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp'],
              reconnect: true,
              reconnectDelay: 1000,
              maxReconnectAttempts: 5
            }
          }
        }
      } as any));
      
      const result = await manager.initialize();
      
      expect(result.isSuccess()).toBe(true);
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('Initialized 1 MCP server'),
        expect.any(Object)
      );
    });
    
    it('should handle no MCP config', async () => {
      mockConfigLoader.load.mockResolvedValue(Result.ok({
        logging: { level: 'info' },
        agent: { model: {} },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' }
      } as any));
      
      const result = await manager.initialize();
      
      expect(result.isSuccess()).toBe(true);
      expect(mockLogger.info).toHaveBeenCalledWith('No MCP servers configured');
    });
    
    it('should handle config load failure', async () => {
      mockConfigLoader.load.mockResolvedValue(Result.fail({
        code: 'CONFIG_LOAD_ERROR',
        message: 'Config error'
      } as any));
      
      const result = await manager.initialize();
      
      expect(result.isFailure()).toBe(true);
    });
  });
  
  describe('connectAll', () => {
    beforeEach(async () => {
      mockConfigLoader.load.mockResolvedValue(Result.ok({
        logging: { level: 'info' },
        agent: { model: {} },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
        mcp: {
          servers: {
            'filesystem': {
              command: 'npx',
              args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp'],
              reconnect: true,
              reconnectDelay: 1000,
              maxReconnectAttempts: 5
            }
          }
        }
      } as any));
      
      await manager.initialize();
    });
    
    it('should connect all servers', async () => {
      const result = await manager.connectAll();
      
      expect(result.isSuccess()).toBe(true);
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('connection results'),
        expect.any(Object)
      );
    });
    
    it('should discover tools after connecting', async () => {
      await manager.connectAll();
      
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: 'mcp.tools.discovered',
          payload: expect.any(Object)
        })
      );
    });
  });
  
  describe('disconnect', () => {
    beforeEach(async () => {
      mockConfigLoader.load.mockResolvedValue(Result.ok({
        logging: { level: 'info' },
        agent: { model: {} },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
        mcp: {
          servers: {
            'filesystem': {
              command: 'npx',
              args: [],
              reconnect: true,
              reconnectDelay: 1000,
              maxReconnectAttempts: 5
            }
          }
        }
      } as any));
      
      await manager.initialize();
      await manager.connectAll();
    });
    
    it('should disconnect specific server', async () => {
      const result = await manager.disconnect('filesystem');
      
      expect(result.isSuccess()).toBe(true);
      expect(mockToolRegistry.unregister).toHaveBeenCalledWith('filesystem');
    });
    
    it('should fail for unknown server', async () => {
      const result = await manager.disconnect('unknown');
      
      expect(result.isFailure()).toBe(true);
      expect(result.getError().code).toBe('MCP_SERVER_NOT_FOUND');
    });
  });
  
  describe('disconnectAll', () => {
    beforeEach(async () => {
      mockConfigLoader.load.mockResolvedValue(Result.ok({
        logging: { level: 'info' },
        agent: { model: {} },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
        mcp: {
          servers: {
            'filesystem': {
              command: 'npx',
              args: [],
              reconnect: true,
              reconnectDelay: 1000,
              maxReconnectAttempts: 5
            }
          }
        }
      } as any));
      
      await manager.initialize();
    });
    
    it('should disconnect all servers', async () => {
      const result = await manager.disconnectAll();
      
      expect(result.isSuccess()).toBe(true);
      expect(mockToolRegistry.clear).toHaveBeenCalled();
    });
  });
  
  describe('getConnection', () => {
    beforeEach(async () => {
      mockConfigLoader.load.mockResolvedValue(Result.ok({
        logging: { level: 'info' },
        agent: { model: {} },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
        mcp: {
          servers: {
            'filesystem': {
              command: 'npx',
              args: [],
              reconnect: true,
              reconnectDelay: 1000,
              maxReconnectAttempts: 5
            }
          }
        }
      } as any));
      
      await manager.initialize();
    });
    
    it('should get connection by id', () => {
      const connection = manager.getConnection('filesystem');
      
      expect(connection.isSome()).toBe(true);
    });
    
    it('should return none for unknown server', () => {
      const connection = manager.getConnection('unknown');
      
      expect(connection.isNone()).toBe(true);
    });
  });
  
  describe('getAllConnections', () => {
    beforeEach(async () => {
      mockConfigLoader.load.mockResolvedValue(Result.ok({
        logging: { level: 'info' },
        agent: { model: {} },
        plugins: { searchPaths: [], autoDiscover: true },
        tracing: { enabled: true, serviceName: 'openclaw-lite' },
        mcp: {
          servers: {
            'filesystem': {
              command: 'npx',
              args: [],
              reconnect: true,
              reconnectDelay: 1000,
              maxReconnectAttempts: 5
            }
          }
        }
      } as any));
      
      await manager.initialize();
    });
    
    it('should return all connections', () => {
      const connections = manager.getAllConnections();
      
      expect(connections).toHaveLength(1);
    });
  });
});
