/**
 * Plugin Orchestrator
 * 
 * High-level facade for plugin operations.
 * Coordinates commands and queries to provide a clean API for the plugin slice.
 * 
 * @module plugins/application/PluginOrchestrator
 */

import { LoadPluginHandler } from './commands/LoadPluginHandler.js';
import { LoadPluginCommand } from './commands/LoadPluginCommand.js';
import { ListPluginsHandler } from './queries/ListPluginsHandler.js';
import { ListPluginsQuery } from './queries/ListPluginsQuery.js';
import { IPluginRepository } from '../domain/repositories/IPluginRepository.js';
import { Plugin } from '../domain/entities/Plugin.js';
import { PluginId } from '../domain/value-objects/PluginId.js';
import { PluginManifest } from '../domain/entities/PluginManifest.js';
import { Result } from '../../core/types/Result.js';
import { Option } from '../../core/types/Option.js';
import { IPluginDiscoveryService, DiscoveredPlugin } from './PluginDiscoveryService.js';
import { PluginManifestValidator } from '../domain/PluginManifestSchema.js';
import { ISkillMdParser } from './SkillMdParser.js';
import { IPluginConflictDetector } from './PluginConflictDetector.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { IEventBus } from '../../core/interfaces/IEventBus.js';
import { ValidationError } from '../../core/errors/ValidationError.js';
import { PluginError } from '../../core/errors/PluginError.js';
import { IPluginWatcher, PluginChangeEvent } from '../domain/IPluginWatcher.js';
import { IPluginOrchestrator } from '../domain/IPluginOrchestrator.js';
import { PluginWatcher } from './PluginWatcher.js';
import { IPlatformPaths } from '../../core/interfaces/IPlatformPaths.js';
import { IToolRegistry } from '../../tools/domain/interfaces/IToolRegistry.js';
import { ITool } from '../../tools/domain/interfaces/ITool.js';
import { IUserApprovalProvider } from '../../tools/builtin/IUserApprovalProvider.js';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * Plugin Orchestrator
 * 
 * Main entry point for plugin operations. Coordinates command and query handlers
 * to provide a clean, high-level API with hot-reload support.
 * 
 * @example
 * ```typescript
 * const orchestrator = new PluginOrchestrator(
 *   loadPluginHandler,
 *   listPluginsHandler,
 *   pluginRepository
 * );
 * 
 * // Load a plugin
 * const loadResult = await orchestrator.loadPlugin('/path/to/plugin');
 * 
 * // List all plugins
 * const listResult = await orchestrator.listPlugins();
 * 
 * // Find a plugin by ID
 * const findResult = await orchestrator.findPlugin(pluginId);
 * 
 * // Discover and load all plugins
 * const discoverResult = await orchestrator.discoverAndLoadAll();
 * 
 * // Enable hot-reload
 * await orchestrator.enableHotReload();
 * ```
 */
export class PluginOrchestrator implements IPluginOrchestrator {
  private pluginWatcher: IPluginWatcher | null = null;
  private hotReloadEnabled = false;

  constructor(
    private readonly loadPluginHandler: LoadPluginHandler,
    private readonly listPluginsHandler: ListPluginsHandler,
    private readonly pluginRepository: IPluginRepository,
    private readonly discoveryService?: IPluginDiscoveryService,
    private readonly manifestValidator?: PluginManifestValidator,
    private readonly skillMdParser?: ISkillMdParser,
    private readonly conflictDetector?: IPluginConflictDetector,
    private readonly logger?: ILogger,
    private readonly tracer?: ITracer,
    private readonly eventBus?: IEventBus,
    private readonly platformPaths?: IPlatformPaths,
    private readonly toolRegistry?: IToolRegistry,
    private readonly approvalProvider?: IUserApprovalProvider,
    private readonly trustedPluginRoots: string[] = []
  ) {}

  /**
   * Load a plugin from a filesystem path
   * 
   * @param pluginPath - Absolute path to plugin directory
   * @returns Result containing loaded Plugin or error
   * 
   * @example
   * ```typescript
   * const result = await orchestrator.loadPlugin('/plugins/weather');
   * 
   * if (result.isSuccess()) {
   *   const plugin = result.getValue();
   *   console.log(`Loaded: ${plugin.name} v${plugin.version}`);
   * }
   * ```
   */
  async loadPlugin(pluginPath: string): Promise<Result<Plugin, Error>> {
    const command = new LoadPluginCommand(pluginPath);
    return this.loadPluginHandler.handle(command);
  }

  /**
   * List all loaded plugins
   * 
   * @returns Result containing array of plugins or error
   * 
   * @example
   * ```typescript
   * const result = await orchestrator.listPlugins();
   * 
   * if (result.isSuccess()) {
   *   const plugins = result.getValue();
   *   plugins.forEach(p => console.log(`${p.name}: ${p.description}`));
   * }
   * ```
   */
  async listPlugins(): Promise<Result<Plugin[], Error>> {
    const query = new ListPluginsQuery();
    return this.listPluginsHandler.handle(query);
  }

  /**
   * Find a plugin by its unique identifier
   * 
   * @param id - Plugin identifier (or string name)
   * @returns Result containing Option with plugin or none if not found
   * 
   * @example
   * ```typescript
   * const result = await orchestrator.findPlugin(pluginId);
   * 
   * if (result.isSuccess()) {
   *   const pluginOption = result.getValue();
   *   pluginOption.match(
   *     (plugin) => console.log(`Found: ${plugin.name}`),
   *     () => console.log('Plugin not found')
   *   );
   * }
   * ```
   */
  async findPlugin(id: PluginId | string): Promise<Result<Option<Plugin>, Error>> {
    const pluginId = typeof id === 'string' ? PluginId.create(id) : id;
    return this.pluginRepository.findById(pluginId);
  }

  /**
   * Discovers, validates, and loads all plugins from configured locations.
   * 
   * Workflow:
   * 1. Discover plugins from multiple directories
   * 2. Load and validate manifests
   * 3. Parse SKILL.md files
   * 4. Detect conflicts
   * 5. Load plugins into repository
   * 6. Register tools with tool registry
   * 
   * @returns Result with loaded plugins or error
   * 
   * @example
   * ```typescript
   * const result = await orchestrator.discoverAndLoadAll();
   * 
   * if (result.isSuccess()) {
   *   const plugins = result.getValue();
   *   console.log(`Loaded ${plugins.length} plugins`);
   * }
   * ```
   */
  async discoverAndLoadAll(): Promise<Result<Plugin[], Error>> {
    // Check if discovery services are available
    if (!this.discoveryService || !this.manifestValidator || !this.conflictDetector) {
      return Result.fail(
        new Error('Plugin discovery services not configured')
      );
    }

    if (!this.logger || !this.tracer || !this.eventBus) {
      return Result.fail(
        new Error('Required dependencies (logger, tracer, eventBus) not configured')
      );
    }

    return this.tracer.span('PluginOrchestrator.discoverAndLoadAll', async (span) => {
      try {
        // 1. Discover plugins
        this.logger!.info('Starting plugin discovery...');
        const discoveryResult = await this.discoveryService!.discoverFromConfig();

        if (discoveryResult.isFailure()) {
          span.setStatus('error', discoveryResult.getError().message);
          return Result.fail(discoveryResult.getError());
        }

        const discovered = discoveryResult.getValue();
        this.logger!.info(`Discovered ${discovered.length} potential plugins`);

        // 2. Load and validate each plugin
        const plugins: Plugin[] = [];
        const errors: Array<{ path: string; error: Error }> = [];

        for (const discoveredPlugin of discovered) {
          const loadResult = await this.loadAndValidatePlugin(discoveredPlugin);

          if (loadResult.isSuccess()) {
            plugins.push(loadResult.getValue());
          } else {
            this.logger!.warn(`Failed to load plugin at ${discoveredPlugin.path}`, {
              error: loadResult.getError().message,
            });
            errors.push({ path: discoveredPlugin.path, error: loadResult.getError() });
          }
        }

        this.logger!.info(`Successfully loaded ${plugins.length}/${discovered.length} plugins`);

        // 3. Detect conflicts
        const conflictResult = await this.conflictDetector!.detectConflicts(plugins);

        if (conflictResult.isFailure()) {
          span.setStatus('error', conflictResult.getError().message);
          return Result.fail(conflictResult.getError());
        }

        const conflicts = conflictResult.getValue();
        if (conflicts.length > 0) {
          this.logger!.error(`Detected ${conflicts.length} plugin conflicts`, undefined, { conflicts });
          span.setStatus('error', 'Plugin conflicts detected');
          return Result.fail(
            new ValidationError('PLUGIN_CONFLICTS', 'Plugin conflicts detected', { conflicts })
          );
        }

        // 4. Register plugins in repository
        for (const plugin of plugins) {
          await this.pluginRepository.save(plugin);
        }

        // 5. Publish event
        await this.eventBus!.publish({
          eventName: 'plugins.discovered',
          occurredAt: new Date(),
          payload: { count: plugins.length, plugins: plugins.map(p => p.id.value) },
        });

        span.setStatus('ok');
        this.logger!.info('Plugin discovery and loading complete');

        return Result.ok(plugins);

      } catch (error) {
        const err = error as Error;
        span.addEvent('error', { message: err.message });
        span.setStatus('error', err.message);
        return Result.fail(err);
      }
    });
  }

  /**
   * Loads and validates a single discovered plugin.
   * Internal helper method for discoverAndLoadAll.
   * 
   * @param discovered - Discovered plugin information
   * @returns Result containing loaded Plugin or error
   */
  private async loadAndValidatePlugin(
    discovered: DiscoveredPlugin
  ): Promise<Result<Plugin, Error>> {
    // Type guard - these are checked in discoverAndLoadAll
    if (!this.manifestValidator || !this.tracer || !this.logger) {
      return Result.fail(new Error('Required services not configured'));
    }

    return this.tracer.span('PluginOrchestrator.loadAndValidatePlugin', async (span) => {
      span.setAttribute('plugin.path', discovered.path);

      try {
        if (!this.isTrustedPluginPath(discovered.path)) {
          return Result.fail(new Error(
            `Plugin path "${discovered.path}" is not within trusted plugin directories`
          ));
        }

        let manifest: PluginManifest;

        if (discovered.manifestPath) {
          // Traditional path: read and validate skill.json
          const manifestContent = await fs.readFile(discovered.manifestPath, 'utf-8');
          const manifestJson = JSON.parse(manifestContent);

          const validationResult = await this.manifestValidator!.validate(manifestJson);
          if (validationResult.isFailure()) {
            span.setStatus('error', 'Validation failed');
            return Result.fail(validationResult.getError());
          }

          const manifestResult = PluginManifest.fromJSON(validationResult.getValue());
          if (manifestResult.isFailure()) {
            span.setStatus('error', 'Manifest creation failed');
            return Result.fail(manifestResult.getError());
          }

          manifest = manifestResult.getValue();
        } else if (discovered.skillMdPath && this.skillMdParser) {
          // SKILL.md-only path: derive manifest from frontmatter
          const skillMdResult = await this.skillMdParser.parse(discovered.path);
          if (skillMdResult.isFailure()) {
            span.setStatus('error', 'SKILL.md parse failed');
            return Result.fail(skillMdResult.getError());
          }

          const skillMd = skillMdResult.getValue();
          if (!skillMd.frontmatter?.name) {
            span.setStatus('error', 'SKILL.md missing name in frontmatter');
            return Result.fail(new Error(
              `SKILL.md at ${discovered.path} must have a 'name' field in YAML frontmatter`
            ));
          }

          const fm = skillMd.frontmatter;
          const manifestResult = PluginManifest.fromJSON({
            name: fm.name,
            version: fm.version ?? '1.0.0',
            type: 'skill',
            description: fm.description,
            author: fm.author,
            license: fm.license,
            skill: {
              instructions: skillMd.rawContent,
            },
          });
          if (manifestResult.isFailure()) {
            span.setStatus('error', 'Manifest creation from frontmatter failed');
            return Result.fail(manifestResult.getError());
          }

          manifest = manifestResult.getValue();
          this.logger!.info(`Loaded skill from SKILL.md frontmatter: ${fm.name}`, {
            path: discovered.path,
          });
        } else {
          return Result.fail(new Error(
            `Plugin at ${discovered.path} has neither skill.json nor parseable SKILL.md`
          ));
        }

        // Parse SKILL.md if not already done (for skill.json plugins)
        if (discovered.manifestPath && this.skillMdParser) {
          const skillMdResult = await this.skillMdParser.parse(discovered.path);
          if (skillMdResult.isSuccess()) {
            const skillMdContent = skillMdResult.getValue();
            this.logger!.debug('SKILL.md parsed', {
              path: discovered.path,
              hasInstructions: !!skillMdContent.instructions,
            });
          }
        }

        // 5. Create tools from manifest definitions
        const pluginId = PluginId.create(manifest.name);
        let tools: ITool[] = [];
        
        if (manifest.tools.length > 0) {
          // Import PluginToolFactory dynamically to avoid circular dependency
          const { PluginToolFactory } = await import('./PluginToolFactory.js');
          const toolFactory = new PluginToolFactory(
            this.logger!,
            this.tracer!,
            this.approvalProvider,
            this.trustedPluginRoots
          );
          
          const toolsResult = await toolFactory.createTools(
            manifest.tools,
            pluginId,
            discovered.path
          );
          
          if (toolsResult.isSuccess()) {
            tools = toolsResult.getValue();
            this.logger!.info(`Created ${tools.length} tool(s) for plugin '${manifest.name}'`);
            
            // 6. Register tools with tool registry if available
            if (this.toolRegistry) {
              for (const tool of tools) {
                const registerResult = await this.toolRegistry.register(tool);
                if (registerResult.isFailure()) {
                  this.logger!.warn(`Failed to register tool '${tool.name}'`, {
                    error: registerResult.getError().message,
                    pluginId: pluginId.value,
                  });
                } else {
                  this.logger!.debug(`Registered tool '${tool.name}'`, {
                    pluginId: pluginId.value,
                  });
                }
              }
            }
          } else {
            this.logger!.warn('Failed to create tools from manifest', {
              pluginId: pluginId.value,
              error: toolsResult.getError().message,
            });
          }
        }

        // 7. Create Plugin entity with tools
        const plugin = Plugin.create(pluginId, manifest, discovered.path, tools);

        span.setStatus('ok');
        return Result.ok(plugin);

      } catch (error) {
        const err = error as Error;
        span.addEvent('error', { message: err.message });
        span.setStatus('error', err.message);
        return Result.fail(err);
      }
    });
  }

  /**
   * Enable hot-reload by watching plugin directories
   */
  async enableHotReload(): Promise<Result<void, PluginError>> {
    if (!this.logger || !this.tracer) {
      return Result.fail(
        new PluginError(
          'HOT_RELOAD_ENABLE_FAILED',
          'Required dependencies (logger, tracer) not configured'
        )
      );
    }

    return await this.tracer.span('PluginOrchestrator.enableHotReload', async (span) => {
      try {
        if (this.hotReloadEnabled) {
          span.addEvent('hot_reload.already_enabled');
          this.logger!.warn('Hot-reload already enabled');
          return Result.ok(undefined);
        }

        // Create watcher
        this.pluginWatcher = new PluginWatcher(this.logger!, this.tracer!);

        // Register change callback
        this.pluginWatcher.onChange((event) => {
          this.handlePluginChange(event);
        });

        // Get search paths
        const searchPaths = await this.getSearchPaths();
        if (searchPaths.length === 0) {
          return Result.fail(
            new PluginError(
              'HOT_RELOAD_NO_PATHS',
              'No plugin directories configured to watch'
            )
          );
        }

        // Start watching all search paths
        const startResult = await this.pluginWatcher.start(searchPaths);

        if (startResult.isFailure()) {
          return Result.fail(
            new PluginError(
              'HOT_RELOAD_START_FAILED',
              `Failed to start watcher: ${startResult.getError().message}`
            )
          );
        }

        this.hotReloadEnabled = true;

        this.logger!.info('Hot-reload enabled', {
          directories: searchPaths.length,
        });

        span.addEvent('hot_reload.enabled', {
          'hot_reload.directories.count': searchPaths.length,
        });
        span.setStatus('ok');

        return Result.ok(undefined);

      } catch (error: any) {
        span.setStatus('error', error.message);

        return Result.fail(
          new PluginError(
            'HOT_RELOAD_ENABLE_FAILED',
            `Failed to enable hot-reload: ${error.message}`
          )
        );
      }
    });
  }

  /**
   * Disable hot-reload and stop watching
   */
  async disableHotReload(): Promise<Result<void, PluginError>> {
    if (!this.logger || !this.tracer) {
      return Result.fail(
        new PluginError(
          'HOT_RELOAD_DISABLE_FAILED',
          'Required dependencies (logger, tracer) not configured'
        )
      );
    }

    return await this.tracer.span('PluginOrchestrator.disableHotReload', async (span) => {
      try {
        if (!this.pluginWatcher) {
          span.addEvent('hot_reload.not_enabled');
          return Result.ok(undefined);
        }

        await this.pluginWatcher.stop();
        this.pluginWatcher = null;
        this.hotReloadEnabled = false;

        this.logger!.info('Hot-reload disabled');
        span.addEvent('hot_reload.disabled');
        span.setStatus('ok');

        return Result.ok(undefined);

      } catch (error: any) {
        span.setStatus('error', error.message);

        return Result.fail(
          new PluginError(
            'HOT_RELOAD_DISABLE_FAILED',
            `Failed to disable hot-reload: ${error.message}`
          )
        );
      }
    });
  }

  /**
   * Check if it's safe to reload (no active operations)
   * For Phase 1, always allow reload since plugins are stateless
   * Future: Check for active plugin operations
   */
  private canReloadSafely(): boolean {
    // For now, always allow reload
    // Future: Check for active plugin operations
    return true;
  }

  /**
   * Preserve state before reload
   * Emits pre-reload event so agent session can prepare
   */
  private async preserveStateBeforeReload(pluginId: string): Promise<void> {
    if (!this.tracer) {
      return;
    }

    return await this.tracer.span('PluginOrchestrator.preserveStateBeforeReload', async (span) => {
      span.setAttribute('plugin.id', pluginId);

      // Emit pre-reload event so agent session can prepare
      if (this.eventBus) {
        await this.eventBus.publish({
          eventName: 'plugin.before_reload',
          occurredAt: new Date(),
          payload: { pluginId },
        });
      }

      // Wait a brief moment for event handlers
      await new Promise(resolve => setTimeout(resolve, 100));

      span.addEvent('state.preserved');
      span.setStatus('ok');
    });
  }

  /**
   * Restore state after reload
   * Emits post-reload event so agent session can adapt
   */
  private async restoreStateAfterReload(pluginId: string): Promise<void> {
    if (!this.tracer) {
      return;
    }

    return await this.tracer.span('PluginOrchestrator.restoreStateAfterReload', async (span) => {
      span.setAttribute('plugin.id', pluginId);

      // Emit post-reload event so agent session can adapt
      if (this.eventBus) {
        await this.eventBus.publish({
          eventName: 'plugin.after_reload',
          occurredAt: new Date(),
          payload: { pluginId },
        });
      }

      span.addEvent('state.restored');
      span.setStatus('ok');
    });
  }

  /**
   * Reload a specific plugin by path
   */
  async reloadPlugin(pluginPath: string): Promise<Result<void, PluginError>> {
    if (!this.logger || !this.tracer) {
      return Result.fail(
        new PluginError(
          'PLUGIN_RELOAD_FAILED',
          'Required dependencies (logger, tracer) not configured'
        )
      );
    }

    return await this.tracer.span('PluginOrchestrator.reloadPlugin', async (span) => {
      try {
        span.setAttribute('plugin.reload.path', pluginPath);

        // Find plugin directory from file path
        const pluginDir = await this.findPluginDirectory(pluginPath);
        if (!pluginDir) {
          const error = new PluginError(
            'PLUGIN_DIR_NOT_FOUND',
            `Could not find plugin directory for path: ${pluginPath}`
          );
          span.setStatus('error', error.message);
          return Result.fail(error);
        }

        span.setAttribute('plugin.reload.directory', pluginDir);

        // Find existing plugin by directory
        const allPluginsResult = await this.pluginRepository.getAll();
        if (allPluginsResult.isFailure()) {
          return Result.fail(
            new PluginError(
              'PLUGIN_RELOAD_FAILED',
              `Failed to get plugins: ${allPluginsResult.getError().message}`
            )
          );
        }

        const existingPlugin = allPluginsResult
          .getValue()
          .find((p) => p.path === pluginDir);

        if (!existingPlugin) {
          span.addEvent('plugin.not_loaded');
          // Plugin wasn't loaded yet, try to load it
          return await this.loadPluginFromDirectory(pluginDir);
        }

        const pluginId = existingPlugin.id.value;
        span.setAttribute('plugin.id', pluginId);
        span.setAttribute('plugin.name', existingPlugin.name);

        // Check if safe to reload
        if (!this.canReloadSafely()) {
          const error = new PluginError(
            'PLUGIN_RELOAD_BLOCKED',
            'Cannot reload plugin: active operations in progress'
          );
          span.setStatus('error', error.message);
          return Result.fail(error);
        }

        // Preserve state before reload
        await this.preserveStateBeforeReload(pluginId);

        // Unload existing plugin
        const unloadResult = await this.unloadPlugin(existingPlugin.id);
        if (unloadResult.isFailure()) {
          return unloadResult;
        }

        // Reload plugin
        const reloadResult = await this.loadPluginFromDirectory(pluginDir);
        if (reloadResult.isFailure()) {
          // Reload failed - try to restore old plugin
          if (this.logger) {
            this.logger.warn('Plugin reload failed, attempting to restore previous version', {
              pluginId,
              directory: pluginDir
            });
          }
          
          // Try to restore old plugin (best effort)
          const restoreResult = await this.loadPluginFromDirectory(pluginDir);
          if (restoreResult.isFailure()) {
            if (this.logger) {
              this.logger.error('Failed to restore previous plugin version', restoreResult.getError());
            }
          }
          
          return reloadResult;
        }

        // Restore state after reload
        await this.restoreStateAfterReload(pluginId);

        // Publish reload event
        if (this.eventBus) {
          await this.eventBus.publish({
            eventName: 'plugin.reloaded',
            occurredAt: new Date(),
            payload: {
              pluginId: pluginId,
              pluginName: existingPlugin.name,
              directory: pluginDir,
            },
          });
        }

        span.addEvent('plugin.reloaded', {
          'plugin.id': pluginId,
          'plugin.name': existingPlugin.name,
        });
        span.setStatus('ok');

        return Result.ok(undefined);

      } catch (error: any) {
        span.setStatus('error', error.message);

        return Result.fail(
          new PluginError(
            'PLUGIN_RELOAD_FAILED',
            `Failed to reload plugin: ${error.message}`
          )
        );
      }
    });
  }

  /**
   * Check if hot-reload is currently enabled
   */
  isHotReloadEnabled(): boolean {
    return this.hotReloadEnabled;
  }

  /**
   * Handle plugin file change event
   * Called by PluginWatcher when a file changes
   */
  private handlePluginChange(event: PluginChangeEvent): void {
    if (!this.logger || !this.tracer) {
      return;
    }

    this.tracer.span('PluginOrchestrator.handlePluginChange', async (span) => {
      try {
        span.setAttribute('plugin.change.type', event.type);
        span.setAttribute('plugin.change.path', event.path);
        
        this.logger!.info('Plugin file changed, reloading...', {
          type: event.type,
          path: event.path
        });
        
        // Reload plugin asynchronously (don't block watcher callback)
        const result = await this.reloadPlugin(event.path);
        
        if (result.isFailure()) {
          const error = result.getError();
          this.logger!.error('Failed to reload plugin', error instanceof Error ? error : undefined, {
            path: event.path,
            errorCode: error.code,
            errorMessage: error.message
          });
          
          span.setStatus('error', error.message);
          span.setAttribute('error.code', error.code);
          
          // Emit reload failure event
          if (this.eventBus) {
            await this.eventBus.publish({
              eventName: 'plugin.reload_failed',
              occurredAt: new Date(),
              payload: {
                path: event.path,
                error: error.message,
                code: error.code
              }
            });
          }
        } else {
          this.logger!.info('Plugin reloaded successfully', {
            path: event.path
          });
          
          span.setStatus('ok');
        }
        
      } catch (error: any) {
        this.logger!.error('Unexpected error in handlePluginChange', error instanceof Error ? error : undefined, {
          path: event.path
        });
        
        span.setStatus('error', error instanceof Error ? error.message : 'Unknown error');
      }
    });
  }

  /**
   * Find plugin directory from a file path
   * Walks up the directory tree looking for skill.json or SKILL.md
   */
  private async findPluginDirectory(filePath: string): Promise<string | null> {
    let dir = path.dirname(filePath);

    // Walk up max 5 levels
    for (let i = 0; i < 5; i++) {
      // Check for skill.json or SKILL.md
      for (const marker of ['skill.json', 'SKILL.md']) {
        const markerPath = path.join(dir, marker);
        try {
          await fs.access(markerPath);
          return dir;
        } catch {
          // File doesn't exist, continue
        }
      }

      const parentDir = path.dirname(dir);
      if (parentDir === dir) {
        // Reached root
        break;
      }
      dir = parentDir;
    }

    return null;
  }

  /**
   * Get all search paths from configured locations
   */
  private async getSearchPaths(): Promise<string[]> {
    if (!this.platformPaths) {
      return [];
    }

    const paths: string[] = [];

    // Get default skills directory
    const defaultSkillsDir = this.platformPaths.getSkillsDir();
    paths.push(defaultSkillsDir);

    // TODO: Add config-based search paths when config is available
    // For now, just use default

    return paths;
  }

  /**
   * Load a single plugin from directory
   */
  private async loadPluginFromDirectory(directory: string): Promise<Result<void, PluginError>> {
    if (!this.discoveryService || !this.tracer || !this.logger) {
      return Result.fail(
        new PluginError(
          'PLUGIN_LOAD_FAILED',
          'Required services not configured'
        )
      );
    }

    return await this.tracer.span('PluginOrchestrator.loadPluginFromDirectory', async (span) => {
      span.setAttribute('plugin.directory', directory);

      // Use discovery service to load this specific directory
      const discoverResult = await this.discoveryService!.discover([directory]);
      if (discoverResult.isFailure()) {
        return Result.fail(
          new PluginError(
            'PLUGIN_DISCOVERY_FAILED',
            `Failed to discover plugin: ${discoverResult.getError().message}`
          )
        );
      }

      const discovered = discoverResult.getValue();
      if (discovered.length === 0) {
        const error = new PluginError(
          'PLUGIN_NOT_FOUND',
          `No plugin found in directory: ${directory}`
        );
        span.setStatus('error', error.message);
        return Result.fail(error);
      }

      // Load and validate the plugin
      const loadResult = await this.loadAndValidatePlugin(discovered[0]);
      if (loadResult.isFailure()) {
        return Result.fail(
          new PluginError(
            'PLUGIN_LOAD_FAILED',
            `Failed to load plugin: ${loadResult.getError().message}`
          )
        );
      }

      const plugin = loadResult.getValue();

      // Save to repository
      await this.pluginRepository.save(plugin);

      // Register tools if available and tool registry exists
      if (this.toolRegistry && plugin.tools && plugin.tools.length > 0) {
        for (const tool of plugin.tools) {
          // Check if tool implements ITool interface
          if (this.isITool(tool)) {
            const registerResult = await this.toolRegistry.register(tool as ITool);
            if (registerResult.isFailure()) {
              this.logger!.warn('Failed to register tool', {
                toolName: (tool as ITool).name,
                pluginId: plugin.id.value,
                error: registerResult.getError().message,
              });
            }
          }
        }
      }

      // Publish event
      if (this.eventBus) {
        await this.eventBus.publish({
          eventName: 'plugin.loaded',
          occurredAt: new Date(),
          payload: { plugin: plugin.id.value },
        });
      }

      span.addEvent('plugin.loaded', {
        'plugin.id': plugin.id.value,
        'plugin.name': plugin.name,
      });
      span.setStatus('ok');

      return Result.ok(undefined);
    });
  }

  /**
   * Type guard to check if an object implements ITool
   */
  private isITool(obj: unknown): obj is ITool {
    if (typeof obj !== 'object' || obj === null) {
      return false;
    }
    const tool = obj as any;
    return (
      typeof tool.name === 'string' &&
      typeof tool.description === 'string' &&
      typeof tool.schema === 'object' &&
      tool.pluginId !== undefined &&
      typeof tool.execute === 'function'
    );
  }

  private isTrustedPluginPath(pluginPath: string): boolean {
    if (this.trustedPluginRoots.length === 0) {
      return false;
    }

    return this.trustedPluginRoots.some((root) => {
      return this.isPathWithinRoot(pluginPath, root);
    });
  }

  private isPathWithinRoot(targetPath: string, rootPath: string): boolean {
    const normalizedRoot = path.resolve(rootPath);
    const normalizedTarget = path.resolve(targetPath);
    return normalizedTarget === normalizedRoot
      ? true
      : normalizedTarget.startsWith(normalizedRoot + path.sep);
  }

  /**
   * Unload a plugin by ID
   */
  private async unloadPlugin(pluginId: PluginId): Promise<Result<void, PluginError>> {
    if (!this.tracer || !this.logger) {
      return Result.fail(
        new PluginError(
          'PLUGIN_UNLOAD_FAILED',
          'Required services not configured'
        )
      );
    }

    return await this.tracer.span('PluginOrchestrator.unloadPlugin', async (span) => {
      span.setAttribute('plugin.id', pluginId.value);

      // Get all plugins
      const allPluginsResult = await this.pluginRepository.getAll();
      if (allPluginsResult.isFailure()) {
        return Result.fail(
          new PluginError(
            'PLUGIN_UNLOAD_FAILED',
            `Failed to get plugins: ${allPluginsResult.getError().message}`
          )
        );
      }

      const plugins = allPluginsResult.getValue();
      const plugin = plugins.find((p) => p.id.equals(pluginId));

      if (!plugin) {
        const error = new PluginError(
          'PLUGIN_NOT_LOADED',
          `Plugin not found: ${pluginId.value}`
        );
        span.setStatus('error', error.message);
        return Result.fail(error);
      }

      // Note: FileSystemPluginRepository doesn't have a delete method yet
      // For now, we just publish the unloaded event
      // TODO: Add delete method to IPluginRepository in future PBI

      // Unregister tools if tool registry exists
      if (this.toolRegistry) {
        const toolsResult = await this.toolRegistry.listByPlugin(pluginId);
        if (toolsResult.isSuccess()) {
          const tools = toolsResult.getValue();
          for (const tool of tools) {
            const unregisterResult = await this.toolRegistry.unregister(tool.name);
            if (unregisterResult.isFailure()) {
              this.logger!.warn('Failed to unregister tool', {
                toolName: tool.name,
                pluginId: pluginId.value,
                error: unregisterResult.getError().message,
              });
            }
          }
        }
      }

      // Publish event
      if (this.eventBus) {
        await this.eventBus.publish({
          eventName: 'plugin.unloaded',
          occurredAt: new Date(),
          payload: {
            pluginId: pluginId.value,
            pluginName: plugin.name,
          },
        });
      }

      span.addEvent('plugin.unloaded', {
        'plugin.id': pluginId.value,
        'plugin.name': plugin.name,
      });
      span.setStatus('ok');

      this.logger!.info('Plugin unloaded', {
        pluginId: pluginId.value,
        pluginName: plugin.name,
      });

      return Result.ok(undefined);
    });
  }
}
