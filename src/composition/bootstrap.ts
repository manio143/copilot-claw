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

/**
 * Application configuration (simplified for MVP)
 * Full configuration system implemented in PBI-0.10
 */
export interface BootstrapConfig {
  logging?: {
    level?: LogLevel;
  };
}

/**
 * Bootstrap the application
 * Registers all services and ensures infrastructure is ready
 * 
 * @param config - Optional configuration (uses defaults if not provided)
 */
export async function bootstrap(config?: BootstrapConfig): Promise<void> {
  // 1. Register core services (logger, event bus, platform paths)
  const logLevel = config?.logging?.level ?? LogLevel.INFO;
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

  // 4. Register slices (placeholder registrations for now)
  registerPlugins();
  registerTools();
  registerAgent();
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
