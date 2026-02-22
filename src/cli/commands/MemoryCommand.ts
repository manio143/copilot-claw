/**
 * MemoryCommand - CLI commands for memory management
 * 
 * Subcommands: reindex, search, stats, recent
 */

import { Command as CommanderCommand } from 'commander';
import { BaseCommand } from './BaseCommand.js';
import { Result } from '../../core/types/Result.js';
import { MemorySearch } from '../../memory/search/MemorySearch.js';
import { IndexManager } from '../../memory/indexing/IndexManager.js';
import { MemoryIndexer } from '../../memory/indexing/MemoryIndexer.js';
import { DuckDBConnection } from '../../memory/database/DuckDBConnection.js';

export class MemoryCommand extends BaseCommand {
  readonly name = 'memory';
  readonly description = 'Manage memory index and search';

  constructor(
    private readonly dbFactory: () => Promise<DuckDBConnection>,
    private readonly searchFactory: (db: DuckDBConnection) => MemorySearch,
    private readonly indexerFactory: (db: DuckDBConnection) => { indexer: MemoryIndexer; manager: IndexManager }
  ) {
    super();
  }

  configure(program: CommanderCommand): CommanderCommand {
    const cmd = program
      .description(this.description);

    cmd
      .command('reindex')
      .description('Rebuild memory index')
      .option('--clear', 'Clear existing index before rebuilding')
      .action(async (options: { clear?: boolean }) => {
        await this.reindex(options);
      });

    cmd
      .command('search <query>')
      .description('Search memory and conversations')
      .option('-s, --source <type>', 'Filter by source (memory, daily, conversation)')
      .option('-l, --limit <count>', 'Max results', '5')
      .option('--from <date>', 'Filter from date (YYYY-MM-DD)')
      .option('--to <date>', 'Filter to date (YYYY-MM-DD)')
      .option('--json', 'Output as JSON')
      .action(async (query: string, options: any) => {
        await this.search(query, options);
      });

    cmd
      .command('stats')
      .description('Show memory database statistics')
      .action(async () => {
        await this.stats();
      });

    cmd
      .command('recent')
      .description('Show recent memories')
      .option('-d, --days <count>', 'Days to look back', '7')
      .option('-l, --limit <count>', 'Max results', '20')
      .action(async (options: { days: string; limit: string }) => {
        await this.recent(options);
      });

    return cmd;
  }

  async execute(_options: unknown, ..._args: unknown[]): Promise<Result<void, Error>> {
    // Handled by subcommands
    return Result.ok(undefined);
  }

  private async reindex(options: { clear?: boolean }): Promise<void> {
    const startTime = Date.now();
    console.log('📚 Reindexing memory files...\n');

    try {
      const db = await this.dbFactory();
      const { manager } = this.indexerFactory(db);

      const stats = options.clear
        ? await manager.reindexAll()
        : await manager.indexAll();

      const duration = ((Date.now() - startTime) / 1000).toFixed(1);
      console.log(`✅ Reindex complete in ${duration}s`);
      console.log(`   Files indexed: ${stats.filesIndexed}`);
      console.log(`   Chunks created: ${stats.totalChunks}`);
      if (stats.filesSkipped > 0) {
        console.log(`   Files skipped (unchanged): ${stats.filesSkipped}`);
      }
    } catch (error) {
      console.error(`❌ Reindex failed: ${(error as Error).message}`);
    }
  }

  private async search(query: string, options: any): Promise<void> {
    try {
      const db = await this.dbFactory();
      const search = this.searchFactory(db);

      const response = await search.search({
        query,
        sources: options.source ? [options.source] : undefined,
        maxResults: parseInt(options.limit, 10),
        dateFrom: options.from ? new Date(options.from) : undefined,
        dateTo: options.to ? new Date(options.to) : undefined,
      });

      if (options.json) {
        console.log(JSON.stringify(response, null, 2));
        return;
      }

      console.log(`🔍 Search: "${query}" (${response.method}, ${response.durationMs}ms)\n`);

      if (response.results.length === 0) {
        console.log('No results found.');
        return;
      }

      for (const result of response.results) {
        const score = Math.round(result.score * 100);
        const date = result.createdAt.toISOString().split('T')[0];
        const content = result.content.length > 200
          ? result.content.substring(0, 200) + '...'
          : result.content;

        console.log(`  [${score}%] ${result.sourceRef} (${date})`);
        if (result.header) console.log(`        ${result.header}`);
        console.log(`        ${content.replace(/\n/g, '\n        ')}`);
        console.log();
      }

      if (response.totalMatches > response.results.length) {
        console.log(`  ... and ${response.totalMatches - response.results.length} more matches`);
      }
    } catch (error) {
      console.error(`❌ Search failed: ${(error as Error).message}`);
    }
  }

  private async stats(): Promise<void> {
    try {
      const db = await this.dbFactory();

      const chunks = await db.all<{ count: number }>(
        'SELECT COUNT(*) as count FROM memory_chunks'
      );
      const messages = await db.all<{ count: number }>(
        'SELECT COUNT(*) as count FROM conversation_messages'
      );
      const sources = await db.all<{ source: string; count: number }>(
        'SELECT source, COUNT(*) as count FROM memory_chunks GROUP BY source'
      );

      console.log('📊 Memory Database Statistics\n');
      console.log(`  Memory chunks:         ${chunks[0]?.count ?? 0}`);
      console.log(`  Conversation messages:  ${messages[0]?.count ?? 0}`);
      console.log();

      if (sources.length > 0) {
        console.log('  Chunks by source:');
        for (const s of sources) {
          console.log(`    ${s.source}: ${s.count}`);
        }
      }
    } catch (error) {
      console.error(`❌ Stats failed: ${(error as Error).message}`);
    }
  }

  private async recent(options: { days: string; limit: string }): Promise<void> {
    try {
      const db = await this.dbFactory();
      const days = parseInt(options.days, 10);
      const limit = parseInt(options.limit, 10);
      const since = new Date(Date.now() - days * 86400000);

      const rows = await db.all<{
        source: string;
        section_header: string | null;
        content: string;
        importance: number;
        created_at: string;
      }>(
        `SELECT source, section_header, content, importance, created_at
         FROM memory_chunks
         WHERE created_at >= ?
         ORDER BY created_at DESC
         LIMIT ?`,
        [since.toISOString(), limit]
      );

      console.log(`📅 Recent memories (last ${days} days)\n`);

      if (rows.length === 0) {
        console.log('  No recent memories found.');
        return;
      }

      for (const row of rows) {
        const date = row.created_at.split('T')[0];
        const imp = Math.round(row.importance * 100);
        const content = row.content.length > 150
          ? row.content.substring(0, 150) + '...'
          : row.content;

        console.log(`  [${imp}%] ${row.source} (${date})`);
        if (row.section_header) console.log(`        ${row.section_header}`);
        console.log(`        ${content.replace(/\n/g, '\n        ')}`);
        console.log();
      }
    } catch (error) {
      console.error(`❌ Recent failed: ${(error as Error).message}`);
    }
  }
}
