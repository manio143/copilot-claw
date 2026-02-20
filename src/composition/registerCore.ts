/**
 * Register core services (logger, event bus, platform paths, platform detection, process manager, copilot CLI)
 */

import { Container, Tokens } from './Container';
import { ILogger } from '../core/interfaces/ILogger';
import { IEventBus } from '../core/interfaces/IEventBus';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths';
import { IPlatform } from '../core/interfaces/IPlatform';
import { IProcessManager } from '../core/interfaces/IProcessManager';
import { ITracer } from '../core/interfaces/ITracer';
import { ICopilotCLI } from '../core/interfaces/ICopilotCLI';
import { ConsoleLogger, LogLevel } from '../core/infrastructure/ConsoleLogger';
import { InMemoryEventBus } from '../core/infrastructure/InMemoryEventBus';
import { PlatformPaths } from '../core/infrastructure/PlatformPaths';
import { Platform } from '../core/infrastructure/Platform';
import { ProcessManager } from '../core/infrastructure/ProcessManager';
import { CopilotCLI } from '../core/infrastructure/CopilotCLI';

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
