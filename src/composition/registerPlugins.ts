/**
 * Register plugin services in DI container
 * 
 * Wires up the plugin slice with all dependencies:
 * - Repository implementation
 * - Command and query handlers
 * - Orchestrator facade
 */

import { Container, Tokens } from './Container';
import { IPluginRepository } from '../plugins/domain/repositories/IPluginRepository';
import { FileSystemPluginRepository } from '../plugins/infrastructure/FileSystemPluginRepository';
import { LoadPluginHandler } from '../plugins/application/commands/LoadPluginHandler';
import { ListPluginsHandler } from '../plugins/application/queries/ListPluginsHandler';
import { PluginOrchestrator } from '../plugins/application/PluginOrchestrator';
import { ILogger } from '../core/interfaces/ILogger';
import { ITracer } from '../core/interfaces/ITracer';
import { IEventBus } from '../core/interfaces/IEventBus';
import { AppConfig } from '../core/config/AppConfig';

/**
 * Register plugin slice dependencies
 * 
 * Follows Dependency Inversion Principle:
 * - Registers interface → implementation mappings
 * - Handlers depend on interfaces (repository, logger, tracer)
 * - Orchestrator coordinates handlers
 * 
 * @example
 * ```typescript
 * // After registration, resolve services:
 * const orchestrator = Container.resolve<PluginOrchestrator>(Tokens.PluginOrchestrator);
 * await orchestrator.loadPlugin('/path/to/plugin');
 * ```
 */
export function registerPlugins(): void {
  // Resolve configuration and dependencies
  const config = Container.resolve<AppConfig>(Tokens.AppConfig);
  const logger = Container.resolve<ILogger>(Tokens.ILogger);
  const tracer = Container.resolve<ITracer>(Tokens.ITracer);

  // Register IPluginRepository → FileSystemPluginRepository
  // Repository needs logger and tracer for observability
  Container.registerInstance<IPluginRepository>(
    Tokens.IPluginRepository,
    new FileSystemPluginRepository(logger, tracer)
  );

  // Resolve registered dependencies for handlers
  const pluginRepository = Container.resolve<IPluginRepository>(Tokens.IPluginRepository);
  const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);

  // Register LoadPluginHandler (command handler)
  // Needs: repository, eventBus, logger, tracer
  Container.registerInstance(
    Tokens.LoadPluginHandler,
    new LoadPluginHandler(pluginRepository, eventBus, logger, tracer)
  );

  // Register ListPluginsHandler (query handler)
  // Needs: repository, logger, tracer
  Container.registerInstance(
    Tokens.ListPluginsHandler,
    new ListPluginsHandler(pluginRepository, logger, tracer)
  );

  // Resolve handlers for orchestrator
  const loadPluginHandler = Container.resolve<LoadPluginHandler>(Tokens.LoadPluginHandler);
  const listPluginsHandler = Container.resolve<ListPluginsHandler>(Tokens.ListPluginsHandler);

  // Register PluginOrchestrator (main facade)
  // Coordinates handlers and provides clean API
  Container.registerInstance<PluginOrchestrator>(
    Tokens.PluginOrchestrator,
    new PluginOrchestrator(loadPluginHandler, listPluginsHandler, pluginRepository)
  );

  logger.debug('Plugin slice registered', {
    searchPaths: config.plugins?.searchPaths ?? ['~/.openclaw-lite/skills'],
  });
}
