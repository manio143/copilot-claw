import { ITracer } from '../../core/interfaces/ITracer.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { IPlatformPaths } from '../../core/interfaces/IPlatformPaths.js';
import { Result } from '../../core/types/Result.js';
import { PluginError } from '../../core/errors/PluginError.js';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * Discovered plugin information
 */
export interface DiscoveredPlugin {
  /** Absolute path to plugin directory */
  path: string;

  /** Absolute path to skill.json manifest (if present) */
  manifestPath?: string;

  /** Absolute path to SKILL.md (if present) */
  skillMdPath?: string;
}

/**
 * Plugin discovery service interface
 * 
 * Responsible for scanning directories and discovering plugins.
 */
export interface IPluginDiscoveryService {
  /**
   * Discover plugins in the specified directories
   * 
   * @param directories - Array of directory paths to scan
   * @returns Result containing array of discovered plugins
   */
  discover(directories: string[]): Promise<Result<DiscoveredPlugin[], PluginError>>;

  /**
   * Discover plugins from config-specified and default locations
   * 
   * Scans:
   * - Default locations from PlatformPaths
   * - Config-specified directories
   * - Environment variable OPENCLAW_LITE_SKILL_DIRS
   * 
   * @returns Result containing array of discovered plugins
   */
  discoverFromConfig(): Promise<Result<DiscoveredPlugin[], PluginError>>;
}

/**
 * Plugin discovery service implementation
 * 
 * Scans filesystem directories for plugin manifests (skill.json).
 * Handles errors gracefully and supports multiple search paths.
 * 
 * @example
 * ```typescript
 * const service = new PluginDiscoveryService(
 *   platformPaths,
 *   logger,
 *   tracer
 * );
 * 
 * const result = await service.discoverFromConfig();
 * if (result.isSuccess()) {
 *   const plugins = result.getValue();
 *   console.log(`Found ${plugins.length} plugins`);
 * }
 * ```
 */
export class PluginDiscoveryService implements IPluginDiscoveryService {
  constructor(
    private readonly platformPaths: IPlatformPaths,
    private readonly logger: ILogger,
    private readonly tracer: ITracer,
    private readonly configSearchPaths?: string[]
  ) {}

  /**
   * Discover plugins in the specified directories
   */
  async discover(directories: string[]): Promise<Result<DiscoveredPlugin[], PluginError>> {
    return this.tracer.span('plugin.discovery.discover', async (span) => {
      span.setAttribute('plugin.discovery.directories', JSON.stringify(directories));
      span.setAttribute('plugin.discovery.directoryCount', directories.length);

      this.logger.info('Starting plugin discovery', {
        directories,
        directoryCount: directories.length,
      });

      try {
        const discovered: DiscoveredPlugin[] = [];
        const errors: string[] = [];

        // Scan each directory
        for (const directory of directories) {
          this.logger.debug('Scanning directory for plugins', { directory });

          try {
            const pluginsInDir = await this.discoverInDirectory(directory);
            discovered.push(...pluginsInDir);
            
            // Add event for successful directory scan
            span.addEvent('plugin.discovery.directory.scanned', {
              'directory.path': directory,
              'plugins.found': pluginsInDir.length
            });

            this.logger.debug('Directory scan complete', {
              directory,
              found: pluginsInDir.length,
            });
          } catch (error) {
            const err = error as Error;
            this.logger.warn('Failed to scan directory', {
              directory,
              error: err.message,
            });
            errors.push(`${directory}: ${err.message}`);
            // Continue scanning other directories
          }
        }

        span.setAttribute('plugin.discovery.found', discovered.length);
        span.setAttribute('plugin.discovery.errors', errors.length);

        if (errors.length > 0) {
          span.addEvent('plugin.discovery.partialFailure', { errors: JSON.stringify(errors) });
        }

        this.logger.info('Plugin discovery complete', {
          found: discovered.length,
          errors: errors.length,
          paths: discovered.map(p => p.path),
        });

        return Result.ok(discovered);
      } catch (error) {
        const err = error as Error;
        span.setAttribute('plugin.discovery.error', err.message);
        this.logger.error('Plugin discovery failed', err);

        return Result.fail(
          new PluginError(
            'PLUGIN_DISCOVERY_FAILED',
            `Plugin discovery failed: ${err.message}`,
            { error: err.message }
          )
        );
      }
    });
  }

  /**
   * Discover plugins from config and default locations
   */
  async discoverFromConfig(): Promise<Result<DiscoveredPlugin[], PluginError>> {
    return this.tracer.span('plugin.discovery.discoverFromConfig', async (span) => {
      try {
        const directories: string[] = [];

        // If config searchPaths are provided, use ONLY those (for test isolation)
        if (this.configSearchPaths && this.configSearchPaths.length > 0) {
          directories.push(...this.configSearchPaths);
          
          // Also check environment variable
          const envDirs = this.parseEnvSkillDirs();
          directories.push(...envDirs);

          span.setAttribute('plugin.discovery.allPaths', JSON.stringify(directories));
          this.logger.info('Discovering plugins from configured paths', {
            configPaths: this.configSearchPaths,
            envPaths: envDirs,
            totalPaths: directories.length,
          });
        } else {
          // Use default locations from PlatformPaths
          const skillsDir = this.platformPaths.getSkillsDir();
          const workspaceSkillsDir = path.join(this.platformPaths.getWorkspaceDir(), 'skills');

          directories.push(skillsDir, workspaceSkillsDir);

          // Also check environment variable
          const envDirs = this.parseEnvSkillDirs();
          directories.push(...envDirs);

          // Log all search paths
          span.setAttribute('plugin.discovery.allPaths', JSON.stringify(directories));
          this.logger.info('Discovering plugins from config and defaults', {
            defaultPaths: [skillsDir, workspaceSkillsDir],
            envPaths: envDirs,
            totalPaths: directories.length,
          });
        }

        // Discover from all directories
        return this.discover(directories);
      } catch (error) {
        const err = error as Error;
        span.setAttribute('plugin.discovery.error', err.message);
        this.logger.error('Failed to discover from config', err);

        return Result.fail(
          new PluginError(
            'PLUGIN_DISCOVERY_CONFIG_FAILED',
            `Failed to discover plugins from config: ${err.message}`,
            { error: err.message }
          )
        );
      }
    });
  }

  /**
   * Parse skill directories from environment variable
   * 
   * Reads OPENCLAW_LITE_SKILL_DIRS and splits by platform-specific separator
   */
  private parseEnvSkillDirs(): string[] {
    const envVar = process.env.OPENCLAW_LITE_SKILL_DIRS;
    if (!envVar || envVar.trim() === '') {
      return [];
    }

    // Platform-specific separator: ; on Windows, : on Unix
    const separator = process.platform === 'win32' ? ';' : ':';
    const dirs = envVar.split(separator).filter(dir => dir.trim().length > 0);

    this.logger.debug('Parsed skill directories from environment', {
      envVar,
      separator,
      directories: dirs,
    });

    return dirs;
  }

  /**
   * Discover plugins in a single directory
   * 
   * Scans one level deep for subdirectories containing skill.json or SKILL.md
   */
  private async discoverInDirectory(directory: string): Promise<DiscoveredPlugin[]> {
    const discovered: DiscoveredPlugin[] = [];

    try {
      // Check if directory exists
      try {
        await fs.access(directory);
      } catch (error) {
        const err = error as NodeJS.ErrnoException;
        if (err.code === 'ENOENT') {
          this.logger.debug('Directory does not exist, skipping', { directory });
          return [];
        }
        throw error; // Permission denied or other error
      }

      // Read directory entries
      const entries = await fs.readdir(directory, { withFileTypes: true });

      // Check each entry
      for (const entry of entries) {
        if (!entry.isDirectory()) {
          continue;
        }

        const pluginPath = path.join(directory, entry.name);
        const manifestPath = path.join(pluginPath, 'skill.json');
        const skillMdPath = path.join(pluginPath, 'SKILL.md');

        let hasManifest = false;
        let hasSkillMd = false;

        // Check if skill.json exists
        try {
          await fs.access(manifestPath);
          hasManifest = true;
        } catch {
          // No skill.json
        }

        // Check if SKILL.md exists
        try {
          await fs.access(skillMdPath);
          hasSkillMd = true;
        } catch {
          // No SKILL.md
        }

        if (hasManifest || hasSkillMd) {
          discovered.push({
            path: pluginPath,
            manifestPath: hasManifest ? manifestPath : undefined,
            skillMdPath: hasSkillMd ? skillMdPath : undefined,
          });

          this.logger.debug('Found plugin', {
            path: pluginPath,
            hasManifest,
            hasSkillMd,
          });
        } else {
          this.logger.debug('No skill.json or SKILL.md found in directory', { path: pluginPath });
        }
      }
    } catch (error) {
      const err = error as Error;
      this.logger.warn('Error scanning directory', {
        directory,
        error: err.message,
      });
      throw err;
    }

    return discovered;
  }
}
