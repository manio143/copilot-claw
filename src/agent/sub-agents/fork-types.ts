/**
 * Types for fork capability (context cloning)
 */

/**
 * Context depth strategy for forking
 */
export type ContextDepth = 'full' | 'recent' | 'summary';

/**
 * Options for forking a session
 */
export interface ForkOptions {
  /**
   * Task description for the forked agent
   */
  task: string;

  /**
   * Parent session ID to clone context from
   */
  parentSessionId: string;

  /**
   * Context depth strategy (default: 'recent')
   * - 'full': Clone all messages from parent session
   * - 'recent': Clone last N messages (default: 10)
   * - 'summary': Use AI to summarize conversation history
   */
  contextDepth?: ContextDepth;

  /**
   * Number of recent messages to clone when using 'recent' strategy
   * Default: 10
   */
  recentCount?: number;

  /**
   * Whether to auto-integrate the result back into the parent session
   * Default: true
   */
  autoIntegrate?: boolean;

  /**
   * Optional model to use (auto-selected if not provided)
   */
  model?: string;

  /**
   * Keep the forked agent alive after completion (default: false)
   */
  keepAlive?: boolean;

  /**
   * Timeout in seconds (default: 600)
   */
  timeout?: number;
}

/**
 * Result of forking a session
 */
export interface ForkResult {
  /**
   * ID of the forked agent
   */
  forkId: string;

  /**
   * Response from the forked agent (undefined in non-blocking mode)
   */
  response?: string;

  /**
   * Number of messages cloned from parent context
   */
  contextUsed: number;

  /**
   * Whether the fork spawn succeeded
   */
  success: boolean;

  /**
   * Duration in milliseconds (spawn time, not completion time)
   */
  durationMs?: number;

  /**
   * Context depth strategy used
   */
  contextDepth?: ContextDepth;

  /**
   * Model used by the forked agent
   */
  model?: string;
}

/**
 * Represents a message in a session
 */
export interface SessionMessage {
  /**
   * Role of the message sender
   */
  role: 'user' | 'assistant' | 'system';

  /**
   * Content of the message
   */
  content: string;

  /**
   * Timestamp when the message was created
   */
  timestamp?: Date;
}
