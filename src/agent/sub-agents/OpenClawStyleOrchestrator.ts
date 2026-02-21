/**
 * OpenClaw-style orchestrator for sub-agent spawning
 * 
 * Provides an ergonomic API that mimics OpenClaw's sessions_spawn() pattern.
 * Wraps SubAgentManager with simpler interface and auto-cleanup by default.
 * 
 * Key differences from SubAgentManager:
 * - Simpler API: just spawn({ task: "..." })
 * - Auto-cleanup by default (cleanup='delete')
 * - Returns agentId (result announced back to parent)
 * - Auto-announcement of results to parent session
 * 
 * @example
 * ```typescript
 * const orchestrator = new OpenClawStyleOrchestrator(subAgentManager);
 * 
 * // Simple spawn - auto-cleanup, auto-announce
 * const agentId = await orchestrator.spawn({
 *   task: 'Analyze this log file for errors'
 * });
 * 
 * // Keep-alive mode
 * const agentId2 = await orchestrator.spawn({
 *   task: 'Monitor this API endpoint',
 *   cleanup: 'keep',
 *   announceBack: false
 * });
 * ```
 */

import { SubAgentManager } from './SubAgentManager.js';
import { SpawnResult } from './types.js';

/**
 * Options for spawning a sub-agent in OpenClaw style
 */
export interface OpenClawSpawnOptions {
  /**
   * Task description for the sub-agent
   */
  task: string;

  /**
   * Optional agent ID (generated if not provided)
   */
  agentId?: string;

  /**
   * Cleanup mode: 'delete' (default) or 'keep'
   * - 'delete': Auto-cleanup after completion
   * - 'keep': Keep session alive for further interaction
   */
  cleanup?: 'delete' | 'keep';

  /**
   * Whether to announce result back to parent session
   * Default: true
   */
  announceBack?: boolean;

  /**
   * Optional model to use (auto-selected if not provided)
   */
  model?: string;

  /**
   * Timeout in seconds (default: 600)
   */
  timeout?: number;
}

/**
 * OpenClaw-style orchestrator
 * 
 * Wraps SubAgentManager with ergonomic API that matches OpenClaw patterns.
 */
export class OpenClawStyleOrchestrator {
  constructor(private readonly subAgentManager: SubAgentManager) {}

  /**
   * Spawn a sub-agent with OpenClaw-style semantics
   * 
   * Algorithm:
   * 1. Set defaults (cleanup='delete', announceBack=true)
   * 2. Convert OpenClaw options to SubAgentManager options
   * 3. Call SubAgentManager.spawn()
   * 4. If announceBack=true, announce result to parent
   * 5. Return agentId
   * 
   * @param options - Spawn options
   * @returns Promise resolving to agentId
   * 
   * @throws Error if spawn fails
   */
  async spawn(options: OpenClawSpawnOptions): Promise<string> {
    // 1. Set defaults
    const cleanup = options.cleanup ?? 'delete';
    const announceBack = options.announceBack ?? true;

    // 2. Convert to SubAgentManager options
    const spawnOptions = {
      task: options.task,
      agentId: options.agentId,
      model: options.model,
      timeout: options.timeout,
      keepAlive: cleanup === 'keep', // Invert: cleanup='delete' → keepAlive=false
    };

    // 3. Call SubAgentManager.spawn()
    const result: SpawnResult = await this.subAgentManager.spawn(spawnOptions);

    // 4. Announce result if enabled
    if (announceBack) {
      await this.announceResult(result.agentId, result);
    }

    // 5. Return agentId
    return result.agentId;
  }

  /**
   * Announce sub-agent result back to parent session
   * 
   * For Phase 2, this is a placeholder that logs to console.
   * In future phases, this will inject the announcement into the
   * parent session's message history.
   * 
   * @param agentId - Agent ID that completed
   * @param result - Spawn result with response data
   * 
   * @private
   */
  private async announceResult(
    agentId: string,
    result: SpawnResult
  ): Promise<void> {
    // TODO: Integrate with OpenClaw session context
    // For now, just log the announcement
    const summary = this.formatResultSummary(result);
    const status = result.success ? '✅' : '❌';
    const announcement = `${status} Sub-agent ${agentId} completed: ${summary}`;

    console.log(announcement);

    // TODO: In Phase 3+, inject into parent session:
    // await parentSession.addMessage({
    //   role: 'system',
    //   content: announcement
    // });
  }

  /**
   * Format result summary for announcement
   * 
   * Truncates long responses to keep announcements concise.
   * 
   * @param result - Spawn result
   * @returns Formatted summary (max 100 chars)
   * 
   * @private
   */
  private formatResultSummary(result: SpawnResult): string {
    const content = result.response || '(no response)';

    // Truncate to 100 chars
    if (content.length > 100) {
      return content.substring(0, 100) + '...';
    }

    return content;
  }

  /**
   * List all active agents
   * 
   * Delegates to SubAgentManager.
   * 
   * @returns Array of agent info
   */
  async listAgents() {
    return this.subAgentManager.listAgents();
  }

  /**
   * Get info about a specific agent
   * 
   * Delegates to SubAgentManager.
   * 
   * @param agentId - Agent ID to query
   * @returns Agent info or undefined if not found
   */
  getAgentInfo(agentId: string) {
    return this.subAgentManager.getAgentInfo(agentId);
  }

  /**
   * Destroy a specific agent
   * 
   * Delegates to SubAgentManager.
   * 
   * @param agentId - Agent ID to destroy
   */
  async destroyAgent(agentId: string): Promise<void> {
    return this.subAgentManager.destroyAgent(agentId);
  }
}
