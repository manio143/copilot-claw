/**
 * Checkpoint manager for session state persistence
 * 
 * Provides crash recovery by periodically saving session state to disk.
 * Integrates with Phase 0 infrastructure for configuration and observability.
 */

import fs from 'fs/promises';
import path from 'path';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { IEventBus, DomainEvent } from '../../core/interfaces/IEventBus.js';
import { Message } from './types.js';

/**
 * Session state snapshot
 */
export interface SessionState {
  /**
   * Session ID
   */
  sessionId: string;

  /**
   * Timestamp when state was captured
   */
  timestamp: Date;

  /**
   * Number of messages in session
   */
  messageCount: number;

  /**
   * Last message in conversation
   */
  lastMessage: Message;

  /**
   * Additional context data
   */
  context?: Record<string, unknown>;
}

/**
 * Checkpoint saved event payload
 */
export interface CheckpointSavedPayload {
  sessionId: string;
  filePath: string;
  messageCount: number;
  timestamp: Date;
}

/**
 * Event published when checkpoint is saved
 */
export class CheckpointSavedEvent implements DomainEvent<CheckpointSavedPayload> {
  readonly eventName = 'context.checkpoint.saved';
  readonly occurredAt: Date;
  readonly payload: CheckpointSavedPayload;

  constructor(sessionId: string, filePath: string, messageCount: number) {
    this.occurredAt = new Date();
    this.payload = {
      sessionId,
      filePath,
      messageCount,
      timestamp: this.occurredAt,
    };
  }
}

/**
 * Checkpoint restored event payload
 */
export interface CheckpointRestoredPayload {
  sessionId: string;
  filePath: string;
  messageCount: number;
  timestamp: Date;
}

/**
 * Event published when checkpoint is restored
 */
export class CheckpointRestoredEvent implements DomainEvent<CheckpointRestoredPayload> {
  readonly eventName = 'context.checkpoint.restored';
  readonly occurredAt: Date;
  readonly payload: CheckpointRestoredPayload;

  constructor(sessionId: string, filePath: string, messageCount: number, timestamp: Date) {
    this.occurredAt = new Date();
    this.payload = {
      sessionId,
      filePath,
      messageCount,
      timestamp,
    };
  }
}

/**
 * Configuration options for CheckpointManager
 */
export interface CheckpointOptions {
  /**
   * Base directory for checkpoints
   * @default workspace/.checkpoints
   */
  checkpointDir?: string;

  /**
   * Save checkpoint every N messages
   * @default 20
   */
  saveInterval?: number;

  /**
   * Number of checkpoints to retain per session
   * @default 5
   */
  retentionCount?: number;
}

/**
 * Checkpoint manager for session state persistence
 * 
 * Provides crash recovery by saving session state periodically.
 * Uses atomic writes (temp file + rename) for safety.
 * 
 * @example
 * ```typescript
 * const manager = new CheckpointManager(tracer, eventBus, {
 *   checkpointDir: '.checkpoints',
 *   saveInterval: 20,
 *   retentionCount: 5
 * });
 * 
 * // Save checkpoint
 * await manager.saveCheckpoint('session-1', {
 *   sessionId: 'session-1',
 *   timestamp: new Date(),
 *   messageCount: 25,
 *   lastMessage: { role: 'user', content: 'Hello' }
 * });
 * 
 * // Restore checkpoint
 * const state = await manager.restoreCheckpoint('session-1');
 * if (state) {
 *   console.log('Restored session with', state.messageCount, 'messages');
 * }
 * ```
 */
export class CheckpointManager {
  private readonly checkpointDir: string;
  private readonly saveInterval: number;
  private readonly retentionCount: number;

  constructor(
    private readonly tracer: ITracer,
    private readonly eventBus: IEventBus,
    options: CheckpointOptions = {}
  ) {
    // Load configuration with defaults
    this.checkpointDir = options.checkpointDir ?? '.checkpoints';
    this.saveInterval = options.saveInterval ?? 20;
    this.retentionCount = options.retentionCount ?? 5;
  }

  /**
   * Save a checkpoint for a session
   * 
   * Uses atomic write (temp file + rename) to ensure consistency.
   * 
   * @param sessionId - Session ID
   * @param state - Session state to save
   */
  async saveCheckpoint(sessionId: string, state: SessionState): Promise<void> {
    return this.tracer.span('context.checkpoint.save', async (span) => {
      span.setAttribute('sessionId', sessionId);
      span.setAttribute('messageCount', state.messageCount);

      try {
        // Create session checkpoint directory
        const sessionDir = path.join(this.checkpointDir, sessionId);
        await fs.mkdir(sessionDir, { recursive: true });

        // Generate checkpoint filename with timestamp
        const timestamp = Date.now();
        const filename = `checkpoint-${timestamp}.json`;
        const filePath = path.join(sessionDir, filename);
        const tempPath = `${filePath}.tmp`;

        span.setAttribute('filePath', filePath);

        // Prepare checkpoint data
        const checkpointData = {
          ...state,
          timestamp: state.timestamp.toISOString(),
        };

        // Write to temp file first (atomic write)
        await fs.writeFile(tempPath, JSON.stringify(checkpointData, null, 2), 'utf-8');

        // Rename to final path (atomic operation on most filesystems)
        await fs.rename(tempPath, filePath);

        // Publish event
        await this.eventBus.publish(
          new CheckpointSavedEvent(sessionId, filePath, state.messageCount)
        );

        // Cleanup old checkpoints
        await this.cleanupOldCheckpoints(this.retentionCount, sessionId);

        span.setStatus('ok');
      } catch (error) {
        const errorMsg = (error as Error).message;
        span.setStatus('error', errorMsg);
        throw new Error(`Failed to save checkpoint: ${errorMsg}`);
      }
    });
  }

  /**
   * Restore the most recent checkpoint for a session
   * 
   * @param sessionId - Session ID
   * @returns Session state if found, null if no checkpoint exists
   */
  async restoreCheckpoint(sessionId: string): Promise<SessionState | null> {
    return this.tracer.span('context.checkpoint.restore', async (span) => {
      span.setAttribute('sessionId', sessionId);

      try {
        const sessionDir = path.join(this.checkpointDir, sessionId);

        // Check if session directory exists
        try {
          await fs.access(sessionDir);
        } catch {
          span.setStatus('ok', 'No checkpoint found');
          return null;
        }

        // List all checkpoint files
        const files = await fs.readdir(sessionDir);
        const checkpointFiles = files
          .filter((f) => f.startsWith('checkpoint-') && f.endsWith('.json'))
          .sort()
          .reverse(); // Most recent first

        if (checkpointFiles.length === 0) {
          span.setStatus('ok', 'No checkpoint files found');
          return null;
        }

        // Load most recent checkpoint
        const latestFile = checkpointFiles[0];
        const filePath = path.join(sessionDir, latestFile);
        span.setAttribute('filePath', filePath);

        const content = await fs.readFile(filePath, 'utf-8');
        const data = JSON.parse(content);

        // Reconstruct state with proper Date objects
        const state: SessionState = {
          ...data,
          timestamp: new Date(data.timestamp),
        };

        span.setAttribute('messageCount', state.messageCount);

        // Publish event
        await this.eventBus.publish(
          new CheckpointRestoredEvent(
            sessionId,
            filePath,
            state.messageCount,
            state.timestamp
          )
        );

        span.setStatus('ok');
        return state;
      } catch (error) {
        const errorMsg = (error as Error).message;
        span.setStatus('error', errorMsg);
        throw new Error(`Failed to restore checkpoint: ${errorMsg}`);
      }
    });
  }

  /**
   * Clean up old checkpoints, keeping only the most recent N
   * 
   * @param keepCount - Number of checkpoints to retain
   * @param sessionId - Optional session ID (if not provided, cleans all sessions)
   */
  async cleanupOldCheckpoints(keepCount: number, sessionId?: string): Promise<void> {
    return this.tracer.span('context.checkpoint.cleanup', async (span) => {
      span.setAttribute('keepCount', keepCount);
      if (sessionId) {
        span.setAttribute('sessionId', sessionId);
      }

      try {
        // Get session directories to clean
        const sessionsToClean: string[] = [];

        if (sessionId) {
          sessionsToClean.push(sessionId);
        } else {
          // Clean all sessions
          try {
            const dirs = await fs.readdir(this.checkpointDir);
            sessionsToClean.push(...dirs);
          } catch {
            // Directory doesn't exist, nothing to clean
            span.setStatus('ok', 'No checkpoint directory found');
            return;
          }
        }

        let totalDeleted = 0;

        for (const session of sessionsToClean) {
          const sessionDir = path.join(this.checkpointDir, session);

          try {
            // List checkpoint files
            const files = await fs.readdir(sessionDir);
            const checkpointFiles = files
              .filter((f) => f.startsWith('checkpoint-') && f.endsWith('.json'))
              .sort()
              .reverse(); // Most recent first

            // Delete old checkpoints
            if (checkpointFiles.length > keepCount) {
              const filesToDelete = checkpointFiles.slice(keepCount);

              for (const file of filesToDelete) {
                const filePath = path.join(sessionDir, file);
                await fs.unlink(filePath);
                totalDeleted++;
              }
            }
          } catch (error) {
            // Log but continue cleanup
            console.warn(`Error cleaning checkpoints for session ${session}:`, error);
          }
        }

        span.setAttribute('deletedCount', totalDeleted);
        span.setStatus('ok');
      } catch (error) {
        const errorMsg = (error as Error).message;
        span.setStatus('error', errorMsg);
        throw new Error(`Failed to cleanup checkpoints: ${errorMsg}`);
      }
    });
  }

  /**
   * Check if a checkpoint should be saved based on message count
   * 
   * @param messageCount - Current message count
   * @returns True if checkpoint should be saved
   */
  shouldSaveCheckpoint(messageCount: number): boolean {
    return messageCount > 0 && messageCount % this.saveInterval === 0;
  }

  /**
   * Get the save interval configuration
   * 
   * @returns Save interval (messages)
   */
  getSaveInterval(): number {
    return this.saveInterval;
  }
}
