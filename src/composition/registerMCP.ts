/**
 * Register MCP slice services in DI container
 * 
 * Wires up MCP components following the Dependency Inversion Principle.
 * Components are registered as instances to maintain state (connections, registry).
 */

import { Container, Tokens } from './Container.js';
import { MCPManager } from '../mcp/application/MCPManager.js';
import { MCPToolRegistry } from '../mcp/application/MCPToolRegistry.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { ITracer } from '../core/interfaces/ITracer.js';
import { IEventBus } from '../core/interfaces/IEventBus.js';
import { IProcessManager } from '../core/interfaces/IProcessManager.js';
import { ConfigLoader } from '../core/config/ConfigLoader.js';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths.js';
import { IMCPToolRegistry } from '../mcp/domain/IMCPToolRegistry.js';
import { IMCPManager } from '../mcp/domain/IMCPManager.js';

/**
 * Register MCP components in the DI container
 * 
 * Registers:
 * - IMCPToolRegistry: Global tool registry for all MCP servers
 * - IMCPManager: Manager for multiple MCP server connections
 * 
 * All components are registered as singleton instances.
 * 
 * @example
 * ```typescript
 * registerMCP();
 * 
 * // Resolve components
 * const manager = Container.resolve<IMCPManager>(Tokens.IMCPManager);
 * const registry = Container.resolve<IMCPToolRegistry>(Tokens.IMCPToolRegistry);
 * ```
 */
export function registerMCP(): void {
  // Resolve dependencies
  const logger = Container.resolve<ILogger>(Tokens.ILogger);
  const tracer = Container.resolve<ITracer>(Tokens.ITracer);
  const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);
  const processManager = Container.resolve<IProcessManager>(Tokens.IProcessManager);
  const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
  
  // Create ConfigLoader for MCP manager
  const configLoader = new ConfigLoader(platformPaths);
  
  // Register tool registry (singleton instance)
  Container.registerInstance<IMCPToolRegistry>(
    Tokens.IMCPToolRegistry,
    new MCPToolRegistry(logger)
  );
  
  // Resolve registry for manager
  const toolRegistry = Container.resolve<IMCPToolRegistry>(Tokens.IMCPToolRegistry);
  
  // Register manager (singleton instance)
  Container.registerInstance<IMCPManager>(
    Tokens.IMCPManager,
    new MCPManager(
      configLoader,
      processManager,
      toolRegistry,
      logger,
      tracer,
      eventBus
    )
  );
}
