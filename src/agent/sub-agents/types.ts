/**
 * Types for sub-agent management
 */

/**
 * Options for spawning a sub-agent
 */
export interface SpawnOptions {
  /**
   * Task description for the sub-agent
   */
  task: string;

  /**
   * Optional model to use (auto-selected if not provided)
   */
  model?: string;

  /**
   * Optional agent ID (generated if not provided)
   */
  agentId?: string;

  /**
   * Keep the agent alive after completion (default: false)
   */
  keepAlive?: boolean;

  /**
   * Timeout in seconds (default: 600)
   */
  timeout?: number;
}

/**
 * Information about an active sub-agent
 */
export interface AgentInfo {
  /**
   * Unique agent ID
   */
  agentId: string;

  /**
   * Model being used by this agent
   */
  model: string;

  /**
   * Timestamp when the agent was spawned
   */
  spawned: Date;

  /**
   * Current status of the agent
   */
  status: 'active' | 'completed' | 'failed';

  /**
   * Task description
   */
  task: string;

  /**
   * Session ID in the Copilot SDK
   */
  sessionId?: string;
}

/**
 * Result of spawning a sub-agent
 */
export interface SpawnResult {
  /**
   * Agent ID
   */
  agentId: string;

  /**
   * Response from the sub-agent
   */
  response: string;

  /**
   * Whether the task completed successfully
   */
  success: boolean;

  /**
   * Duration in milliseconds
   */
  durationMs?: number;
}
