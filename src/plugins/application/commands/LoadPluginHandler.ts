/**
 * Load Plugin Command Handler
 * 
 * Application layer handler that coordinates plugin loading.
 * Follows the FCIS pattern: delegates validation to functional core,
 * I/O to repository, and publishes events.
 * 
 * @module plugins/application/commands/LoadPluginHandler
 */

import { LoadPluginCommand } from './LoadPluginCommand.js';
import { IPluginRepository } from '../../domain/repositories/IPluginRepository.js';
import { IEventBus } from '../../../core/interfaces/IEventBus.js';
import { ILogger } from '../../../core/interfaces/ILogger.js';
import { ITracer } from '../../../core/interfaces/ITracer.js';
import { PluginLoadedEvent } from '../../domain/events/PluginLoadedEvent.js';
import { Plugin } from '../../domain/entities/Plugin.js';
import { Result } from '../../../core/types/Result.js';

/**
 * Handler for LoadPluginCommand
 * 
 * Coordinates the plugin loading workflow:
 * 1. Load plugin via repository (validates manifest)
 * 2. Save plugin to repository cache
 * 3. Publish PluginLoadedEvent
 * 
 * @example
 * ```typescript
 * const handler = new LoadPluginHandler(
 *   repository,
 *   eventBus,
 *   logger,
 *   tracer
 * );
 * 
 * const command = new LoadPluginCommand('/path/to/plugin');
 * const result = await handler.handle(command);
 * 
 * if (result.isSuccess()) {
 *   console.log(`Loaded plugin: ${result.getValue().name}`);
 * }
 * ```
 */
export class LoadPluginHandler {
  constructor(
    private readonly pluginRepository: IPluginRepository,
    private readonly eventBus: IEventBus,
    private readonly logger: ILogger,
    private readonly tracer: ITracer
  ) {}

  /**
   * Handle the LoadPluginCommand
   * 
   * @param command - Command containing plugin path
   * @returns Result with loaded Plugin or error
   */
  async handle(command: LoadPluginCommand): Promise<Result<Plugin, Error>> {
    return this.tracer.span('plugin.load', async (span) => {
      this.logger.info('Loading plugin', { path: command.pluginPath });
      span.setAttribute('plugin.path', command.pluginPath);

      try {
        // Load plugin via repository (includes manifest validation)
        const loadResult = await this.pluginRepository.loadByPath(command.pluginPath);

        if (loadResult.isFailure()) {
          this.logger.error('Failed to load plugin', loadResult.getError(), {
            path: command.pluginPath,
          });
          span.setAttribute('plugin.loaded', false);
          span.setAttribute('plugin.error', loadResult.getError().message);
          return loadResult;
        }

        const plugin = loadResult.getValue();

        // Save plugin to repository cache
        const saveResult = await this.pluginRepository.save(plugin);

        if (saveResult.isFailure()) {
          this.logger.error('Failed to save plugin to repository', saveResult.getError(), {
            pluginId: plugin.id.value,
          });
          span.setAttribute('plugin.loaded', false);
          span.setAttribute('plugin.error', 'save_failed');
          return Result.fail(saveResult.getError());
        }

        // Publish PluginLoadedEvent
        const event = new PluginLoadedEvent(plugin.id, plugin.name, plugin.version);
        await this.eventBus.publish(event);

        this.logger.info('Plugin loaded successfully', {
          pluginId: plugin.id.value,
          name: plugin.name,
          version: plugin.version,
          path: command.pluginPath,
        });

        span.setAttribute('plugin.loaded', true);
        span.setAttribute('plugin.id', plugin.id.value);
        span.setAttribute('plugin.name', plugin.name);
        span.setAttribute('plugin.version', plugin.version);

        return Result.ok(plugin);
      } catch (error) {
        // Handle unexpected errors
        const err = error as Error;
        this.logger.error('Unexpected error loading plugin', err, {
          path: command.pluginPath,
        });
        span.setAttribute('plugin.loaded', false);
        span.setAttribute('plugin.error', 'unexpected_error');
        span.setAttribute('plugin.error.message', err.message);
        return Result.fail(err);
      }
    });
  }
}
