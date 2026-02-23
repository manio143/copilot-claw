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
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ICopilotClient } from '../domain/interfaces/ICopilotClient.js';
import { ContextExtractor } from './ContextExtractor.js';
import {
  ForkOptions,
  ForkResult,
  SessionMessage,
} from './fork-types.js';
import { TranscriptEntry } from '../domain/value-objects/SessionTranscript.js';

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
   * Optional callback to get parent session transcript entries from in-memory history.
   * Used instead of SDK getMessages() which returns raw events, not conversation messages.
   */
  private getParentMessagesCallback?: () => TranscriptEntry[];

  constructor(
    private readonly subAgentManager: SubAgentManager,
    private readonly modelSelector: ModelSelector,
    private readonly tracer: ITracer,
    private readonly copilotClient: ICopilotClient,
    private readonly logger: ILogger
  ) {}

  /**
   * Set the callback for retrieving parent session transcript entries from in-memory history.
   * This is needed because the SDK's getMessages() returns raw session events,
   * not conversation messages, and messages aren't available mid-turn.
   */
  setParentMessagesProvider(provider: () => TranscriptEntry[]): void {
    this.getParentMessagesCallback = provider;
  }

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
      contextMode: 'exact',
      model: spawnResult.model,
    };

    span.setAttribute('success', true);
    span.setAttribute('durationMs', durationMs);
    span.setStatus('ok');

    return result;
  }

  /**
   * Summary fork: retrieve transcript entries, summarize, and spawn with context in prompt
   */
  private async forkSummary(
    options: ForkOptions,
    span: any,
    startTime: number
  ): Promise<ForkResult> {
    const transcriptEntries = await this.getSessionTranscriptEntries(options.parentSessionId);
    span.setAttribute('totalTranscriptEntriesAvailable', transcriptEntries.length);

    // Simplified logic: if < 5 messages → pass verbatim, else → ContextExtractor + last 5 verbatim
    let clonedContext: string;
    let contextUsed: number;
    
    if (transcriptEntries.length < 5) {
      clonedContext = this.formatTranscriptEntries(transcriptEntries);
      contextUsed = transcriptEntries.length;
    } else {
      // Convert transcript entries to SessionMessage format for ContextExtractor
      const messages = this.convertToSessionMessages(transcriptEntries);
      const extractedContext = await this.summarizeContext(messages);
      const lastFiveEntries = transcriptEntries.slice(-5);
      const verbatimContext = this.formatTranscriptEntries(lastFiveEntries);
      
      clonedContext = `${extractedContext}\n\n--- Recent conversation (last 5 entries) ---\n${verbatimContext}`;
      contextUsed = transcriptEntries.length;
    }

    span.setAttribute('contextUsed', contextUsed);

    const taskWithContext = this.formatTaskWithContext(options.task, clonedContext);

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
      contextMode: 'summary',
      model: spawnResult.model,
    };

    span.setAttribute('success', true);
    span.setAttribute('durationMs', durationMs);
    span.setStatus('ok');

    return result;
  }

  // cloneContext method removed - simplified logic in forkSummary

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
      const role = (msg.role || 'unknown').toUpperCase();
      const timestamp = msg.timestamp 
        ? ` [${msg.timestamp.toISOString()}]` 
        : '';
      return `[${role}${timestamp}]\n${msg.content}`;
    });

    return formatted.join('\n\n');
  }

  /**
   * Extract structured context using AI via Copilot SDK
   * Uses ContextExtractor for lossless structured data extraction
   * 
   * @param messages - Messages to extract from
   * @returns Formatted context with extracted state + recent verbatim messages
   */
  private async summarizeContext(messages: SessionMessage[]): Promise<string> {
    // For very short conversations (<= 4 msgs), no need to extract — use full history
    if (messages.length <= 4) {
      return this.formatMessages(messages);
    }

    // Use ModelSelector for optimal model (RESEARCH task, medium complexity)
    const model = this.modelSelector.selectForTask(TaskType.RESEARCH, 'medium');
    
    // Create a temporary session for extraction
    const sessionResult = await this.copilotClient.createSession({
      model,
      temperature: 0.1, // Very low temperature for precise extraction
      maxTokens: 2000,
      systemPrompt: 'You are a precise data extraction assistant. Extract only facts explicitly stated. Do not interpret or infer.',
    });

    if (sessionResult.isFailure()) {
      this.logger.warn('Failed to create extraction session, falling back to truncation', {
        error: sessionResult.getError().message,
      });
      return this.fallbackToTruncation(messages);
    }

    const tempSessionId = sessionResult.getValue();

    try {
      // Use ContextExtractor to perform structured extraction
      const extracted = await ContextExtractor.extract(messages, async (prompt: string) => {
        const result = await this.copilotClient.sendMessage(tempSessionId, {
          role: 'user',
          content: prompt,
        });
        
        if (result.isFailure()) {
          throw new Error(`Extraction failed: ${result.getError().message}`);
        }
        
        return result.getValue().content;
      });

      // Clean up temp session
      await this.copilotClient.closeSession(tempSessionId);

      // Format extracted context for agent consumption
      return ContextExtractor.format(extracted);
    } catch (error) {
      // Clean up on error
      await this.copilotClient.closeSession(tempSessionId);
      
      this.logger.warn('Structured extraction failed, falling back to truncation', {
        error: (error as Error).message,
      });
      
      return this.fallbackToTruncation(messages);
    }
  }

  /**
   * Fallback to simple truncation if extraction fails
   */
  private fallbackToTruncation(messages: SessionMessage[]): string {
    const history = this.formatMessages(messages);
    const truncated = history.length > 500 ? history.substring(0, 500) + '...' : history;
    return `[Conversation with ${messages.length} messages]\n\n${truncated}`;
  }

  /**
   * Format task with context as system prompt
   * 
   * @param task - Original task
   * @param context - Cloned context
   * @returns Task with context prepended
   */
  private formatTaskWithContext(
    task: string,
    context: string
  ): string {
    return `You are continuing a conversation. Previous context is provided below.

--- PREVIOUS CONTEXT ---
${context}
--- END CONTEXT ---

Your task:
${task}`;
  }

  // getContextLabel method removed - simplified formatting

  // countMessagesInContext method removed - no longer needed

  /**
   * Get transcript entries from a session using the in-memory provider
   * 
   * @param sessionId - Session ID
   * @returns Array of transcript entries
   */
  private async getSessionTranscriptEntries(sessionId: string): Promise<TranscriptEntry[]> {
    // Use in-memory transcript provider 
    if (this.getParentMessagesCallback) {
      const entries = this.getParentMessagesCallback();
      this.logger.info('Retrieved transcript entries from in-memory provider', {
        sessionId,
        entryCount: entries.length,
      });
      return entries;
    }

    // No transcript provider available
    this.logger.warn('No transcript provider available', { sessionId });
    return [];
  }

  /**
   * Format transcript entries as conversation history
   * 
   * @param entries - Transcript entries to format
   * @returns Formatted conversation history
   */
  private formatTranscriptEntries(entries: TranscriptEntry[]): string {
    if (entries.length === 0) {
      return 'No previous context available.';
    }

    const formatted = entries.map((entry) => {
      const timestamp = ` [${entry.timestamp}]`;
      
      switch (entry.type) {
        case 'user_message':
          return `[USER${timestamp}]\n${entry.content}`;
        
        case 'assistant_message':
          let content = `[ASSISTANT${timestamp}]\n${entry.content}`;
          if (entry.toolCalls && entry.toolCalls.length > 0) {
            const toolCallsStr = entry.toolCalls.map(tc => 
              `Tool call: ${tc.name}(${JSON.stringify(tc.arguments)})`
            ).join(', ');
            content += `\n${toolCallsStr}`;
          }
          return content;
        
        case 'assistant_reasoning':
          return `[THINKING${timestamp}]\n${entry.content}`;
        
        case 'tool_start':
          return `[TOOL_CALL${timestamp}]\n${entry.toolName}(${JSON.stringify(entry.arguments)})`;
        
        case 'system_message':
          return `[SYSTEM${timestamp}]\n${entry.content}`;
        
        default:
          return `[UNKNOWN${timestamp}]\n${JSON.stringify(entry)}`;
      }
    });

    return formatted.join('\n\n');
  }

  /**
   * Convert transcript entries to SessionMessage format for ContextExtractor
   * 
   * @param entries - Transcript entries
   * @returns Array of session messages
   */
  private convertToSessionMessages(entries: TranscriptEntry[]): SessionMessage[] {
    const messages: SessionMessage[] = [];
    
    for (const entry of entries) {
      const timestamp = entry.timestamp ? new Date(entry.timestamp) : undefined;
      
      switch (entry.type) {
        case 'user_message':
          messages.push({
            role: 'user',
            content: entry.content,
            timestamp
          });
          break;
        
        case 'assistant_message':
          messages.push({
            role: 'assistant',
            content: entry.content,
            timestamp
          });
          break;
        
        case 'system_message':
          messages.push({
            role: 'system',
            content: entry.content,
            timestamp
          });
          break;
        
        // Skip other entry types for SessionMessage conversion
        default:
          break;
      }
    }
    
    return messages;
  }
}
