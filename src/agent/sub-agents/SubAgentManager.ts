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
import * as path from 'path';
import { ICopilotClient } from '../domain/interfaces/ICopilotClient.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { IEventBus } from '../../core/interfaces/IEventBus.js';
import { MCPServerConfigType } from '../../core/config/AppConfig.js';
import { IWorkspaceInstructionLoader } from '../domain/interfaces/IWorkspaceInstructionLoader.js';
import { ModelSelector } from '../model-selection/ModelSelector.js';
import { ComplexityAnalyzer } from '../model-selection/ComplexityAnalyzer.js';
import { SmartCompactionSession } from '../context/SmartCompactionSession.js';
import { SpawnOptions, AgentInfo, SpawnResult } from './types.js';
import {
  SubAgentSpawnedEvent,
  SubAgentCompletedEvent,
  SubAgentFailedEvent,
} from './events.js';
import type { IMessageBroker } from '../../communication/domain/IMessageBroker.js';
import type { AgentStateManager } from '../../communication/infrastructure/AgentStateManager.js';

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
   * Map of completed agents (history)
   * Key: agentId
   * Value: AgentInfo with completion details
   * Keeps completed agents for a grace period to prevent "not found" errors
   */
  private completedAgents: Map<string, AgentInfo> = new Map();

  /**
   * Completion waiters - resolve when agent finishes
   */
  private completionWaiters: Map<string, Array<(info: AgentInfo) => void>> = new Map();

  /**
   * Complexity analyzer for task analysis
   */
  private complexityAnalyzer: ComplexityAnalyzer;

  constructor(
    private readonly client: ICopilotClient,
    private readonly tracer: ITracer,
    private readonly eventBus: IEventBus,
    private readonly modelSelector: ModelSelector,
    private readonly contextManager: SmartCompactionSession,
    private readonly workspaceInstructionLoader: IWorkspaceInstructionLoader,
    private readonly workspaceRoot: string,
    private readonly instructionFiles: string[],
    private readonly skillDirectories: string[],
    private readonly excludedTools: string[],
    private readonly mcpServers?: Record<string, MCPServerConfigType>,
    private readonly messageBroker?: IMessageBroker,
    private readonly agentStateManager?: AgentStateManager
  ) {
    this.complexityAnalyzer = new ComplexityAnalyzer();
    this.setupEventHandlers();
  }

  /**
   * Latest response content for sub-agents (keyed by agentId).
   * Keeps only the last non-empty assistant.message content — the final answer
   * after all tool use is done. Consumed when session.idle fires.
   */
  private pendingResponses: Map<string, string> = new Map();

  /**
   * Setup event handlers for tracking sub-agent completion
   * 
   * Listens for assistant.message to capture the latest response content,
   * and session.idle to finalize completion and notify parent.
   * 
   * @private
   */
  private setupEventHandlers(): void {
    // Capture latest response content from assistant.message events
    this.eventBus.subscribe('assistant.message', async (event: any) => {
      const sessionId = event.payload?.sessionId;
      if (!sessionId) return;

      const agentEntry = Array.from(this.activeAgents.entries()).find(
        ([_, info]) => info.sessionId === sessionId
      );
      if (!agentEntry) return;

      const [agentId] = agentEntry;
      const content = event.payload?.content || '';
      if (content) {
        // Keep only the latest non-empty content (the final response)
        this.pendingResponses.set(agentId, content);
      }
    });

    // Finalize on session.idle — the sub-agent is done
    this.eventBus.subscribe('session.idle', async (event: any) => {
      const sessionId = event.payload?.sessionId;
      if (!sessionId) return;

      const agentEntry = Array.from(this.activeAgents.entries()).find(
        ([_, info]) => info.sessionId === sessionId
      );
      if (!agentEntry) return;

      const [agentId, agentInfo] = agentEntry;

      // Only process if agent is still running
      if (agentInfo.status !== 'running') return;

      // Finalize completion
      const endTime = Date.now();
      const durationMs = endTime - agentInfo.spawned.getTime();

      agentInfo.status = 'completed';
      agentInfo.response = this.pendingResponses.get(agentId) || '';
      agentInfo.durationMs = durationMs;
      this.pendingResponses.delete(agentId);

      // Clear wall-clock timeout if still pending
      if (agentInfo._timeoutHandle) {
        clearTimeout(agentInfo._timeoutHandle);
        agentInfo._timeoutHandle = undefined;
      }

      // Move to completed history
      this.completedAgents.set(agentId, agentInfo);

      // Keep in active for a grace period (30 seconds) before removing
      const cleanupTimer = setTimeout(() => {
        this.activeAgents.delete(agentId);
      }, 30000);
      cleanupTimer.unref?.();

      // Publish completed event
      await this.eventBus.publish(
        new SubAgentCompletedEvent(agentId, true, durationMs)
      );

      // Update communication layer
      this.agentStateManager?.setStatus(agentId, 'completed', 'Task completed');

      // Auto-notify parent session (infrastructure-level, not LLM-dependent)
      if (agentInfo.parentSessionId && this.messageBroker) {
        const summary = agentInfo.response
          ? `Sub-agent "${agentId}" completed:\n${agentInfo.response}`
          : `Sub-agent "${agentId}" completed (no response captured)`;
        await this.messageBroker.send({
          id: `completion-${agentId}-${Date.now()}`,
          from: agentId,
          to: agentInfo.parentSessionId,
          type: 'completion',
          content: summary,
          priority: 'high',
          timestamp: Date.now(),
        });
      }

      // Notify any waiters
      const waiters = this.completionWaiters.get(agentId);
      if (waiters) {
        waiters.forEach(resolve => resolve(agentInfo));
        this.completionWaiters.delete(agentId);
      }

      console.log(`✅ Sub-agent ${agentId} completed (${durationMs}ms)`);
    });

    // Listen for error events to track failures
    this.eventBus.subscribe('session.error', async (event: any) => {
      const sessionId = event.payload?.sessionId;
      if (!sessionId) return;

      // Find agent by session ID
      const agentEntry = Array.from(this.activeAgents.entries()).find(
        ([_, info]) => info.sessionId === sessionId
      );

      if (!agentEntry) return;

      const [agentId, agentInfo] = agentEntry;

      // Only process if agent is still running
      if (agentInfo.status !== 'running') return;

      // Update agent status to failed
      const error = event.payload?.error || 'Unknown error';
      agentInfo.status = 'failed';
      agentInfo.error = error;

      // Clear wall-clock timeout if still pending
      if (agentInfo._timeoutHandle) {
        clearTimeout(agentInfo._timeoutHandle);
        agentInfo._timeoutHandle = undefined;
      }

      // Publish failed event
      await this.eventBus.publish(
        new SubAgentFailedEvent(agentId, error, agentInfo.task)
      );

      // Update communication layer
      this.agentStateManager?.setStatus(agentId, 'error', error);
      this.agentStateManager?.recordError(agentId, error);

      // Auto-notify parent session of failure
      if (agentInfo.parentSessionId && this.messageBroker) {
        await this.messageBroker.send({
          id: `failure-${agentId}-${Date.now()}`,
          from: agentId,
          to: agentInfo.parentSessionId,
          type: 'completion',
          content: `Sub-agent "${agentId}" failed: ${error}`,
          priority: 'high',
          timestamp: Date.now(),
        });
      }

      // Notify any waiters
      const waiters = this.completionWaiters.get(agentId);
      if (waiters) {
        waiters.forEach(resolve => resolve(agentInfo));
        this.completionWaiters.delete(agentId);
      }

      console.error(`❌ Sub-agent ${agentId} failed: ${error}`);
    });

    // Listen for tool execution events to track sub-agent progress
    this.eventBus.subscribe('tool.execution_start', async (event: any) => {
      const sessionId = event.payload?.sessionId;
      if (!sessionId) return;

      const agentEntry = Array.from(this.activeAgents.entries()).find(
        ([_, info]) => info.sessionId === sessionId && info.status === 'running'
      );
      if (!agentEntry) return;

      const [agentId] = agentEntry;
      const toolName = event.payload?.toolName || 'unknown';
      this.agentStateManager?.setStatus(agentId, 'thinking', `Using tool: ${toolName}`, toolName);
    });

    this.eventBus.subscribe('tool.execution_complete', async (event: any) => {
      const sessionId = event.payload?.sessionId;
      if (!sessionId) return;

      const agentEntry = Array.from(this.activeAgents.entries()).find(
        ([_, info]) => info.sessionId === sessionId && info.status === 'running'
      );
      if (!agentEntry) return;

      const [agentId] = agentEntry;
      this.agentStateManager?.setStatus(agentId, 'thinking', 'Processing...');
    });
  }

  /**
   * Spawn a new sub-agent (non-blocking)
   * 
   * Algorithm:
   * 1. Generate agentId if not provided (UUID)
   * 2. Analyze task to determine complexity
   * 3. Use ModelSelector to choose model (if not specified)
   * 4. Create session via SmartCompactionSession
   * 5. Build system prompt with parent context
   * 6. Store agent info with status="running" in active agents map
   * 7. Publish SubAgentSpawnedEvent
   * 8. Send task to session (fire-and-forget)
   * 9. Return immediately with agentId and sessionId
   * 
   * Note: This is non-blocking. Use sessions_status tool to check completion.
   * Child agents will notify parent when complete via sessions_send.
   * 
   * @param options - Spawn options
   * @param parentSessionId - Optional parent session ID for agent-to-agent communication
   * @returns Promise resolving to spawn result (non-blocking)
   * 
   * @throws Error if spawn setup fails
   */
  async spawn(options: SpawnOptions, parentSessionId?: string): Promise<SpawnResult> {
    return this.tracer.span('sub-agent.spawn', async (span) => {
      const startTime = Date.now();

      // 1. Generate agentId if not provided
      const agentId = options.agentId || randomUUID();
      span.setAttribute('agentId', agentId);
      span.setAttribute('task', options.task);
      if (parentSessionId) {
        span.setAttribute('parentSessionId', parentSessionId);
      }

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

        // 4. Create session via SmartCompactionSession (or clone existing)
        // 5. Build system prompt with parent context
        const systemPrompt = await this.buildSubAgentSystemPrompt(parentSessionId);
        
        const skillDirectories = [
          this.resolveWorkspaceSkillsDir(),
          ...this.skillDirectories,
        ].filter(Boolean);

        const excludedTools = Array.from(new Set(['bash', ...this.excludedTools]));

        const sessionConfig = {
          model,
          infiniteSessions: {
            enabled: true,
            backgroundCompactionThreshold: 0.8,
            bufferExhaustionThreshold: 0.95,
          },
          systemPrompt,
          workingDirectory: this.workspaceRoot,
          skillDirectories,
          excludedTools,
          mcpServers: this.buildMcpServersConfig(),
        };

        let sessionResult;
        if (options.cloneFromSessionId) {
          span.setAttribute('cloneFromSessionId', options.cloneFromSessionId);
          sessionResult = await this.contextManager.cloneSession(
            options.cloneFromSessionId,
            sessionConfig
          );
        } else {
          sessionResult = await this.contextManager.createSession(sessionConfig);
        }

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

        // 6. Store agent info with status="running" in active agents map
        const agentInfo: AgentInfo = {
          agentId,
          model,
          spawned: new Date(),
          status: 'running',
          task: options.task,
          sessionId,
          parentSessionId,
        };
        this.activeAgents.set(agentId, agentInfo);

        // 6b. Register with communication layer
        this.agentStateManager?.register(agentId, 'spawning');
        this.agentStateManager?.setStatus(agentId, 'thinking', options.task);
        if (parentSessionId) {
          this.messageBroker?.registerRelationship(agentId, parentSessionId);
        }

        // 7. Publish SubAgentSpawnedEvent
        await this.eventBus.publish(
          new SubAgentSpawnedEvent(agentId, model, options.task, sessionId)
        );

        // 8. Send task to session (fire-and-forget)
        // Don't await - let it run in background
        this.sendTaskToAgent(agentId, sessionId, options.task, options.keepAlive || false)
          .catch(error => {
            console.error(`Error sending task to agent ${agentId}:`, error);
            // Update agent status to failed
            const agentInfo = this.activeAgents.get(agentId);
            if (agentInfo) {
              agentInfo.status = 'failed';
              agentInfo.error = error.message;
            }
            // Publish failed event
            this.eventBus.publish(
              new SubAgentFailedEvent(agentId, error.message, options.task)
            );
          });

        // 8b. Arm wall-clock timeout to forcibly stop the agent if it runs too long
        const timeoutSeconds = options.timeout ?? 1800; // Default: 30 minutes
        if (timeoutSeconds > 0) {
          const timeoutMs = timeoutSeconds * 1000;
          const handle = setTimeout(() => {
            const info = this.activeAgents.get(agentId);
            if (info && info.status === 'running') {
              console.warn(`⏰ Sub-agent ${agentId} timed out after ${timeoutSeconds}s — terminating`);
              this.terminateAgent(agentId, `Timed out after ${timeoutSeconds}s`).catch(err => {
                console.warn(`Error terminating timed-out agent ${agentId}:`, err);
              });
            }
          }, timeoutMs);
          handle.unref?.();
          const registeredInfo = this.activeAgents.get(agentId);
          if (registeredInfo) {
            registeredInfo._timeoutHandle = handle;
          }
        }

        const durationMs = Date.now() - startTime;
        span.setAttribute('spawnDurationMs', durationMs);
        span.setStatus('ok');

        // 9. Return immediately with agentId and sessionId
        return {
          agentId,
          sessionId,
          status: 'running',
          model,
          task: options.task,
        };
      } catch (error) {
        const errorMsg = (error as Error).message;
        span.setStatus('error', errorMsg);

        // Publish failed event
        await this.eventBus.publish(
          new SubAgentFailedEvent(agentId, errorMsg, options.task)
        );

        throw error;
      }
    });
  }

  /**
   * Build system prompt for sub-agent with parent context
   * 
   * Loads workspace instructions and appends sub-agent context,
   * then appends completion protocol for parent coordination.
   * 
   * @param parentSessionId - Optional parent session ID
   * @returns System prompt string
   * 
   * @private
   */
  private async buildSubAgentSystemPrompt(parentSessionId?: string): Promise<string> {
    const workspaceInstructions = await this.workspaceInstructionLoader.loadInstructions(
      this.workspaceRoot,
      this.instructionFiles
    );

    let prompt = workspaceInstructions || '';

    if (parentSessionId) {
      const subAgentContext = `# Sub-Agent Context

You are a **sub-agent** spawned by parent agent \`${parentSessionId}\`.

## Instructions

1. **Focus on your task** — use the tools available to gather information and complete the work.
2. **Be thorough but efficient** — read what you need, avoid redundant tool calls.
3. **Summarize your findings clearly** in your final response.
4. **Stop when done** — your final text response IS your result. The system automatically delivers it to the parent.

You can use \`sessions_send\` to message your parent if you need to communicate during work, but completion notification is handled automatically by the infrastructure.
`;

      if (prompt) {
        prompt += `\n\n---\n\n${subAgentContext}`;
      } else {
        prompt = subAgentContext;
      }
    }

    return prompt;
  }


  /**
   * Send task to agent session (fire-and-forget)
   * Handles the async message sending and cleanup
   * 
   * @param agentId - Agent ID
   * @param sessionId - Session ID
   * @param task - Task description
   * @param keepAlive - Whether to keep session alive after completion
   * 
   * @private
   */
  private async sendTaskToAgent(
    agentId: string,
    sessionId: string,
    task: string,
    keepAlive: boolean
  ): Promise<void> {
    const messageResult = await this.client.sendMessage(sessionId, {
      role: 'user',
      content: task,
    });

    if (messageResult.isFailure()) {
      const error = messageResult.getError();
      console.error(`Failed to send message to agent ${agentId}:`, error);
      throw new Error(`Failed to send message: ${error.message}`);
    }

    // Note: Response handling is now done via event listeners
    // The assistant.message event will update the agent status

    // Cleanup if not keep-alive (delayed to allow event processing)
    if (!keepAlive) {
      // In tests, skip delayed cleanup to avoid async logs after teardown.
      if (process.env.NODE_ENV === 'test') {
        return;
      }

      // Wait a bit for events to process, then cleanup
      const cleanupTimer = setTimeout(() => {
        this.cleanupAgent(agentId, false).catch(err => {
          console.warn(`Cleanup failed for agent ${agentId}:`, err);
        });
      }, 5000); // 5 second delay
      cleanupTimer.unref?.();
    }
  }

  /**
   * Spawn multiple sub-agents in parallel (non-blocking)
   * 
   * Uses Promise.allSettled() to ensure one failure doesn't fail the entire batch.
   * Returns spawn results immediately without waiting for completion.
   * 
   * Algorithm:
   * 1. Create parent span for batch operation
   * 2. Execute all spawns in parallel using Promise.allSettled()
   * 3. Collect results, handling failures gracefully
   * 4. Log failures but continue processing
   * 5. Return all spawn results
   * 
   * @param tasks - Array of spawn options
   * @param parentSessionId - Optional parent session ID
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
   * console.log('Spawned agents:', results.map(r => r.agentId));
   * ```
   */
  async spawnMultiple(tasks: SpawnOptions[], parentSessionId?: string): Promise<SpawnResult[]> {
    return this.tracer.span('sub-agent.spawn-multiple', async (span) => {
      span.setAttribute('taskCount', tasks.length);
      
      // Execute all spawns in parallel
      const results = await Promise.allSettled(
        tasks.map(task => this.spawn(task, parentSessionId))
      );
      
      // Collect results, handle failures gracefully
      const finalResults: SpawnResult[] = [];
      for (const result of results) {
        if (result.status === 'fulfilled') {
          finalResults.push(result.value);
        } else {
          // Log error but don't fail entire batch
          span.addEvent('spawn-failed', { error: result.reason });
          console.error('Spawn failed:', result.reason);
        }
      }
      
      span.setAttribute('successCount', finalResults.length);
      span.setStatus('ok');
      
      return finalResults;
    });
  }

  /**
   * Wait for an agent to complete (or fail), with timeout.
   * If agent is already completed/failed, returns immediately.
   */
  async waitForCompletion(agentId: string, timeoutMs: number = 30000): Promise<AgentInfo | undefined> {
    // Check if already done
    const active = this.activeAgents.get(agentId);
    if (active && (active.status === 'completed' || active.status === 'failed')) {
      return active;
    }
    const completed = this.completedAgents.get(agentId);
    if (completed) {
      return completed;
    }
    if (!active) {
      return undefined; // not found
    }

    // Wait for completion event
    return new Promise<AgentInfo | undefined>((resolve) => {
      const timer = setTimeout(() => {
        // Remove this waiter on timeout
        const waiters = this.completionWaiters.get(agentId);
        if (waiters) {
          const idx = waiters.indexOf(resolve as any);
          if (idx >= 0) waiters.splice(idx, 1);
          if (waiters.length === 0) this.completionWaiters.delete(agentId);
        }
        // Return current state (still running)
        resolve(this.activeAgents.get(agentId) ?? this.completedAgents.get(agentId));
      }, timeoutMs);

      const waiter = (info: AgentInfo) => {
        clearTimeout(timer);
        resolve(info);
      };

      if (!this.completionWaiters.has(agentId)) {
        this.completionWaiters.set(agentId, []);
      }
      this.completionWaiters.get(agentId)!.push(waiter);
    });
  }

  /**
   * Get status of a specific agent
   * 
   * @param agentId - Agent ID to query
      * @returns Agent status or undefined if not found
   */
  getAgentStatus(agentId: string): { 
    agentId: string; 
    status: 'running' | 'completed' | 'failed' | 'not_found'; 
    response?: string; 
    durationMs?: number;
    error?: string;
  } | undefined {
    // Check active agents first
    const activeAgent = this.activeAgents.get(agentId);
    if (activeAgent) {
      return {
        agentId: activeAgent.agentId,
        status: activeAgent.status,
        response: activeAgent.response,
        durationMs: activeAgent.durationMs,
        error: activeAgent.error,
      };
    }

    // Check completed history
    const completedAgent = this.completedAgents.get(agentId);
    if (completedAgent) {
      return {
        agentId: completedAgent.agentId,
        status: completedAgent.status,
        response: completedAgent.response,
        durationMs: completedAgent.durationMs,
        error: completedAgent.error,
      };
    }

    return undefined;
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
   * Forcibly terminate a running agent (timeout or external stop).
   * Marks it failed, closes its session, notifies parent and waiters.
   */
  private async terminateAgent(agentId: string, reason: string): Promise<void> {
    const agentInfo = this.activeAgents.get(agentId);
    if (!agentInfo || agentInfo.status !== 'running') return;

    agentInfo.status = 'failed';
    agentInfo.error = reason;
    if (agentInfo._timeoutHandle) {
      clearTimeout(agentInfo._timeoutHandle);
      agentInfo._timeoutHandle = undefined;
    }

    // Close the underlying session to stop any in-flight SDK work
    await this.cleanupAgent(agentId, false).catch(err => {
      console.warn(`Error closing session for terminated agent ${agentId}:`, err);
    });

    // Publish failed event
    await this.eventBus.publish(new SubAgentFailedEvent(agentId, reason, agentInfo.task));

    // Update communication layer
    this.agentStateManager?.setStatus(agentId, 'error', reason);
    this.agentStateManager?.recordError(agentId, reason);

    // Notify parent
    if (agentInfo.parentSessionId && this.messageBroker) {
      await this.messageBroker.send({
        id: `timeout-${agentId}-${Date.now()}`,
        from: agentId,
        to: agentInfo.parentSessionId,
        type: 'completion',
        content: `Sub-agent "${agentId}" was stopped: ${reason}`,
        priority: 'high',
        timestamp: Date.now(),
      });
    }

    // Resolve any waiters
    const waiters = this.completionWaiters.get(agentId);
    if (waiters) {
      waiters.forEach(resolve => resolve(agentInfo));
      this.completionWaiters.delete(agentId);
    }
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
  private resolveWorkspaceSkillsDir(): string {
    return path.join(this.workspaceRoot, 'skills');
  }

  private buildMcpServersConfig(): Record<string, unknown> | undefined {
    if (!this.mcpServers || Object.keys(this.mcpServers).length === 0) {
      return undefined;
    }

    const mapped: Record<string, any> = {};

    for (const [name, server] of Object.entries(this.mcpServers)) {
      const tools = server.tools && server.tools.length > 0 ? server.tools : ['*'];

      if (server.transport === 'stdio') {
        if (!server.command) {
          this.tracer.span('sub-agent.mcp.skip', async () => {}).catch(() => {});
          continue;
        }
        mapped[name] = {
          type: 'local',
          command: server.command,
          args: server.args ?? [],
          env: server.env,
          cwd: server.cwd,
          timeout: server.timeout,
          tools,
        };
      } else {
        if (!server.url) {
          this.tracer.span('sub-agent.mcp.skip', async () => {}).catch(() => {});
          continue;
        }
        mapped[name] = {
          type: 'http',
          url: server.url,
          headers: server.headers,
          timeout: server.timeout,
          tools,
        };
      }
    }

    return Object.keys(mapped).length > 0 ? mapped : undefined;
  }

}
