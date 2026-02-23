import 'reflect-metadata';
import { Container, Tokens } from '../../../src/composition/Container.js';
import { registerMCP } from '../../../src/composition/registerMCP.js';
import { registerCore, registerCoreWithTracing } from '../../../src/composition/registerCore.js';
import { registerTracing } from '../../../src/composition/registerTracing.js';
import { IMCPManager } from '../../../src/mcp/domain/IMCPManager.js';
import { IMCPToolRegistry } from '../../../src/mcp/domain/IMCPToolRegistry.js';
import { PlatformPaths } from '../../../src/core/infrastructure/PlatformPaths.js';
import { Platform } from '../../../src/core/infrastructure/Platform.js';

// Mock MCP SDK
jest.mock('@modelcontextprotocol/sdk/client/index.js');
jest.mock('@modelcontextprotocol/sdk/client/stdio.js');
jest.mock('@modelcontextprotocol/sdk/client/streamableHttp.js');

describe('registerMCP', () => {
  beforeEach(async () => {
    // Clear container
    Container.reset();
    
    // Register core services (required dependencies)
    registerCore();
    await registerTracing();
    registerCoreWithTracing();
    
    // Register platform paths
    const platform = new Platform();
    const platformPaths = new PlatformPaths(platform);
    await platformPaths.ensureDirectories();
    Container.registerInstance(Tokens.IPlatformPaths, platformPaths);
  });
  
  afterEach(() => {
    Container.reset();
  });
  
  it('should register IMCPToolRegistry', () => {
    registerMCP();
    
    const registry = Container.resolve<IMCPToolRegistry>(Tokens.IMCPToolRegistry);
    expect(registry).toBeDefined();
    expect(typeof registry.register).toBe('function');
    expect(typeof registry.get).toBe('function');
  });
  
  it('should register IMCPManager', () => {
    registerMCP();
    
    const manager = Container.resolve<IMCPManager>(Tokens.IMCPManager);
    expect(manager).toBeDefined();
    expect(typeof manager.initialize).toBe('function');
    expect(typeof manager.connectAll).toBe('function');
  });
  
  it('should register as singletons', () => {
    registerMCP();
    
    const registry1 = Container.resolve<IMCPToolRegistry>(Tokens.IMCPToolRegistry);
    const registry2 = Container.resolve<IMCPToolRegistry>(Tokens.IMCPToolRegistry);
    
    expect(registry1).toBe(registry2);
    
    const manager1 = Container.resolve<IMCPManager>(Tokens.IMCPManager);
    const manager2 = Container.resolve<IMCPManager>(Tokens.IMCPManager);
    
    expect(manager1).toBe(manager2);
  });
  
  it('should wire dependencies correctly', () => {
    registerMCP();
    
    const manager = Container.resolve<IMCPManager>(Tokens.IMCPManager);
    const registry = Container.resolve<IMCPToolRegistry>(Tokens.IMCPToolRegistry);
    
    // Manager should have registry as dependency
    expect(manager).toBeDefined();
    expect(registry).toBeDefined();
    
    // Both should be functional
    expect(typeof manager.initialize).toBe('function');
    expect(typeof registry.getAll).toBe('function');
  });
});
