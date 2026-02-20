/**
 * Bootstrap - Main entry point for DI container setup
 */

import { Container, Tokens } from './Container';
import { registerCore } from './registerCore';
import { registerTracing } from './registerTracing';
import { registerPlugins } from './registerPlugins';
import { registerAgent } from './registerAgent';
import { registerTools } from './registerTools';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths';
import { ILogger } from '../core/interfaces/ILogger';
import { LogLevel } from '../core/infrastructure/ConsoleLogger';

import { AppConfig, defaultConfig } from '../core/config/AppConfig';

/**
 * Bootstrap configuration type
 * Can be full AppConfig, partial config, or undefined (uses defaults)
 */
export type BootstrapConfig = AppConfig;

/**
 * Bootstrap the application
 * Registers all services and ensures infrastructure is ready
 * 
 * @param config - Optional configuration (uses defaults if not provided)
 */
export async function bootstrap(config?: BootstrapConfig): Promise<void> {
  // Merge with defaults
  const fullConfig: AppConfig = config ? { ...defaultConfig(), ...config } : defaultConfig();

  // Store config in container for resolution
  Container.registerInstance(Tokens.AppConfig, fullConfig);

  // 1. Register core services (logger, event bus, platform paths)
  const logLevel =
    fullConfig.logging?.level === 'debug'
      ? LogLevel.DEBUG
      : fullConfig.logging?.level === 'warn'
        ? LogLevel.WARN
        : fullConfig.logging?.level === 'error'
          ? LogLevel.ERROR
          : LogLevel.INFO;
  registerCore(logLevel);

  // Get logger for bootstrap logging
  const logger = Container.resolve<ILogger>(Tokens.ILogger);

  // 2. Ensure directories exist
  const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
  await platformPaths.ensureDirectories();
  logger.info('Platform directories initialized');

  // 3. Register tracing
  registerTracing();
  logger.info('Tracing system initialized');

  // 4. Register slices
  registerPlugins();
  registerTools();
  registerAgent(config);
  logger.info('Service slices registered');

  // 5. Initialize event handlers (cross-slice communication)
  await initializeEventHandlers();
  logger.info('Event handlers initialized');

  logger.info('Bootstrap complete - OpenClaw Lite ready');
}

/**
 * Initialize event handlers for cross-slice communication
 * Slices subscribe to events published by other slices
 */
async function initializeEventHandlers(): Promise<void> {
  // Event handler registration happens here
  // Example: Plugin loaded → Start MCP servers
  // Implementation deferred to respective PBIs
}

/**
 * Shutdown the application
 * Cleans up resources and resets DI container
 */
export function shutdown(): void {
  Container.reset();
}
