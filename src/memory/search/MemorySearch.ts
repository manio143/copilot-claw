/**
 * MemorySearch - Semantic and keyword search over memory and conversations
 * 
 * Part of Imperative Shell (I/O operations).
 */

import { DuckDBConnection } from '../database/DuckDBConnection.js';
import { IEmbeddingProvider } from '../domain/embeddings/IEmbeddingProvider.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { RelevanceScorer } from './RelevanceScorer.js';
import type {
  SearchOptions,
  SearchResult,
  SearchResponse,
  SearchSource,
} from './SearchOptions.js';

export class MemorySearch {
  constructor(
    private readonly db: DuckDBConnection,
    private readonly embeddingProvider: IEmbeddingProvider | null,
    private readonly logger: ILogger
  ) {}

  /**
   * Search memory and conversations
   */
  async search(options: SearchOptions): Promise<SearchResponse> {
    const startTime = Date.now();
    const maxResults = options.maxResults ?? 10;
    const minScore = options.minScore ?? 0.3;

    // Determine search method
    const useSemanticSearch = !options.keywordOnly && this.embeddingProvider !== null;

    let results: SearchResult[] = [];

    if (useSemanticSearch) {
      // Generate query embedding
      const embeddingResult = await this.embeddingProvider!.generate(options.query);

      if (embeddingResult.isSuccess()) {
        const queryEmbedding = embeddingResult.getValue();
        results = await this.semanticSearch(queryEmbedding, options);
      } else {
        this.logger.warn('Semantic search failed, falling back to keyword', {
          error: embeddingResult.getError().message,
        });
        results = await this.keywordSearch(options);
      }
    } else {
      results = await this.keywordSearch(options);
    }

    // Filter by min score
    results = results.filter(r => r.score >= minScore);

    // Sort
    results = this.sortResults(results, options.sort ?? 'relevance');

    // Limit
    const totalMatches = results.length;
    results = results.slice(0, maxResults);

    // Track access for memory chunks (generational memory promotion signal)
    this.trackAccess(results).catch(err => {
      this.logger.warn('Failed to track memory access', { error: (err as Error).message });
    });

    return {
      results,
      totalMatches,
      method: useSemanticSearch ? 'semantic' : 'keyword',
      durationMs: Date.now() - startTime,
    };
  }

  /**
   * Update access_count and last_accessed_at for returned results.
   * This provides the signal for generational promotion decisions.
   * Fire-and-forget — doesn't block search response.
   */
  private async trackAccess(results: SearchResult[]): Promise<void> {
    const chunkIds = results
      .filter(r => r.source === 'memory' || r.source === 'daily')
      .map(r => r.id);

    if (chunkIds.length === 0) return;

    try {
      const placeholders = chunkIds.map(() => '?').join(',');
      await this.db.run(
        `UPDATE memory_chunks 
         SET access_count = access_count + 1, 
             last_accessed_at = CURRENT_TIMESTAMP 
         WHERE id IN (${placeholders})`,
        ...chunkIds
      );
      this.logger.debug('Tracked memory access', { chunkCount: chunkIds.length });
    } catch (error) {
      this.logger.warn('Access tracking failed', { error: (error as Error).message });
    }
  }

  /**
   * Semantic search using cosine similarity
   */
  private async semanticSearch(
    queryEmbedding: number[],
    options: SearchOptions
  ): Promise<SearchResult[]> {
    const results: SearchResult[] = [];
    const sources = options.sources ?? ['memory', 'daily', 'conversation'];
    const now = Date.now();

    // Search memory chunks
    if (sources.includes('memory') || sources.includes('daily')) {
      const memoryResults = await this.searchMemoryChunks(queryEmbedding, options, now);
      results.push(...memoryResults);
    }

    // Search conversations
    if (sources.includes('conversation')) {
      const convResults = await this.searchConversations(queryEmbedding, options, now);
      results.push(...convResults);
    }

    return results;
  }

  private async searchMemoryChunks(
    queryEmbedding: number[],
    options: SearchOptions,
    now: number
  ): Promise<SearchResult[]> {
    // Build WHERE clauses
    const conditions: string[] = ['embedding IS NOT NULL'];
    const params: any[] = [];

    // Source filter
    if (options.sources && !options.sources.includes('daily')) {
      conditions.push("source = 'MEMORY.md'");
    } else if (options.sources && !options.sources.includes('memory')) {
      conditions.push("source != 'MEMORY.md'");
    }

    // Date filter
    if (options.dateFrom) {
      conditions.push('created_at >= ?');
      params.push(options.dateFrom.toISOString());
    }
    if (options.dateTo) {
      conditions.push('created_at <= ?');
      params.push(options.dateTo.toISOString());
    }

    // Tag filter
    if (options.tags && options.tags.length > 0) {
      for (const tag of options.tags) {
        conditions.push('list_contains(tags, ?)');
        params.push(tag);
      }
    }

    const whereClause = conditions.join(' AND ');

    // Use DuckDB array_cosine_similarity for vector search
    const embeddingStr = `[${queryEmbedding.join(',')}]::FLOAT[384]`;
    
    const sql = `
      SELECT id, source, section_header, content, tags, importance, tier, created_at,
             array_cosine_similarity(embedding, ${embeddingStr}) as similarity
      FROM memory_chunks
      WHERE ${whereClause}
      ORDER BY similarity DESC
      LIMIT 50
    `;

    try {
      const rows = await this.db.all<{
        id: string;
        source: string;
        section_header: string | null;
        content: string;
        tags: string;
        importance: number;
        tier: number;
        created_at: string;
        similarity: number;
      }>(sql, ...params);

      return rows.map(row => {
        const createdAt = new Date(row.created_at);
        const ageMs = now - createdAt.getTime();
        const sourceType: SearchSource = row.source === 'MEMORY.md' ? 'memory' : 'daily';
        const tier = row.tier ?? 0;

        let tags: string[] = [];
        try {
          tags = typeof row.tags === 'string' ? JSON.parse(row.tags) : (row.tags || []);
        } catch { /* ignore */ }

        return {
          id: row.id,
          source: sourceType,
          sourceRef: row.source,
          header: row.section_header ?? undefined,
          content: row.content,
          score: RelevanceScorer.score(row.similarity, row.importance, ageMs, tier),
          similarity: row.similarity,
          importance: row.importance,
          tags,
          createdAt,
        };
      });
    } catch (error) {
      this.logger.error('Memory chunk search failed', error as Error);
      return [];
    }
  }

  private async searchConversations(
    queryEmbedding: number[],
    options: SearchOptions,
    now: number
  ): Promise<SearchResult[]> {
    const conditions: string[] = ['embedding IS NOT NULL'];
    const params: any[] = [];

    if (options.sessionId) {
      conditions.push('session_id = ?');
      params.push(options.sessionId);
    }
    if (options.roles && options.roles.length > 0) {
      const rolePlaceholders = options.roles.map(() => '?').join(',');
      conditions.push(`role IN (${rolePlaceholders})`);
      params.push(...options.roles);
    }
    if (options.dateFrom) {
      conditions.push('created_at >= ?');
      params.push(options.dateFrom.toISOString());
    }
    if (options.dateTo) {
      conditions.push('created_at <= ?');
      params.push(options.dateTo.toISOString());
    }

    const whereClause = conditions.join(' AND ');
    const embeddingStr = `[${queryEmbedding.join(',')}]::FLOAT[384]`;

    const sql = `
      SELECT id, session_id, role, content, created_at,
             array_cosine_similarity(embedding, ${embeddingStr}) as similarity
      FROM conversation_messages
      WHERE ${whereClause}
      ORDER BY similarity DESC
      LIMIT 50
    `;

    try {
      const rows = await this.db.all<{
        id: string;
        session_id: string;
        role: string;
        content: string;
        created_at: string;
        similarity: number;
      }>(sql, ...params);

      return rows.map(row => {
        const createdAt = new Date(row.created_at);
        const ageMs = now - createdAt.getTime();

        return {
          id: row.id,
          source: 'conversation' as SearchSource,
          sourceRef: row.session_id,
          content: row.content,
          score: RelevanceScorer.score(row.similarity, 0.5, ageMs),
          similarity: row.similarity,
          role: row.role,
          createdAt,
        };
      });
    } catch (error) {
      this.logger.error('Conversation search failed', error as Error);
      return [];
    }
  }

  /**
   * Keyword/full-text search fallback
   */
  private async keywordSearch(options: SearchOptions): Promise<SearchResult[]> {
    const results: SearchResult[] = [];
    const sources = options.sources ?? ['memory', 'daily', 'conversation'];
    const now = Date.now();
    const queryWords = options.query.toLowerCase().split(/\s+/).filter(w => w.length >= 3);

    if (queryWords.length === 0) return [];

    // Build ILIKE conditions
    const likeConditions = queryWords.map(() => 'LOWER(content) LIKE ?');
    const likeParams = queryWords.map(w => `%${w}%`);
    const matchClause = likeConditions.join(' AND ');

    // Search memory chunks
    if (sources.includes('memory') || sources.includes('daily')) {
      try {
        const sql = `
          SELECT id, source, section_header, content, tags, importance, created_at
          FROM memory_chunks
          WHERE ${matchClause}
          ORDER BY importance DESC
          LIMIT 50
        `;
        const rows = await this.db.all<any>(sql, ...likeParams);

        for (const row of rows) {
          const createdAt = new Date(row.created_at);
          const ageMs = now - createdAt.getTime();
          const sourceType: SearchSource = row.source === 'MEMORY.md' ? 'memory' : 'daily';

          let tags: string[] = [];
          try {
            tags = typeof row.tags === 'string' ? JSON.parse(row.tags) : (row.tags || []);
          } catch { /* ignore */ }

          results.push({
            id: row.id,
            source: sourceType,
            sourceRef: row.source,
            header: row.section_header ?? undefined,
            content: row.content,
            score: RelevanceScorer.keywordScore(0.7, row.importance, ageMs),
            tags,
            createdAt,
          });
        }
      } catch (error) {
        this.logger.error('Keyword search on memory failed', error as Error);
      }
    }

    // Search conversations
    if (sources.includes('conversation')) {
      try {
        const conditions = [matchClause];
        const params: any[] = [...likeParams];

        if (options.sessionId) {
          conditions.push('session_id = ?');
          params.push(options.sessionId);
        }

        const sql = `
          SELECT id, session_id, role, content, created_at
          FROM conversation_messages
          WHERE ${conditions.join(' AND ')}
          ORDER BY created_at DESC
          LIMIT 50
        `;
        const rows = await this.db.all<any>(sql, ...params);

        for (const row of rows) {
          const createdAt = new Date(row.created_at);
          const ageMs = now - createdAt.getTime();

          results.push({
            id: row.id,
            source: 'conversation',
            sourceRef: row.session_id,
            content: row.content,
            score: RelevanceScorer.keywordScore(0.7, 0.5, ageMs),
            role: row.role,
            createdAt,
          });
        }
      } catch (error) {
        this.logger.error('Keyword search on conversations failed', error as Error);
      }
    }

    return results;
  }

  private sortResults(results: SearchResult[], sort: string): SearchResult[] {
    switch (sort) {
      case 'recency':
        return results.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      case 'importance':
        return results.sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0));
      case 'relevance':
      default:
        return results.sort((a, b) => b.score - a.score);
    }
  }
}
