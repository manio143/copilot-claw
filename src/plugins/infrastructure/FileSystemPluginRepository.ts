import { IPluginRepository } from '../domain/repositories/IPluginRepository.js';
import { Plugin } from '../domain/entities/Plugin.js';
import { PluginId } from '../domain/value-objects/PluginId.js';
import { PluginManifest } from '../domain/entities/PluginManifest.js';
import { Result } from '../../core/types/Result.js';
import { Option } from '../../core/types/Option.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { PluginError } from '../../core/errors/PluginError.js';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * Filesystem-based plugin repository
 * 
 * Discovers and loads plugins from the filesystem by scanning directories
 * for skill.json manifests. Maintains an in-memory cache of loaded plugins.
 * 
 * @example
 * ```typescript
 * const repository = new FileSystemPluginRepository(
 *   logger,
 *   tracer
 * );
 * 
 * const result = await repository.discoverAll([
 *   '/home/user/.openclaw/skills',
 *   './workspace/skills'
 * ]);
 * ```
 */
export class FileSystemPluginRepository implements IPluginRepository {
  private plugins = new Map<string, Plugin>();

  constructor(
    private readonly logger: ILogger,
    private readonly tracer: ITracer
  ) {}

  /**
   * Discover all plugins in the specified search paths
   */
  async discoverAll(searchPaths: string[]): Promise<Result<Plugin[], Error>> {
    return this.tracer.span('plugin.repository.discoverAll', async (span) => {
      span.setAttribute('plugin.searchPaths', JSON.stringify(searchPaths));

      try {
        const discovered: Plugin[] = [];

        for (const searchPath of searchPaths) {
          this.logger.debug('Scanning for plugins', { path: searchPath });

          const pluginsInPath = await this.discoverInPath(searchPath);
          discovered.push(...pluginsInPath);
        }

        span.setAttribute('plugin.discovered.count', discovered.length);
        this.logger.info('Plugin discovery complete', {
          count: discovered.length,
        });

        return Result.ok(discovered);
      } catch (error) {
        const err = error as Error;
        span.setAttribute('plugin.discovery.error', err.message);
        this.logger.error('Plugin discovery failed', err);
        return Result.fail(err);
      }
    });
  }

  /**
   * Load a plugin from a specific path
   */
  async loadByPath(pluginPath: string): Promise<Result<Plugin, Error>> {
    return this.tracer.span('plugin.repository.loadByPath', async (span) => {
      span.setAttribute('plugin.path', pluginPath);

      try {
        // Read manifest file
        const manifestPath = path.join(pluginPath, 'skill.json');

        this.logger.debug('Loading plugin manifest', { path: manifestPath });

        let manifestContent: string;
        try {
          manifestContent = await fs.readFile(manifestPath, 'utf-8');
        } catch (error) {
          const err = error as NodeJS.ErrnoException;
          if (err.code === 'ENOENT') {
            const notFoundError = new PluginError(
              'MANIFEST_NOT_FOUND',
              `Plugin manifest not found: ${manifestPath}`,
              { manifestPath }
            );
            span.setAttribute('plugin.load.error', 'manifest_not_found');
            return Result.fail(notFoundError);
          }
          throw error;
        }

        // Parse JSON
        let manifestData: unknown;
        try {
          manifestData = JSON.parse(manifestContent);
        } catch (error) {
          const parseError = new PluginError(
            'INVALID_JSON',
            `Invalid JSON in plugin manifest: ${manifestPath}`,
            { manifestPath, error: (error as Error).message }
          );
          span.setAttribute('plugin.load.error', 'invalid_json');
          return Result.fail(parseError);
        }

        // Validate manifest
        const manifestResult = PluginManifest.fromJSON(manifestData);
        if (manifestResult.isFailure()) {
          span.setAttribute('plugin.load.error', 'invalid_manifest');
          return Result.fail(
            new PluginError(
              'INVALID_MANIFEST',
              `Invalid plugin manifest: ${manifestResult.getError().message}`,
              { manifestPath, validationError: manifestResult.getError().message }
            )
          );
        }

        const manifest = manifestResult.getValue();

        // Create plugin ID from manifest name
        const pluginId = PluginId.create(manifest.name);

        // Create plugin entity
        const plugin = Plugin.create(pluginId, manifest, pluginPath, []);

        span.setAttribute('plugin.name', plugin.name);
        span.setAttribute('plugin.version', plugin.version);
        span.setAttribute('plugin.load.success', true);

        this.logger.info('Plugin loaded successfully', {
          name: plugin.name,
          version: plugin.version,
          path: pluginPath,
        });

        return Result.ok(plugin);
      } catch (error) {
        const err = error as Error;
        span.setAttribute('plugin.load.error', 'unexpected_error');
        span.setAttribute('plugin.load.error.message', err.message);
        this.logger.error('Unexpected error loading plugin', err, {
          path: pluginPath,
        });
        return Result.fail(
          new PluginError('LOAD_FAILED', `Failed to load plugin: ${err.message}`, {
            pluginPath,
            error: err.message,
          })
        );
      }
    });
  }

  /**
   * Find a plugin by ID
   */
  async findById(id: PluginId): Promise<Result<Option<Plugin>, Error>> {
    return this.tracer.span('plugin.repository.findById', async (span) => {
      span.setAttribute('plugin.id', id.value);

      try {
        const plugin = this.plugins.get(id.value);

        if (plugin) {
          span.setAttribute('plugin.found', true);
          return Result.ok(Option.some(plugin));
        }

        span.setAttribute('plugin.found', false);
        return Result.ok(Option.none<Plugin>());
      } catch (error) {
        const err = error as Error;
        span.setAttribute('plugin.find.error', err.message);
        this.logger.error('Error finding plugin by ID', err, { id: id.value });
        return Result.fail(err);
      }
    });
  }

  /**
   * Save a plugin to the in-memory cache
   */
  async save(plugin: Plugin): Promise<Result<void, Error>> {
    return this.tracer.span('plugin.repository.save', async (span) => {
      span.setAttribute('plugin.id', plugin.id.value);
      span.setAttribute('plugin.name', plugin.name);

      try {
        this.plugins.set(plugin.id.value, plugin);

        this.logger.debug('Plugin saved to repository', {
          id: plugin.id.value,
          name: plugin.name,
        });

        span.setAttribute('plugin.save.success', true);

        return Result.ok(undefined);
      } catch (error) {
        const err = error as Error;
        span.setAttribute('plugin.save.error', err.message);
        this.logger.error('Error saving plugin', err, { id: plugin.id.value });
        return Result.fail(err);
      }
    });
  }

  /**
   * Get all plugins from the in-memory cache
   */
  async getAll(): Promise<Result<Plugin[], Error>> {
    return this.tracer.span('plugin.repository.getAll', async (span) => {
      try {
        const plugins = Array.from(this.plugins.values());

        span.setAttribute('plugin.count', plugins.length);

        this.logger.debug('Retrieved all plugins', { count: plugins.length });

        return Result.ok(plugins);
      } catch (error) {
        const err = error as Error;
        span.setAttribute('plugin.getAll.error', err.message);
        this.logger.error('Error retrieving all plugins', err);
        return Result.fail(err);
      }
    });
  }

  /**
   * Discover plugins in a specific directory
   * 
   * @private
   * @param searchPath - Directory path to scan
   * @returns Array of discovered plugins
   */
  private async discoverInPath(searchPath: string): Promise<Plugin[]> {
    const plugins: Plugin[] = [];

    try {
      // Check if directory exists
      try {
        await fs.access(searchPath);
      } catch {
        // Directory doesn't exist, skip silently
        this.logger.debug('Search path does not exist, skipping', {
          path: searchPath,
        });
        return plugins;
      }

      // Read directory entries
      const entries = await fs.readdir(searchPath, { withFileTypes: true });

      // Scan each subdirectory for skill.json
      for (const entry of entries) {
        if (!entry.isDirectory()) {
          continue;
        }

        const pluginPath = path.join(searchPath, entry.name);
        const manifestPath = path.join(pluginPath, 'skill.json');

        // Check if skill.json exists
        try {
          await fs.access(manifestPath);
        } catch {
          // No skill.json, skip this directory
          continue;
        }

        // Load plugin
        const result = await this.loadByPath(pluginPath);

        if (result.isSuccess()) {
          plugins.push(result.getValue());
        } else {
          // Log warning but don't fail discovery
          this.logger.warn('Failed to load plugin, skipping', {
            path: pluginPath,
            error: result.getError().message,
          });
        }
      }
    } catch (error) {
      // Log error but don't fail - we want to continue with other paths
      this.logger.error('Error scanning directory', error as Error, {
        path: searchPath,
      });
    }

    return plugins;
  }
}
