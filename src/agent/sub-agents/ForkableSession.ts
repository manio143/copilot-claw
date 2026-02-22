/**
 * Forkable session wrapper for context cloning
 * 
 * Enables forking sessions with cloned context from parent sessions.
 * Integrates with:
 * - PBI-2.3 SubAgentManager for spawning forked agents
 * - PBI-2.1 ModelSelector for model selection and summarization
 * - PBI-2.2 SmartCompactionSession (automatic via SubAgentManager)
 * - Phase 0 ITracer for distributed tracing
 */

import { SubAgentManager } from './SubAgentManager.js';
import { ModelSelector } from '../model-selection/ModelSelector.js';
import { TaskType } from '../model-selection/types.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import {
  ForkOptions,
  ForkResult,
  SessionMessage,
  ContextDepth,
} from './fork-types.js';

/**
 * ForkableSession class
 * 
 * Manages forking of sessions with context cloning.
 * Supports multiple context depth strategies:
 * - full: Clone all messages
 * - recent: Clone last N messages
 * - summary: Use AI to summarize conversation
 * 
 * @example
 * ```typescript
 * const forkable = new ForkableSession(
 *   subAgentManager,
 *   modelSelector,
 *   tracer
 * );
 * 
 * // Fork with recent context
 * const result = await forkable.fork({
 *   task: 'Analyze the previous conversation for security issues',
 *   parentSessionId: 'session-123',
 *   contextDepth: 'recent',
 *   recentCount: 10
 * });
 * 
 * console.log('Fork ID:', result.forkId);
 * console.log('Response:', result.response);
 * console.log('Context used:', result.contextUsed, 'messages');
 * ```
 */
export class ForkableSession {
  /**
   * Default number of recent messages to clone
   */
  private static readonly DEFAULT_RECENT_COUNT = 10;

  /**
   * Default context depth strategy
   */
  private static readonly DEFAULT_CONTEXT_DEPTH: ContextDepth = 'recent';

  /**
   * Mock message store for demo purposes
   * TODO: Replace with actual session message retrieval from Copilot SDK
   */
  private mockMessages: Map<string, SessionMessage[]> = new Map();

  constructor(
    private readonly subAgentManager: SubAgentManager,
    private readonly modelSelector: ModelSelector,
    private readonly tracer: ITracer
  ) {}

  /**
   * Fork a session with context cloning
   * 
   * Algorithm:
   * 1. Validate options and apply defaults
   * 2. Retrieve parent session messages
   * 3. Clone context based on depth strategy
   * 4. Format context as system prompt
   * 5. Spawn sub-agent with context + task
   * 6. Auto-integrate result if enabled
   * 7. Return fork result
   * 
   * @param options - Fork options
   * @returns Promise resolving to fork result
   * 
   * @throws Error if fork fails
   */
  async fork(options: ForkOptions): Promise<ForkResult> {
    return this.tracer.span('sub-agent.fork', async (span) => {
      const startTime = Date.now();

      span.setAttribute('parentSessionId', options.parentSessionId);
      span.setAttribute('contextMode', options.contextMode);

      try {
        if (options.contextMode === 'exact') {
          return await this.forkExact(options, span, startTime);
        } else {
          return await this.forkSummary(options, span, startTime);
        }
      } catch (error) {
        const errorMsg = (error as Error).message;
        span.setStatus('error', errorMsg);
        throw error;
      }
    });
  }

  /**
   * Exact fork: clone session state directory for byte-identical context (KV cache hit)
   */
  private async forkExact(
    options: ForkOptions,
    span: any,
    startTime: number
  ): Promise<ForkResult> {
    if (!options.sourceSessionId) {
      throw new Error('sourceSessionId is required for exact fork');
    }

    span.setAttribute('sourceSessionId', options.sourceSessionId);

    const spawnResult = await this.subAgentManager.spawn({
      task: options.task,
      model: options.model,
      keepAlive: options.keepAlive || false,
      timeout: options.timeout,
      cloneFromSessionId: options.sourceSessionId,
    });

    const durationMs = Date.now() - startTime;

    const result: ForkResult = {
      forkId: spawnResult.agentId,
      response: undefined,
      contextUsed: -1, // exact copy, count not meaningful
      success: true,
      durationMs,
      contextDepth: 'full',
      contextMode: 'exact',
      model: spawnResult.model,
    };

    span.setAttribute('success', true);
    span.setAttribute('durationMs', durationMs);
    span.setStatus('ok');

    return result;
  }

  /**
   * Summary fork: retrieve messages, summarize, and spawn with context in prompt
   */
  private async forkSummary(
    options: ForkOptions,
    span: any,
    startTime: number
  ): Promise<ForkResult> {
    const contextDepth = options.contextDepth || ForkableSession.DEFAULT_CONTEXT_DEPTH;
    const recentCount = options.recentCount || ForkableSession.DEFAULT_RECENT_COUNT;

    span.setAttribute('contextDepth', contextDepth);

    const messages = await this.getSessionMessages(options.parentSessionId);
    span.setAttribute('totalMessagesAvailable', messages.length);

    const clonedContext = await this.cloneContext(messages, contextDepth, recentCount);
    const contextUsed = this.countMessagesInContext(clonedContext);
    span.setAttribute('contextUsed', contextUsed);

    const taskWithContext = this.formatTaskWithContext(options.task, clonedContext, contextDepth);

    const spawnResult = await this.subAgentManager.spawn({
      task: taskWithContext,
      model: options.model,
      keepAlive: options.keepAlive || false,
      timeout: options.timeout,
    });

    const durationMs = Date.now() - startTime;

    const result: ForkResult = {
      forkId: spawnResult.agentId,
      response: undefined,
      contextUsed,
      success: true,
      durationMs,
      contextDepth,
      contextMode: 'summary',
      model: spawnResult.model,
    };

    span.setAttribute('success', true);
    span.setAttribute('durationMs', durationMs);
    span.setStatus('ok');

    return result;
  }

  /**
   * Clone context based on depth strategy
   * 
   * @param messages - All messages from parent session
   * @param depth - Context depth strategy
   * @param recentCount - Number of recent messages for 'recent' strategy
   * @returns Cloned context as formatted string
   */
  private async cloneContext(
    messages: SessionMessage[],
    depth: ContextDepth,
    recentCount: number
  ): Promise<string> {
    switch (depth) {
      case 'full':
        return this.formatMessages(messages);

      case 'recent':
        const recent = messages.slice(-recentCount);
        return this.formatMessages(recent);

      case 'summary':
        return await this.summarizeContext(messages);

      default:
        // Fallback to recent with default count
        return this.formatMessages(messages.slice(-ForkableSession.DEFAULT_RECENT_COUNT));
    }
  }

  /**
   * Format messages as conversation history
   * 
   * @param messages - Messages to format
   * @returns Formatted conversation history
   */
  private formatMessages(messages: SessionMessage[]): string {
    if (messages.length === 0) {
      return 'No previous context available.';
    }

    const formatted = messages.map((msg) => {
      const role = msg.role.toUpperCase();
      const timestamp = msg.timestamp 
        ? ` [${msg.timestamp.toISOString()}]` 
        : '';
      return `[${role}${timestamp}]\n${msg.content}`;
    });

    return formatted.join('\n\n');
  }

  /**
   * Summarize context using AI
   * Uses ModelSelector to choose optimal model for summarization
   * 
   * @param messages - Messages to summarize
   * @returns Summary of conversation
   */
  private async summarizeContext(messages: SessionMessage[]): Promise<string> {
    const history = this.formatMessages(messages);

    // Use ModelSelector for optimal model (RESEARCH task, medium complexity)
    const model = this.modelSelector.selectForTask(TaskType.RESEARCH, 'medium');
    
    // TODO: Call AI to summarize (mock for now)
    // In future phases, this would use the Copilot SDK to generate a summary
    // For now, return a truncated version with metadata
    const truncated = history.length > 500 
      ? history.substring(0, 500) + '...' 
      : history;

    return `[AI Summary of ${messages.length} messages using model: ${model}]\n\n${truncated}`;
  }

  /**
   * Format task with context as system prompt
   * 
   * @param task - Original task
   * @param context - Cloned context
   * @param depth - Context depth strategy used
   * @returns Task with context prepended
   */
  private formatTaskWithContext(
    task: string,
    context: string,
    depth: ContextDepth
  ): string {
    const contextLabel = this.getContextLabel(depth);
    
    return `You are continuing a conversation. ${contextLabel}

--- PREVIOUS CONTEXT ---
${context}
--- END CONTEXT ---

Your task:
${task}`;
  }

  /**
   * Get context label for system prompt
   * 
   * @param depth - Context depth strategy
   * @returns Human-readable label
   */
  private getContextLabel(depth: ContextDepth): string {
    switch (depth) {
      case 'full':
        return 'The full conversation history is provided below.';
      case 'recent':
        return 'Recent conversation history is provided below.';
      case 'summary':
        return 'A summary of the conversation is provided below.';
      default:
        return 'Previous context is provided below.';
    }
  }

  /**
   * Count messages in context string
   * Rough estimate based on message separators
   * 
   * @param context - Context string
   * @returns Estimated message count
   */
  private countMessagesInContext(context: string): number {
    if (!context || context === 'No previous context available.') {
      return 0;
    }

    // Count [USER] and [ASSISTANT] markers
    const matches = context.match(/\[(USER|ASSISTANT|SYSTEM)\]/g);
    return matches ? matches.length : 0;
  }

  /**
   * Get messages from a session
   * 
   * TODO: Replace with actual Copilot SDK session message retrieval
   * For now, returns mock messages for testing
   * 
   * @param sessionId - Session ID
   * @returns Array of session messages
   */
  private async getSessionMessages(sessionId: string): Promise<SessionMessage[]> {
    // Mock implementation for testing
    const messages = this.mockMessages.get(sessionId);
    
    if (messages) {
      return messages;
    }

    // Return empty array if no messages found
    return [];
  }

  /**
   * Add mock messages for testing
   * TODO: Remove this once actual session message retrieval is implemented
   * 
   * @param sessionId - Session ID
   * @param messages - Messages to add
   */
  addMockMessages(sessionId: string, messages: SessionMessage[]): void {
    this.mockMessages.set(sessionId, messages);
  }
}
