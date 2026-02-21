/**
 * Sub-agent manager for orchestrating sub-agent lifecycle
 * 
 * Integrates with:
 * - Phase 0 ITracer for distributed tracing
 * - Phase 0 IEventBus for lifecycle events
 * - PBI-2.1 ModelSelector for automatic model selection
 * - PBI-2.2 SmartCompactionSession for context management
 */

import { randomUUID } from 'crypto';
import { ICopilotClient } from '../domain/interfaces/ICopilotClient.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { IEventBus } from '../../core/interfaces/IEventBus.js';
import { ModelSelector } from '../model-selection/ModelSelector.js';
import { ComplexityAnalyzer } from '../model-selection/ComplexityAnalyzer.js';
import { SmartCompactionSession } from '../context/SmartCompactionSession.js';
import { SpawnOptions, AgentInfo, SpawnResult } from './types.js';
import {
  SubAgentSpawnedEvent,
  SubAgentCompletedEvent,
  SubAgentFailedEvent,
} from './events.js';

/**
 * SubAgentManager class
 * 
 * Manages the lifecycle of sub-agents, from spawning to cleanup.
 * Automatically selects appropriate models and manages context.
 * 
 * @example
 * ```typescript
 * const manager = new SubAgentManager(
 *   client,
 *   tracer,
 *   eventBus,
 *   modelSelector,
 *   contextManager
 * );
 * 
 * // Spawn a sub-agent
 * const result = await manager.spawn({
 *   task: 'Review this code for security issues',
 *   timeout: 300
 * });
 * 
 * console.log('Agent ID:', result.agentId);
 * console.log('Response:', result.response);
 * ```
 */
export class SubAgentManager {
  /**
   * Map of active agents
   * Key: agentId
   * Value: AgentInfo with session details
   */
  private activeAgents: Map<string, AgentInfo> = new Map();

  /**
   * Complexity analyzer for task analysis
   */
  private complexityAnalyzer: ComplexityAnalyzer;

  constructor(
    private readonly client: ICopilotClient,
    private readonly tracer: ITracer,
    private readonly eventBus: IEventBus,
    private readonly modelSelector: ModelSelector,
    private readonly contextManager: SmartCompactionSession
  ) {
    this.complexityAnalyzer = new ComplexityAnalyzer();
  }

  /**
   * Spawn a new sub-agent
   * 
   * Algorithm:
   * 1. Generate agentId if not provided (UUID)
   * 2. Analyze task to determine complexity
   * 3. Use ModelSelector to choose model (if not specified)
   * 4. Create session via SmartCompactionSession
   * 5. Send task to session as first message
   * 6. Wait for completion (with timeout)
   * 7. Store agent info in active agents map
   * 8. Publish SubAgentSpawnedEvent
   * 9. Return agentId and response
   * 
   * @param options - Spawn options
   * @returns Promise resolving to spawn result
   * 
   * @throws Error if spawn fails
   */
  async spawn(options: SpawnOptions): Promise<SpawnResult> {
    return this.tracer.span('sub-agent.spawn', async (span) => {
      const startTime = Date.now();

      // 1. Generate agentId if not provided
      const agentId = options.agentId || randomUUID();
      span.setAttribute('agentId', agentId);
      span.setAttribute('task', options.task);

      try {
        // 2. Analyze task complexity
        const complexity = this.complexityAnalyzer.analyzeTask(options.task);
        span.setAttribute('complexity', complexity);

        // 3. Use ModelSelector to choose model if not specified
        let model = options.model;
        if (!model) {
          const taskType = this.complexityAnalyzer.inferTaskType(options.task);
          model = this.modelSelector.selectForTask(taskType, complexity);
          span.setAttribute('autoSelectedModel', model);
        }
        span.setAttribute('model', model);

        // 4. Create session via SmartCompactionSession
        const sessionResult = await this.contextManager.createSession({
          model,
          infiniteSessions: true,
          systemPrompt: 'You are a helpful AI assistant. Complete the task assigned to you.',
        });

        if (sessionResult.isFailure()) {
          const error = sessionResult.getError();
          span.setStatus('error', error.message);

          // Publish failed event
          await this.eventBus.publish(
            new SubAgentFailedEvent(agentId, error.message, options.task)
          );

          throw new Error(`Failed to create session: ${error.message}`);
        }

        const sessionId = sessionResult.getValue();
        span.setAttribute('sessionId', sessionId);

        // Store agent info in active agents map
        const agentInfo: AgentInfo = {
          agentId,
          model,
          spawned: new Date(),
          status: 'active',
          task: options.task,
          sessionId,
        };
        this.activeAgents.set(agentId, agentInfo);

        // 8. Publish SubAgentSpawnedEvent
        await this.eventBus.publish(
          new SubAgentSpawnedEvent(agentId, model, options.task, sessionId)
        );

        // 5. Send task to session as first message
        const messageResult = await this.client.sendMessage(sessionId, {
          role: 'user',
          content: options.task,
        });

        if (messageResult.isFailure()) {
          const error = messageResult.getError();
          span.setStatus('error', error.message);

          // Update agent status
          agentInfo.status = 'failed';

          // Publish failed event
          await this.eventBus.publish(
            new SubAgentFailedEvent(agentId, error.message, options.task)
          );

          // Cleanup
          await this.cleanupAgent(agentId, options.keepAlive || false);

          throw new Error(`Failed to send message: ${error.message}`);
        }

        const response = messageResult.getValue();
        const durationMs = Date.now() - startTime;

        // Update agent status
        agentInfo.status = 'completed';

        // Publish completed event
        await this.eventBus.publish(
          new SubAgentCompletedEvent(agentId, true, durationMs)
        );

        // Cleanup if not keep-alive
        if (!options.keepAlive) {
          await this.cleanupAgent(agentId, false);
        }

        span.setAttribute('durationMs', durationMs);
        span.setStatus('ok');

        return {
          agentId,
          response: response.content,
          success: true,
          durationMs,
        };
      } catch (error) {
        const errorMsg = (error as Error).message;
        span.setStatus('error', errorMsg);

        // Update agent status if it exists
        const agentInfo = this.activeAgents.get(agentId);
        if (agentInfo) {
          agentInfo.status = 'failed';
        }

        // Publish failed event
        await this.eventBus.publish(
          new SubAgentFailedEvent(agentId, errorMsg, options.task)
        );

        // Attempt cleanup
        try {
          await this.cleanupAgent(agentId, false);
        } catch (cleanupError) {
          // Log but don't throw
          console.warn(`Cleanup failed for agent ${agentId}:`, cleanupError);
        }

        throw error;
      }
    });
  }

  /**
   * Spawn multiple sub-agents in parallel
   * 
   * Uses Promise.allSettled() to ensure one failure doesn't fail the entire batch.
   * Returns partial results even if some spawns fail.
   * 
   * Algorithm:
   * 1. Create parent span for batch operation
   * 2. Execute all spawns in parallel using Promise.allSettled()
   * 3. Collect results, handling failures gracefully
   * 4. Log failures but continue processing
   * 5. Return all results (successful and failed)
   * 
   * @param tasks - Array of spawn options
   * @returns Promise resolving to array of spawn results
   * 
   * @example
   * ```typescript
   * const results = await manager.spawnMultiple([
   *   { task: 'Analyze file A' },
   *   { task: 'Analyze file B' },
   *   { task: 'Analyze file C' }
   * ]);
   * 
   * console.log('Success count:', results.filter(r => r.success).length);
   * ```
   */
  async spawnMultiple(tasks: SpawnOptions[]): Promise<SpawnResult[]> {
    return this.tracer.span('sub-agent.spawn-multiple', async (span) => {
      span.setAttribute('taskCount', tasks.length);
      
      // Execute all spawns in parallel
      const results = await Promise.allSettled(
        tasks.map(task => this.spawn(task))
      );
      
      // Collect results, handle failures gracefully
      const finalResults: SpawnResult[] = [];
      for (const result of results) {
        if (result.status === 'fulfilled') {
          finalResults.push(result.value);
        } else {
          // Log error but don't fail entire batch
          span.addEvent('spawn-failed', { error: result.reason });
          finalResults.push({
            agentId: 'failed',
            response: `Error: ${result.reason}`,
            success: false,
            durationMs: 0,
          });
        }
      }
      
      span.setAttribute('successCount', finalResults.filter(r => r.success).length);
      span.setStatus('ok');
      
      return finalResults;
    });
  }

  /**
   * List all active agents
   * 
   * @returns Array of agent info
   */
  async listAgents(): Promise<AgentInfo[]> {
    return Array.from(this.activeAgents.values());
  }

  /**
   * Destroy a specific agent by ID
   * 
   * @param agentId - Agent ID to destroy
   */
  async destroyAgent(agentId: string): Promise<void> {
    return this.tracer.span('sub-agent.destroy', async (span) => {
      span.setAttribute('agentId', agentId);

      const agentInfo = this.activeAgents.get(agentId);
      if (!agentInfo) {
        span.setStatus('error', 'Agent not found');
        throw new Error(`Agent not found: ${agentId}`);
      }

      try {
        await this.cleanupAgent(agentId, false);
        span.setStatus('ok');
      } catch (error) {
        const errorMsg = (error as Error).message;
        span.setStatus('error', errorMsg);
        throw error;
      }
    });
  }

  /**
   * Cleanup an agent and its resources
   * 
   * @param agentId - Agent ID to cleanup
   * @param keepAlive - Whether to preserve session (keep-alive mode)
   */
  private async cleanupAgent(
    agentId: string,
    keepAlive: boolean
  ): Promise<void> {
    return this.tracer.span('sub-agent.cleanup', async (span) => {
      span.setAttribute('agentId', agentId);
      span.setAttribute('keepAlive', keepAlive);

      const agentInfo = this.activeAgents.get(agentId);
      if (!agentInfo) {
        span.setStatus('ok', 'Agent already cleaned up');
        return;
      }

      try {
        // Close session unless keep-alive
        if (!keepAlive && agentInfo.sessionId) {
          const closeResult = await this.contextManager.closeSession(
            agentInfo.sessionId
          );

          if (closeResult.isFailure()) {
            console.warn(
              `Failed to close session ${agentInfo.sessionId}:`,
              closeResult.getError()
            );
          }
        }

        // Remove from active list
        this.activeAgents.delete(agentId);

        span.setStatus('ok');
      } catch (error) {
        const errorMsg = (error as Error).message;
        span.setStatus('error', errorMsg);
        throw error;
      }
    });
  }

  /**
   * Get info about a specific agent
   * 
   * @param agentId - Agent ID to query
   * @returns Agent info or undefined if not found
   */
  getAgentInfo(agentId: string): AgentInfo | undefined {
    return this.activeAgents.get(agentId);
  }

  /**
   * Cleanup all active agents
   * Should be called during graceful shutdown
   */
  async cleanup(): Promise<void> {
    const agentIds = Array.from(this.activeAgents.keys());

    for (const agentId of agentIds) {
      try {
        await this.cleanupAgent(agentId, false);
      } catch (error) {
        console.warn(`Error cleaning up agent ${agentId}:`, error);
      }
    }
  }
}
