/**
 * Plugin Orchestrator
 * 
 * High-level facade for plugin operations.
 * Coordinates commands and queries to provide a clean API for the plugin slice.
 * 
 * @module plugins/application/PluginOrchestrator
 */

import { LoadPluginHandler } from './commands/LoadPluginHandler';
import { LoadPluginCommand } from './commands/LoadPluginCommand';
import { ListPluginsHandler } from './queries/ListPluginsHandler';
import { ListPluginsQuery } from './queries/ListPluginsQuery';
import { IPluginRepository } from '../domain/repositories/IPluginRepository';
import { Plugin } from '../domain/entities/Plugin';
import { PluginId } from '../domain/value-objects/PluginId';
import { PluginManifest } from '../domain/entities/PluginManifest';
import { Result } from '../../core/types/Result';
import { Option } from '../../core/types/Option';
import { IPluginDiscoveryService, DiscoveredPlugin } from './PluginDiscoveryService';
import { PluginManifestValidator } from '../domain/PluginManifestSchema';
import { ISkillMdParser } from './SkillMdParser';
import { IPluginConflictDetector } from './PluginConflictDetector';
import { ILogger } from '../../core/interfaces/ILogger';
import { ITracer } from '../../core/interfaces/ITracer';
import { IEventBus } from '../../core/interfaces/IEventBus';
import { ValidationError } from '../../core/errors/ValidationError';
import * as fs from 'fs/promises';

/**
 * Plugin Orchestrator
 * 
 * Main entry point for plugin operations. Coordinates command and query handlers
 * to provide a clean, high-level API.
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
 * ```
 */
export class PluginOrchestrator {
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
    private readonly eventBus?: IEventBus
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
        // 1. Read and parse manifest
        const manifestContent = await fs.readFile(discovered.manifestPath, 'utf-8');
        const manifestJson = JSON.parse(manifestContent);

        // 2. Validate manifest
        const validationResult = await this.manifestValidator!.validate(manifestJson);
        if (validationResult.isFailure()) {
          span.setStatus('error', 'Validation failed');
          return Result.fail(validationResult.getError());
        }

        const manifestData = validationResult.getValue();

        // 3. Create PluginManifest from validated data
        const manifestResult = PluginManifest.fromJSON(manifestData);
        if (manifestResult.isFailure()) {
          span.setStatus('error', 'Manifest creation failed');
          return Result.fail(manifestResult.getError());
        }

        const manifest = manifestResult.getValue();

        // 4. Parse SKILL.md (optional)
        if (this.skillMdParser) {
          const skillMdResult = await this.skillMdParser.parse(discovered.path);
          // Skill.md is optional, so we don't fail if it's not present
          if (skillMdResult.isSuccess()) {
            const skillMdContent = skillMdResult.getValue();
            this.logger!.debug('SKILL.md parsed', {
              path: discovered.path,
              hasInstructions: !!skillMdContent.instructions,
            });
          }
        }

        // 5. Create Plugin entity
        const pluginId = PluginId.create(manifest.name);
        const plugin = Plugin.create(pluginId, manifest, discovered.path);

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
}
