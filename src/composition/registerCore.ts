/**
 * Register core services (logger, event bus, platform paths, platform detection, process manager, copilot CLI)
 */

import { Container, Tokens } from './Container.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { IEventBus } from '../core/interfaces/IEventBus.js';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths.js';
import { IPlatform } from '../core/interfaces/IPlatform.js';
import { IProcessManager } from '../core/interfaces/IProcessManager.js';
import { ITracer } from '../core/interfaces/ITracer.js';
import { ICopilotCLI } from '../core/interfaces/ICopilotCLI.js';
import { ConsoleLogger, LogLevel } from '../core/infrastructure/ConsoleLogger.js';
import { InMemoryEventBus } from '../core/infrastructure/InMemoryEventBus.js';
import { PlatformPaths } from '../core/infrastructure/PlatformPaths.js';
import { Platform } from '../core/infrastructure/Platform.js';
import { ProcessManager } from '../core/infrastructure/ProcessManager.js';
import { CopilotCLI } from '../core/infrastructure/CopilotCLI.js';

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

  // Platform Detection (singleton)
  const platform = new Platform();
  Container.registerInstance<IPlatform>(Tokens.IPlatform, platform);

  // Platform Paths (singleton) - depends on platform
  const platformPaths = new PlatformPaths(platform);
  Container.registerInstance<IPlatformPaths>(Tokens.IPlatformPaths, platformPaths);

  // Note: ProcessManager and CopilotCLI registration deferred to registerCoreWithTracing()
  // They need ITracer which is registered in registerTracing()
}

/**
 * Register core services that depend on tracing
 * Must be called after registerTracing()
 */
export function registerCoreWithTracing(): void {
  const platform = Container.resolve<IPlatform>(Tokens.IPlatform);
  const logger = Container.resolve<ILogger>(Tokens.ILogger);
  const tracer = Container.resolve<ITracer>(Tokens.ITracer);

  // Process Manager (singleton) - depends on platform, logger, tracer
  const processManager = new ProcessManager(platform, logger, tracer);
  Container.registerInstance<IProcessManager>(Tokens.IProcessManager, processManager);

  // Copilot CLI (singleton) - depends on platform
  const copilotCLI = new CopilotCLI(platform);
  Container.registerInstance<ICopilotCLI>(Tokens.ICopilotCLI, copilotCLI);
}
