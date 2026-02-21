/**
 * List Plugins Query Handler
 * 
 * Retrieves all plugins from the repository.
 * 
 * @module plugins/application/queries/ListPluginsHandler
 */

import { ListPluginsQuery } from './ListPluginsQuery.js';
import { IPluginRepository } from '../../domain/repositories/IPluginRepository.js';
import { ILogger } from '../../../core/interfaces/ILogger.js';
import { ITracer } from '../../../core/interfaces/ITracer.js';
import { Plugin } from '../../domain/entities/Plugin.js';
import { Result } from '../../../core/types/Result.js';

/**
 * Handler for ListPluginsQuery
 * 
 * @example
 * ```typescript
 * const handler = new ListPluginsHandler(repository, logger, tracer);
 * 
 * const query = new ListPluginsQuery();
 * const result = await handler.handle(query);
 * 
 * if (result.isSuccess()) {
 *   const plugins = result.getValue();
 *   console.log(`Found ${plugins.length} plugins`);
 * }
 * ```
 */
export class ListPluginsHandler {
  constructor(
    private readonly pluginRepository: IPluginRepository,
    private readonly logger: ILogger,
    private readonly tracer: ITracer
  ) {}

  /**
   * Handle the ListPluginsQuery
   * 
   * @param _query - The query (no parameters)
   * @returns Result with array of plugins or error
   */
  async handle(_query: ListPluginsQuery): Promise<Result<Plugin[], Error>> {
    return this.tracer.span('plugin.list', async (span) => {
      this.logger.debug('Listing all plugins');

      const result = await this.pluginRepository.getAll();

      if (result.isSuccess()) {
        const plugins = result.getValue();
        span.setAttribute('plugin.count', plugins.length);
        this.logger.debug('Listed plugins', { count: plugins.length });
        return result;
      } else {
        const error = result.getError();
        this.logger.error('Error listing plugins', error);
        span.setAttribute('plugin.list.error', error.message);
        return result;
      }
    });
  }
}
