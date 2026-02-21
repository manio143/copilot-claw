import 'reflect-metadata';
import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap } from '../../../src/composition/bootstrap.js';
import { IMCPManager } from '../../../src/mcp/domain/IMCPManager.js';
import { IMCPToolRegistry } from '../../../src/mcp/domain/IMCPToolRegistry.js';

// Mock MCP SDK
jest.mock('@modelcontextprotocol/sdk/client/index.js');
jest.mock('@modelcontextprotocol/sdk/client/stdio.js');
jest.mock('@modelcontextprotocol/sdk/client/streamableHttp.js');

describe('MCP Manager Integration', () => {
  beforeEach(() => {
    Container.reset();
  });

  afterEach(() => {
    Container.reset();
  });

  describe('DI container resolution', () => {
    it('should resolve IMCPManager after bootstrap', async () => {
      const config = {
        logging: { level: 'info' as const },
        agent: {
          model: {
            defaultModel: 'gpt-5',
            temperature: 0.7,
            maxTokens: 4096,
            availableModels: ['gpt-5']
          }
        },
        plugins: { searchPaths: [], autoDiscover: false },
        tracing: { enabled: false, serviceName: 'test' }
      };

      await bootstrap(config);

      const manager = Container.resolve<IMCPManager>(Tokens.IMCPManager);
      expect(manager).toBeDefined();
      expect(typeof manager.initialize).toBe('function');
      expect(typeof manager.connectAll).toBe('function');
    });

    it('should resolve IMCPToolRegistry after bootstrap', async () => {
      const config = {
        logging: { level: 'info' as const },
        agent: {
          model: {
            defaultModel: 'gpt-5',
            temperature: 0.7,
            maxTokens: 4096,
            availableModels: ['gpt-5']
          }
        },
        plugins: { searchPaths: [], autoDiscover: false },
        tracing: { enabled: false, serviceName: 'test' }
      };

      await bootstrap(config);

      const registry = Container.resolve<IMCPToolRegistry>(Tokens.IMCPToolRegistry);
      expect(registry).toBeDefined();
      expect(typeof registry.register).toBe('function');
      expect(typeof registry.getAll).toBe('function');
    });
  });

  describe('manager initialization', () => {
    it('should initialize successfully without MCP config', async () => {
      const config = {
        logging: { level: 'info' as const },
        agent: {
          model: {
            defaultModel: 'gpt-5',
            temperature: 0.7,
            maxTokens: 4096,
            availableModels: ['gpt-5']
          }
        },
        plugins: { searchPaths: [], autoDiscover: false },
        tracing: { enabled: false, serviceName: 'test' }
        // No mcp config
      };

      await bootstrap(config);
      const manager = Container.resolve<IMCPManager>(Tokens.IMCPManager);

      const result = await manager.initialize();

      expect(result.isSuccess()).toBe(true);
      expect(manager.getAllConnections()).toHaveLength(0);
    });
  });
});
