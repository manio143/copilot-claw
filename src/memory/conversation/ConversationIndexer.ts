/**
 * ConversationIndexer - Indexes conversation messages into DuckDB
 * 
 * Handles batch embedding generation and storage.
 * Part of Imperative Shell (I/O operations).
 */

import { DuckDBConnection } from '../database/DuckDBConnection.js';
import { IEmbeddingProvider } from '../domain/embeddings/IEmbeddingProvider.js';
import { ConversationMessage } from './ConversationMessage.js';
import { ConversationBuffer } from './ConversationBuffer.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { randomUUID } from 'crypto';

export interface ConversationIndexerOptions {
  /** Generate embeddings for messages */
  generateEmbeddings: boolean;
  /** Buffer config */
  maxBufferSize: number;
  flushIntervalMs: number;
}

const DEFAULT_OPTIONS: ConversationIndexerOptions = {
  generateEmbeddings: true,
  maxBufferSize: 10,
  flushIntervalMs: 300000,
};

export class ConversationIndexer {
  private readonly buffer: ConversationBuffer;
  private readonly options: ConversationIndexerOptions;
  private totalIndexed = 0;

  constructor(
    private readonly db: DuckDBConnection,
    private readonly embeddingProvider: IEmbeddingProvider | null,
    private readonly logger: ILogger,
    options?: Partial<ConversationIndexerOptions>
  ) {
    this.options = { ...DEFAULT_OPTIONS, ...options };

    this.buffer = new ConversationBuffer(
      (messages) => this.indexBatch(messages),
      {
        maxMessages: this.options.maxBufferSize,
        flushIntervalMs: this.options.flushIntervalMs,
      }
    );
  }

  /**
   * Add a message for indexing (buffered)
   */
  async addMessage(
    sessionId: string,
    role: 'user' | 'assistant' | 'system',
    content: string,
    metadata?: {
      model?: string;
      hasToolCalls?: boolean;
      tokenCount?: number;
      extra?: Record<string, unknown>;
    }
  ): Promise<void> {
    if (!content || content.trim().length === 0) {
      return; // Skip empty messages
    }

    const message: ConversationMessage = {
      id: randomUUID(),
      sessionId,
      role,
      content,
      tokenCount: metadata?.tokenCount ?? Math.ceil(content.length / 4),
      model: metadata?.model,
      hasToolCalls: metadata?.hasToolCalls ?? false,
      metadata: metadata?.extra,
      createdAt: new Date(),
    };

    await this.buffer.add(message);
  }

  /**
   * Flush buffered messages immediately
   */
  async flush(): Promise<number> {
    return this.buffer.flush();
  }

  /**
   * Index a batch of messages into DuckDB
   */
  private async indexBatch(messages: ConversationMessage[]): Promise<void> {
    if (messages.length === 0) return;

    this.logger.info('Indexing conversation messages', {
      count: messages.length,
      sessionId: messages[0].sessionId,
    });

    // Generate embeddings
    let embeddings: number[][] | null = null;
    if (this.options.generateEmbeddings && this.embeddingProvider) {
      const texts = messages.map(m => m.content);
      const result = await this.embeddingProvider.generateBatch(texts);

      if (result.isSuccess()) {
        embeddings = result.getValue();
      } else {
        this.logger.warn('Embedding generation failed for conversation', {
          error: result.getError().message,
        });
      }
    }

    // Insert into DuckDB
    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      const embedding = embeddings ? embeddings[i] : null;

      await this.db.run(
        `INSERT INTO conversation_messages 
         (id, session_id, role, content, embedding, token_count, model, has_tool_calls, metadata, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          msg.id,
          msg.sessionId,
          msg.role,
          msg.content,
          embedding ? JSON.stringify(embedding) : null,
          msg.tokenCount,
          msg.model ?? null,
          msg.hasToolCalls,
          msg.metadata ? JSON.stringify(msg.metadata) : null,
          msg.createdAt.toISOString(),
        ]
      );
    }

    this.totalIndexed += messages.length;

    this.logger.info('Conversation messages indexed', {
      count: messages.length,
      total: this.totalIndexed,
      withEmbeddings: embeddings !== null,
    });
  }

  /**
   * Get count of indexed messages for a session
   */
  async getMessageCount(sessionId?: string): Promise<number> {
    const sql = sessionId
      ? 'SELECT COUNT(*) as count FROM conversation_messages WHERE session_id = ?'
      : 'SELECT COUNT(*) as count FROM conversation_messages';
    const params = sessionId ? [sessionId] : [];

    const rows = await this.db.all<{ count: number }>(sql, params);
    return rows[0]?.count ?? 0;
  }

  /**
   * Get total indexed count (this session)
   */
  get indexedCount(): number {
    return this.totalIndexed;
  }

  /**
   * Get current buffer size
   */
  get bufferSize(): number {
    return this.buffer.size;
  }

  /**
   * Clean up resources
   */
  dispose(): void {
    this.buffer.dispose();
  }
}
