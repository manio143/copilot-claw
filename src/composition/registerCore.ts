/**
 * Register core services (logger, event bus, platform paths, platform detection, process manager, copilot CLI)
 */

import { Container, Tokens } from './Container';
import { ILogger } from '../core/interfaces/ILogger';
import { IEventBus } from '../core/interfaces/IEventBus';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths';
import { IPlatform } from '../core/interfaces/IPlatform';
import { IProcessManager } from '../core/interfaces/IProcessManager';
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

  // Process Manager (singleton) - depends on platform
  const processManager = new ProcessManager(platform);
  Container.registerInstance<IProcessManager>(Tokens.IProcessManager, processManager);

  // Copilot CLI (singleton) - depends on platform
  const copilotCLI = new CopilotCLI(platform);
  Container.registerInstance<ICopilotCLI>(Tokens.ICopilotCLI, copilotCLI);
}
