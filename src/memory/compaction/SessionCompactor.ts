/**
 * SessionCompactor - Extracts implicit memories from completed sessions
 * 
 * Runs after a session ends or compacts. Uses the same structured extraction
 * as fork summarization (ContextExtractor schema) but stores results as
 * Gen 0 memory chunks with lower importance.
 * 
 * The idea: the LLM saves the important stuff explicitly via save_memory.
 * This catches everything else — the user might reference it later,
 * or GC will clean it up in 30 days if nobody does.
 * 
 * Stores summaries, not raw conversations. Avoids data bloat.
 */

import { DuckDBConnection } from '../database/DuckDBConnection.js';
import { TagExtractor } from '../indexing/TagExtractor.js';
import { IEmbeddingProvider } from '../domain/embeddings/IEmbeddingProvider.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { randomUUID } from 'crypto';

/** Extracted facts from a session — mirrors ContextExtractor output */
export interface SessionExtraction {
  /** What the session was about */
  subject?: {
    name: string;
    description: string;
  };
  /** Decisions made with rationale */
  decisions: Array<{
    what: string;
    rationale?: string;
  }>;
  /** Constraints discovered or established */
  constraints: string[];
  /** Open tasks or action items */
  tasks: Array<{
    task: string;
    status: 'open' | 'completed';
  }>;
  /** Key facts mentioned */
  facts: string[];
  /** Technical details (APIs, schemas, configs, bugs) */
  technical: string[];
}

export interface CompactionResult {
  sessionId: string;
  chunksCreated: number;
  durationMs: number;
}

export class SessionCompactor {
  constructor(
    private readonly db: DuckDBConnection,
    private readonly logger: ILogger,
    private readonly embeddingProvider: IEmbeddingProvider | null = null
  ) {}

  /**
   * Store extracted session memories as Gen 0 chunks.
   * 
   * Call this with the output of ContextExtractor (or a simplified extraction).
   * Each meaningful section becomes a separate chunk for granular search.
   */
  async compact(
    sessionId: string,
    extraction: SessionExtraction
  ): Promise<CompactionResult> {
    const start = Date.now();
    let chunksCreated = 0;
    const source = `session:${sessionId}`;

    // Don't re-compact the same session
    const existing = await this.db.get<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM memory_chunks WHERE source = ?',
      source
    );
    if (Number(existing?.cnt ?? 0) > 0) {
      this.logger.info('Session already compacted, skipping', { sessionId });
      return { sessionId, chunksCreated: 0, durationMs: Date.now() - start };
    }

    // Subject summary
    if (extraction.subject) {
      await this.insertChunk(
        source,
        '[session-summary]',
        `Session: ${extraction.subject.name}\n${extraction.subject.description}`,
        0.4, // Low importance — just context
        ['session', 'summary']
      );
      chunksCreated++;
    }

    // Decisions — these are more important
    for (const decision of extraction.decisions) {
      const content = decision.rationale
        ? `Decision: ${decision.what}\nRationale: ${decision.rationale}`
        : `Decision: ${decision.what}`;
      
      await this.insertChunk(
        source,
        '[decision]',
        content,
        0.6, // Higher — decisions matter
        ['decision', ...TagExtractor.extract(decision.what).tags]
      );
      chunksCreated++;
    }

    // Constraints
    if (extraction.constraints.length > 0) {
      await this.insertChunk(
        source,
        '[constraints]',
        extraction.constraints.map(c => `- ${c}`).join('\n'),
        0.5,
        ['constraint']
      );
      chunksCreated++;
    }

    // Tasks
    const openTasks = extraction.tasks.filter(t => t.status === 'open');
    if (openTasks.length > 0) {
      await this.insertChunk(
        source,
        '[tasks]',
        openTasks.map(t => `- [ ] ${t.task}`).join('\n'),
        0.55, // Somewhat important — might be referenced
        ['task', 'todo']
      );
      chunksCreated++;
    }

    // Facts — batch into one chunk if few, separate if many
    if (extraction.facts.length > 0) {
      if (extraction.facts.length <= 5) {
        await this.insertChunk(
          source,
          '[facts]',
          extraction.facts.map(f => `- ${f}`).join('\n'),
          0.45,
          ['fact', ...this.extractTopTags(extraction.facts)]
        );
        chunksCreated++;
      } else {
        // Split into chunks of 5
        for (let i = 0; i < extraction.facts.length; i += 5) {
          const batch = extraction.facts.slice(i, i + 5);
          await this.insertChunk(
            source,
            '[facts]',
            batch.map(f => `- ${f}`).join('\n'),
            0.45,
            ['fact', ...this.extractTopTags(batch)]
          );
          chunksCreated++;
        }
      }
    }

    // Technical details
    if (extraction.technical.length > 0) {
      await this.insertChunk(
        source,
        '[technical]',
        extraction.technical.map(t => `- ${t}`).join('\n'),
        0.5,
        ['technical', ...this.extractTopTags(extraction.technical)]
      );
      chunksCreated++;
    }

    this.logger.info('Session compacted', {
      sessionId,
      chunksCreated,
      durationMs: Date.now() - start,
    });

    return { sessionId, chunksCreated, durationMs: Date.now() - start };
  }

  private async insertChunk(
    source: string,
    header: string,
    content: string,
    importance: number,
    tags: string[]
  ): Promise<void> {
    // Generate embedding if provider available
    let embeddingClause = 'NULL';
    if (this.embeddingProvider) {
      try {
        const result = await this.embeddingProvider.generate(content);
        if (result.isSuccess()) {
          embeddingClause = `[${result.getValue().join(',')}]::FLOAT[384]`;
        }
      } catch {
        // Non-fatal: chunk is still searchable via keywords
      }
    }

    await this.db.run(
      `INSERT INTO memory_chunks 
        (id, source, section_header, content, embedding, tags, importance,
         chunk_index, char_count, tier, access_count)
       VALUES (?, ?, ?, ?, ${embeddingClause}, ?, ?, ?, ?, ?, ?)`,
      randomUUID(),
      source,
      header,
      content,
      JSON.stringify([...new Set(tags)]),
      importance,
      0,
      content.length,
      0,
      0,
    );
  }

  /** Extract the most common tags from a list of strings */
  private extractTopTags(texts: string[]): string[] {
    const combined = texts.join(' ');
    return TagExtractor.extract(combined).tags.slice(0, 3);
  }
}
