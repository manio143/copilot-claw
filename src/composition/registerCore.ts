/**
 * Register core services (logger, event bus, platform paths)
 */

import { Container, Tokens } from './Container';
import { ILogger } from '../core/interfaces/ILogger';
import { IEventBus } from '../core/interfaces/IEventBus';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths';
import { ConsoleLogger, LogLevel } from '../core/infrastructure/ConsoleLogger';
import { InMemoryEventBus } from '../core/infrastructure/InMemoryEventBus';
import { PlatformPaths } from '../core/infrastructure/PlatformPaths';

/**
 * Register core services in DI container
 * @param logLevel - Logging level (default: INFO)
 */
export function registerCore(logLevel: LogLevel = LogLevel.INFO): void {
  // Logger (singleton)
  const logger = new ConsoleLogger(logLevel);
  Container.registerInstance<ILogger>(Tokens.ILogger, logger);

  // Event Bus (singleton) - depends on logger
  const eventBus = new InMemoryEventBus(logger);
  Container.registerInstance<IEventBus>(Tokens.IEventBus, eventBus);

  // Platform Paths (singleton)
  const platformPaths = new PlatformPaths();
  Container.registerInstance<IPlatformPaths>(Tokens.IPlatformPaths, platformPaths);
}
