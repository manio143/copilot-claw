/**
 * Register plugin services in DI container
 */

import { Container, Tokens } from './Container.js';
import { IPluginRepository } from '../plugins/domain/repositories/IPluginRepository.js';
import { FileSystemPluginRepository } from '../plugins/infrastructure/FileSystemPluginRepository.js';
import { LoadPluginHandler } from '../plugins/application/commands/LoadPluginHandler.js';
import { ListPluginsHandler } from '../plugins/application/queries/ListPluginsHandler.js';
import { PluginOrchestrator } from '../plugins/application/PluginOrchestrator.js';
import { IPluginOrchestrator } from '../plugins/domain/IPluginOrchestrator.js';
import { PluginDiscoveryService } from '../plugins/application/PluginDiscoveryService.js';
import { PluginManifestValidator } from '../plugins/domain/PluginManifestSchema.js';
import { SkillMdParser } from '../plugins/application/SkillMdParser.js';
import { PluginConflictDetector } from '../plugins/application/PluginConflictDetector.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { ITracer } from '../core/interfaces/ITracer.js';
import { IEventBus } from '../core/interfaces/IEventBus.js';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths.js';
import { IToolRegistry } from '../tools/domain/interfaces/IToolRegistry.js';
import { IUserApprovalProvider } from '../tools/builtin/IUserApprovalProvider.js';
import { AppConfig } from '../core/config/AppConfig.js';
import * as path from 'path';

/**
 * Register plugin slice dependencies
 */
const parseEnvSkillDirs = (): string[] => {
  const envVar = process.env.OPENCLAW_LITE_SKILL_DIRS;
  if (!envVar || envVar.trim() === '') {
    return [];
  }

  const separator = process.platform === 'win32' ? ';' : ':';
  return envVar.split(separator).filter((dir) => dir.trim().length > 0);
};

export async function registerPlugins(): Promise<void> {
  // Resolve configuration and dependencies
  const config = Container.resolve<AppConfig>(Tokens.AppConfig);
  const logger = Container.resolve<ILogger>(Tokens.ILogger);
  const tracer = Container.resolve<ITracer>(Tokens.ITracer);
  const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);

  // Register Phase 1 services (PBI-1.2)
  
  // PluginDiscoveryService - discovers plugins from filesystem
  Container.registerInstance(
    Tokens.IPluginDiscoveryService,
    new PluginDiscoveryService(
      platformPaths,
      logger,
      tracer,
      config.plugins?.searchPaths
    )
  );

  // PluginManifestValidator - validates skill.json with Zod
  Container.registerInstance(
    Tokens.IPluginManifestValidator,
    new PluginManifestValidator(logger, tracer)
  );

  // SkillMdParser - parses SKILL.md files
  Container.registerInstance(
    Tokens.ISkillMdParser,
    new SkillMdParser(logger, tracer)
  );

  // PluginConflictDetector - detects plugin conflicts
  Container.registerInstance(
    Tokens.IPluginConflictDetector,
    new PluginConflictDetector(logger, tracer)
  );

  // Register IPluginRepository → FileSystemPluginRepository (Phase 0)
  Container.registerInstance<IPluginRepository>(
    Tokens.IPluginRepository,
    new FileSystemPluginRepository(logger, tracer)
  );

  // Resolve registered dependencies for handlers
  const pluginRepository = Container.resolve<IPluginRepository>(Tokens.IPluginRepository);
  const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);

  // Register LoadPluginHandler (command handler)
  Container.registerInstance(
    Tokens.LoadPluginHandler,
    new LoadPluginHandler(pluginRepository, eventBus, logger, tracer)
  );

  // Register ListPluginsHandler (query handler)
  Container.registerInstance(
    Tokens.ListPluginsHandler,
    new ListPluginsHandler(pluginRepository, logger, tracer)
  );

  // Resolve handlers for orchestrator
  const loadPluginHandler = Container.resolve<LoadPluginHandler>(Tokens.LoadPluginHandler);
  const listPluginsHandler = Container.resolve<ListPluginsHandler>(Tokens.ListPluginsHandler);

  // Resolve discovery services for orchestrator
  const discoveryService = Container.resolve<PluginDiscoveryService>(Tokens.IPluginDiscoveryService);
  const manifestValidator = Container.resolve<PluginManifestValidator>(Tokens.IPluginManifestValidator);
  const skillMdParser = Container.resolve<SkillMdParser>(Tokens.ISkillMdParser);
  const conflictDetector = Container.resolve<PluginConflictDetector>(Tokens.IPluginConflictDetector);

  // Resolve tool registry (optional - may not be registered yet in bootstrap order)
  let toolRegistry: IToolRegistry | undefined;
  try {
    toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
  } catch {
    // Tool registry not registered yet, that's ok
    logger.debug('Tool registry not available during plugin registration');
  }

  // Try to resolve approval provider (registered by CLI layer)
  let approvalProvider: IUserApprovalProvider | undefined;
  try {
    approvalProvider = Container.resolve<IUserApprovalProvider>(Tokens.IUserApprovalProvider);
  } catch {
    // Not registered — plugin tools will return approval-required status instead
  }

  const envSkillDirs = parseEnvSkillDirs();
  const defaultSkillDir = platformPaths.getSkillsDir();
  const workspaceSkillDir = path.join(platformPaths.getWorkspaceDir(), 'skills');
  const trustedPluginRoots = (config.plugins?.searchPaths?.length
    ? config.plugins.searchPaths
    : [defaultSkillDir, workspaceSkillDir]
  ).concat(envSkillDirs);

  // Register PluginOrchestrator (main facade) - with discovery services (PBI-1.2, Task 2.8)
  const orchestrator = new PluginOrchestrator(
    loadPluginHandler,
    listPluginsHandler,
    pluginRepository,
    discoveryService,
    manifestValidator,
    skillMdParser,
    conflictDetector,
    logger,
    tracer,
    eventBus,
    platformPaths,
    toolRegistry,
    approvalProvider,
    trustedPluginRoots
  );

  Container.registerInstance<IPluginOrchestrator>(
    Tokens.IPluginOrchestrator,
    orchestrator
  );

  // Auto-discover and load plugins if configured
  if (config.plugins?.autoDiscover) {
    logger.info('Auto-discovering plugins...');
    const discoverResult = await orchestrator.discoverAndLoadAll();
    
    if (discoverResult.isSuccess()) {
      const plugins = discoverResult.getValue();
      logger.info(`Auto-discovery complete: ${plugins.length} plugin(s) loaded`, {
        plugins: plugins.map(p => ({ name: p.name, id: p.id.value, version: p.version }))
      });
    } else {
      logger.warn('Plugin auto-discovery failed', {
        error: discoverResult.getError().message
      });
    }
  }

  // Enable hot-reload if configured
  if (config.plugins?.hotReload?.enabled) {
    const result = await orchestrator.enableHotReload();
    if (result.isSuccess()) {
      logger.info('Hot-reload enabled for plugins');
    } else {
      logger.warn('Failed to enable hot-reload', {
        error: result.getError().message
      });
    }
  }

  logger.debug('Plugin slice registered', {
    searchPaths: config.plugins?.searchPaths ?? ['~/.openclaw-lite/skills'],
    autoDiscover: config.plugins?.autoDiscover ?? false,
    hotReloadEnabled: config.plugins?.hotReload?.enabled ?? false,
  });
}
