/**
 * Register tool slice dependencies in DI container
 * 
 * Wires up tool system components following the Dependency Inversion Principle.
 * Components are registered as instances to maintain state (registry).
 */

import { Container, Tokens } from './Container.js';
import { IToolRegistry } from '../tools/domain/interfaces/IToolRegistry.js';
import { InMemoryToolRegistry } from '../tools/infrastructure/InMemoryToolRegistry.js';
import { ToolInvoker } from '../tools/application/ToolExecutor.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { IEventBus } from '../core/interfaces/IEventBus.js';
import { ITracer } from '../core/interfaces/ITracer.js';

/**
 * Register tool system components
 * 
 * @example
 * ```typescript
 * registerTools();
 * 
 * // Resolve components
 * const registry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
 * const invoker = Container.resolve<ToolInvoker>(Tokens.ToolInvoker);
 * ```
 */
export function registerTools(): void {
  // Resolve dependencies
  const logger = Container.resolve<ILogger>(Tokens.ILogger);
  const tracer = Container.resolve<ITracer>(Tokens.ITracer);
  const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);

  // Register tool registry (singleton instance)
  Container.registerInstance<IToolRegistry>(
    Tokens.IToolRegistry,
    new InMemoryToolRegistry(logger, eventBus)
  );

  // Resolve registry for invoker
  const registry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);

  // Register tool invoker
  Container.registerInstance<ToolInvoker>(
    Tokens.ToolInvoker,
    new ToolInvoker(registry, logger, tracer)
  );
}
