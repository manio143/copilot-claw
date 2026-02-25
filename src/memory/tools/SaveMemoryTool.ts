/**
 * SaveMemoryTool - Agent tool for explicitly saving facts to memory
 * 
 * Lets the LLM curate what's worth remembering in real-time.
 * Saved facts start at Gen 1 (proven valuable — the LLM chose to save them)
 * with high importance. Deduplicates against existing chunks.
 * 
 * Complements the implicit path (session compaction at lower importance).
 */

import { ITool } from '../../tools/domain/interfaces/ITool.js';
import { Result } from '../../core/types/Result.js';
import { ToolResult } from '../../tools/domain/value-objects/ToolResult.js';
import { PluginId } from '../../plugins/domain/value-objects/PluginId.js';
import { JSONSchema } from '../../tools/domain/types/JSONSchema.js';
import { DuckDBConnection } from '../database/DuckDBConnection.js';
import { TagExtractor } from '../indexing/TagExtractor.js';
import { IEmbeddingProvider } from '../domain/embeddings/IEmbeddingProvider.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { randomUUID } from 'crypto';

/** Categories that help the LLM structure what it saves */
type MemoryCategory = 
  | 'decision'      // Technical or project decisions with rationale
  | 'preference'    // User preferences (tools, style, workflow)
  | 'fact'          // Important facts (names, dates, credentials)
  | 'lesson'        // Lessons learned, gotchas, mistakes
  | 'context'       // Project context, architecture, constraints
  | 'todo'          // Open tasks, reminders
  | 'other';

const VALID_CATEGORIES: MemoryCategory[] = [
  'decision', 'preference', 'fact', 'lesson', 'context', 'todo', 'other'
];

/** Importance by category — decisions and preferences matter most */
const CATEGORY_IMPORTANCE: Record<MemoryCategory, number> = {
  decision: 0.9,
  preference: 0.85,
  fact: 0.8,
  lesson: 0.85,
  context: 0.7,
  todo: 0.6,
  other: 0.5,
};

export class SaveMemoryTool implements ITool {
  readonly name = 'save_memory';
  readonly description =
    'Save an important fact, decision, preference, or lesson to long-term memory. ' +
    'Use this when the user shares something worth remembering across sessions: ' +
    'decisions and their rationale, personal preferences, project context, ' +
    'lessons learned, or key facts. Be selective — save what matters, not everything. ' +
    'The memory system will automatically forget unimportant things over time.';

  readonly schema: JSONSchema = {
    type: 'object',
    properties: {
      content: {
        type: 'string',
        description: 
          'The fact or information to remember. Write it as a clear, self-contained statement. ' +
          'Good: "User prefers DuckDB over SQLite for embedded analytics because of vector support." ' +
          'Bad: "They like that database thing."',
      },
      category: {
        type: 'string',
        enum: VALID_CATEGORIES,
        description: 
          'Category: decision (with rationale), preference (user likes/dislikes), ' +
          'fact (names, dates, specs), lesson (gotchas, mistakes), ' +
          'context (architecture, constraints), todo (open tasks), other.',
      },
      tags: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional tags for easier retrieval (e.g., ["typescript", "architecture"])',
      },
    },
    required: ['content', 'category'],
  };

  readonly pluginId = PluginId.create('memory');

  constructor(
    private readonly db: DuckDBConnection,
    private readonly logger: ILogger,
    private readonly embeddingProvider: IEmbeddingProvider | null = null
  ) {}

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    try {
      const params = parameters as {
        content: string;
        category: string;
        tags?: string[];
      };

      // Validate
      if (!params.content || params.content.trim().length < 10) {
        return Result.ok(ToolResult.error(
          new Error('Content must be at least 10 characters. Write a clear, self-contained statement.')
        ));
      }

      if (params.content.length > 2000) {
        return Result.ok(ToolResult.error(
          new Error('Content too long (max 2000 chars). Save specific facts, not entire conversations.')
        ));
      }

      const category = (params.category || 'other') as MemoryCategory;
      if (!VALID_CATEGORIES.includes(category)) {
        return Result.ok(ToolResult.error(
          new Error(`Invalid category. Use one of: ${VALID_CATEGORIES.join(', ')}`)
        ));
      }

      // Check for near-duplicates (simple keyword overlap)
      const isDuplicate = await this.checkDuplicate(params.content);
      if (isDuplicate) {
        return Result.ok(ToolResult.success({
          saved: false,
          reason: 'A very similar memory already exists. Skipped to avoid duplication.',
        }));
      }

      // Extract tags (merge explicit + auto-detected)
      const autoTags = TagExtractor.extract(params.content).tags;
      const allTags = [...new Set([
        category,
        ...(params.tags || []),
        ...autoTags,
      ])];

      const importance = CATEGORY_IMPORTANCE[category];
      const id = randomUUID();

      // Generate embedding if provider available (non-blocking: save works without it)
      let embedding: number[] | null = null;
      if (this.embeddingProvider) {
        try {
          const embResult = await this.embeddingProvider.generate(params.content.trim());
          if (embResult.isSuccess()) {
            embedding = embResult.getValue();
          }
        } catch (err) {
          this.logger.warn('Failed to generate embedding for saved memory', {
            error: (err as Error).message,
          });
        }
      }

      const embeddingValue = embedding ? `[${embedding.join(',')}]::FLOAT[384]` : null;

      await this.db.run(
        `INSERT INTO memory_chunks 
          (id, source, section_header, content, embedding, tags, importance, 
           chunk_index, char_count, tier, access_count, promotion_reason)
         VALUES (?, ?, ?, ?, ${embeddingValue ? embeddingValue : 'NULL'}, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        'agent-memory',
        `[${category}]`,
        params.content.trim(),
        JSON.stringify(allTags),
        importance,
        0,
        params.content.trim().length,
        1,
        1,
        'explicit',
      );

      this.logger.info('Memory saved via save_memory tool', {
        id,
        category,
        importance,
        tags: allTags,
        contentLength: params.content.length,
      });

      return Result.ok(ToolResult.success({
        saved: true,
        id,
        category,
        importance,
        tags: allTags,
        tier: 1,
      }));
    } catch (error) {
      this.logger.error('Failed to save memory', error as Error);
      return Result.ok(ToolResult.error(
        new Error(`Failed to save memory: ${(error as Error).message}`)
      ));
    }
  }

  /**
   * Simple duplicate detection: check if a very similar chunk already exists.
   * Uses keyword overlap — if 80%+ of significant words match an existing chunk,
   * consider it a duplicate.
   */
  private async checkDuplicate(content: string): Promise<boolean> {
    const words = content.toLowerCase()
      .split(/\s+/)
      .filter(w => w.length >= 4)
      .slice(0, 10); // Use first 10 significant words

    if (words.length < 3) return false;

    // Check if any existing chunk contains most of these words
    const likeConditions = words.slice(0, 5).map(() => 'LOWER(content) LIKE ?');
    const likeParams = words.slice(0, 5).map(word => `%${word}%`);
    const sql = `
      SELECT content FROM memory_chunks 
      WHERE ${likeConditions.join(' AND ')}
      AND source = ?
      LIMIT 1
    `;

    try {
      const row = await this.db.get<{ content: string }>(sql, ...likeParams, 'agent-memory');
      return row !== undefined;
    } catch {
      return false; // Don't block saves on dedup errors
    }
  }
}
