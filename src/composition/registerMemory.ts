/**
 * Register memory & search system (Phase 3A) in DI container
 *
 * Wires up: DuckDB → EmbeddingService → MemorySearch → SearchMemoryTool
 * Also registers MemoryIndexer and FileWatcher for live indexing.
 */

import { Container, Tokens } from './Container.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths.js';
import { IToolRegistry } from '../tools/domain/interfaces/IToolRegistry.js';
import { DuckDBConnection } from '../memory/database/DuckDBConnection.js';
import { DatabasePath } from '../memory/database/DatabasePath.js';
import { SchemaManager } from '../memory/database/SchemaManager.js';
import { MemorySearch } from '../memory/search/MemorySearch.js';
import { SearchMemoryTool } from '../memory/tools/SearchMemoryTool.js';
import { SaveMemoryTool } from '../memory/tools/SaveMemoryTool.js';

export async function registerMemory(): Promise<void> {
  const logger = Container.resolve<ILogger>(Tokens.ILogger);
  const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
  const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);

  // 1. Database
  const dbPath = new DatabasePath(platformPaths);
  const db = new DuckDBConnection(dbPath, logger);

  try {
    await db.open();
    logger.info('DuckDB connection opened', { path: dbPath.getPath() });

    // 2. Schema
    const schemaManager = new SchemaManager(db, logger);
    await schemaManager.initialize();
    logger.debug('Memory schema initialized');
  } catch (err) {
    logger.warn('Memory database initialization failed — search_memory tool unavailable', {
      error: (err as Error).message,
    });
    return; // Non-fatal: agent works fine without memory search
  }

  // 3. Search engine (no embedding provider for now — keyword fallback)
  const memorySearch = new MemorySearch(db, null, logger);

  // 4. Register memory tools
  const searchTool = new SearchMemoryTool(memorySearch);
  const saveTool = new SaveMemoryTool(db, logger);

  for (const tool of [searchTool, saveTool]) {
    const regResult = await toolRegistry.register(tool);
    if (regResult.isFailure()) {
      logger.warn(`Failed to register ${tool.name} tool`, {
        error: regResult.getError().message,
      });
    }
  }
  logger.info('Memory system registered: search_memory + save_memory tools available');
}
