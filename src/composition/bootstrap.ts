/**
 * Bootstrap - Main entry point for DI container setup
 */

import { Container, Tokens } from './Container.js';
import { registerCore, registerCoreWithTracing } from './registerCore.js';
import { registerTracing } from './registerTracing.js';
import { registerAgent } from './registerAgent.js';
import { registerTools, initializeTools } from './registerTools.js';
import { registerMCP } from './registerMCP.js';
import { registerMemory } from './registerMemory.js';
import { registerSubAgents } from './registerSubAgents.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths.js';
import { LogLevel } from '../core/infrastructure/ConsoleLogger.js';
import { PlatformPaths } from '../core/infrastructure/PlatformPaths.js';
import { Platform } from '../core/infrastructure/Platform.js';
import { ConfigLoader } from '../core/config/ConfigLoader.js';

import { AppConfig, parseConfig } from '../core/config/AppConfig.js';
import { SessionCleaner } from '../tracing/application/SessionCleaner.js';
import { SessionDirectory } from '../tracing/domain/SessionDirectory.js';
import { installGlobalErrorHandlers } from '../core/infrastructure/ErrorHandlers.js';

/**
 * Bootstrap configuration type
 * Can be full AppConfig, partial config, config file path, or undefined (uses defaults)
 */
export type BootstrapConfig = AppConfig | Partial<AppConfig> | { configPath?: string };

/**
 * Bootstrap options for advanced configuration
 */
export interface BootstrapOptions {
  /**
   * Custom traces directory (for test isolation)
   * If not provided, uses default platform traces directory
   */
  tracesDir?: string;
}

/**
 * Bootstrap the application
 * Registers all services and ensures infrastructure is ready
 * 
 * @param config - Optional configuration object or config file path
 * @param options - Advanced bootstrap options (e.g., custom traces directory for tests)
 * 
 * @example
 * ```typescript
 * // Load from default location (~/.openclaw-lite/config.json)
 * await bootstrap();
 * 
 * // Load from specific file
 * await bootstrap({ configPath: '/path/to/config.json' });
 * 
 * // Use provided config
 * await bootstrap({ logging: { level: 'debug' }, ... });
 * 
 * // Use custom traces directory (for test isolation)
 * await bootstrap(config, { tracesDir: '/tmp/test-traces' });
 * ```
 */
export async function bootstrap(config?: BootstrapConfig, options?: BootstrapOptions): Promise<void> {
  // Initialize platform detection first
  const platform = new Platform();
  
  // Initialize platform paths (needed for config loading)
  const platformPaths = new PlatformPaths(platform);
  await platformPaths.ensureDirectories();

  // Load configuration
  const configLoader = new ConfigLoader(platformPaths);
  let appConfig: AppConfig;

  if (config && 'configPath' in config) {
    // Load from specified file path
    const result = await configLoader.load(config.configPath);
    if (result.isFailure()) {
      throw new Error(`Failed to load config: ${result.getError().message}`);
    }
    appConfig = result.getValue();
  } else if (config) {
    // Parse provided config (apply defaults)
    appConfig = parseConfig(config);
  } else {
    // Load from default location
    const result = await configLoader.load();
    if (result.isFailure()) {
      throw new Error(`Failed to load config: ${result.getError().message}`);
    }
    appConfig = result.getValue();
  }

  // Store config in container for resolution
  Container.registerInstance(Tokens.AppConfig, appConfig);
  Container.registerInstance(Tokens.IPlatform, platform);
  Container.registerInstance(Tokens.IPlatformPaths, platformPaths);

  // 1. Register core services (logger, event bus, process manager, etc.)
  const logLevel =
    appConfig.logging?.level === 'debug'
      ? LogLevel.DEBUG
      : appConfig.logging?.level === 'warn'
        ? LogLevel.WARN
        : appConfig.logging?.level === 'error'
          ? LogLevel.ERROR
          : LogLevel.INFO;
  registerCore(logLevel);

  // Get logger for bootstrap logging
  const logger = Container.resolve<ILogger>(Tokens.ILogger);

  // Install global error handlers early
  installGlobalErrorHandlers(logger);

  logger.info('Platform directories initialized');
  logger.info('Configuration loaded', {
    source: config && 'configPath' in config ? config.configPath : 'default',
  });

  // 2. Register tracing (with optional custom sessions directory for test isolation)
  await registerTracing(options?.tracesDir);
  logger.info('Tracing system initialized');

  // 2a. Session cleanup (fire-and-forget, don't block startup)
  runSessionCleanup().catch(() => { /* logged inside */ });

  // 2b. Register core services that depend on tracing (ProcessManager, CopilotCLI)
  registerCoreWithTracing();
  logger.info('Core services with tracing initialized');

  // 3. Register slices
  registerTools();
  registerMCP();
  await registerMemory();
  registerAgent(appConfig);
  await registerSubAgents();
  logger.info('Service slices registered');

  // 3b. Wire built-in tools now that all factories (incl. IPermissionGuard, ICopilotClient) are registered
  await initializeTools();

  // 4. Initialize event handlers (cross-slice communication)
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

/**
 * Run session directory cleanup (fire-and-forget at startup).
 */
async function runSessionCleanup(): Promise<void> {
  try {
    const logger = Container.resolve<ILogger>(Tokens.ILogger);
    const sessionDir = Container.resolve<SessionDirectory>(Tokens.SessionDirectory);
    const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);

    let maxAgeDays = 30;
    try {
      const appConfig = Container.resolve<AppConfig>(Tokens.AppConfig);
      maxAgeDays = appConfig.tracing?.sessionMaxAgeDays ?? 30;
    } catch { /* default */ }

    const cleaner = new SessionCleaner(
      {
        maxAgeDays,
        sessionsDir: platformPaths.getSessionsDir(),
        currentSessionDir: sessionDir.dirName,
      },
      logger,
    );

    const result = await cleaner.clean();
    if (result.deleted > 0) {
      logger.info('Session cleanup complete', {
        deleted: result.deleted,
        freedBytes: result.freedBytes,
      });
    }
  } catch (err) {
    // Cleanup failure should never crash the app
    try {
      const logger = Container.resolve<ILogger>(Tokens.ILogger);
      logger.warn('Session cleanup failed', { error: err instanceof Error ? err.message : String(err) });
    } catch { /* can't even log — silently ignore */ }
  }
}
