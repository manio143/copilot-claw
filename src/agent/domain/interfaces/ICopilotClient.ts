/**
 * Copilot SDK client interface
 * 
 * Abstraction over @github/copilot-sdk for dependency inversion.
 * Enables testing without real API calls and allows implementation swapping.
 */

import { Result } from '../../../core/types/Result.js';
import type { StreamingEvent, ToolEvent } from '../events/StreamingEvents.js';
import type { IToolRegistry } from '../../../tools/domain/interfaces/IToolRegistry.js';
import type { IPermissionGuard } from '../../../tools/builtin/IPermissionGuard.js';
import type { IUserApprovalProvider } from '../../../tools/builtin/IUserApprovalProvider.js';

/**
 * Configuration for creating a Copilot session
 */
export interface SessionConfig {
  /**
   * Model to use for the session
   * Examples: 'gpt-5', 'claude-sonnet-4.5', 'claude-opus-4'
   */
  model: string;

  /**
   * Sampling temperature (0.0 - 1.0)
   * Lower values = more deterministic
   * Higher values = more creative
   * @default 0.7
   */
  temperature?: number;

  /**
   * Maximum tokens in the response
   * @default 4096
   */
  maxTokens?: number;

  /**
   * Timeout for message requests in milliseconds
   * @default 180000 (3 minutes)
   */
  messageTimeout?: number;

  /**
   * System prompt to guide the model
   * @optional
   */
  systemPrompt?: string;

  /**
   * How the system prompt is applied. Defaults to 'append'.
   * Use 'replace' to override any existing system prompt (e.g. for evaluator sessions).
   * @optional
   */
  systemPromptMode?: 'append' | 'replace';

  /**
   * Tools available to the model
   * @optional
   */
  tools?: ToolDefinition[];

  /**
   * Working directory for the session
   */
  workingDirectory?: string;

  /**
   * Skill directories to load
   */
  skillDirectories?: string[];

  /**
   * MCP server configurations
   */
  mcpServers?: Record<string, unknown>;

  /**
   * Tool names to exclude
   */
  excludedTools?: string[];

  /**
   * Infinite session configuration
   */
  infiniteSessions?: {
    enabled?: boolean;
    backgroundCompactionThreshold?: number;
    bufferExhaustionThreshold?: number;
  };

  /**
   * Tool registry supplying tools for this session.
   * When omitted the session has no registered tools.
   */
  toolRegistry?: IToolRegistry;

  /**
   * Permission guard used to evaluate SDK permission requests.
   * When omitted all SDK permission requests are denied.
   */
  permissionGuard?: IPermissionGuard;

  /**
   * Approval provider for interactive permission escalation.
   * When omitted escalated requests are auto-denied.
   */
  approvalProvider?: IUserApprovalProvider;
}

/**
 * Tool definition for Copilot
 */
export interface ToolDefinition {
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
}

/**
 * Message sent to or received from the model
 */
export interface Message {
  /**
   * Role of the message sender
   */
  role: 'user' | 'assistant' | 'system';

  /**
   * Message content
   */
  content: string;
}

/**
 * Tool call requested by the model
 */
export interface ToolCall {
  /**
   * Unique identifier for this tool call
   */
  id: string;

  /**
   * Name of the tool to invoke
   */
  name: string;

  /**
   * Parameters for the tool invocation
   */
  parameters: Record<string, unknown>;
}

/**
 * Response from the assistant
 */
export interface AssistantResponse {
  /**
   * Text content of the response
   */
  content: string;

  /**
   * Tool calls requested by the model (if any)
   */
  toolCalls?: ToolCall[];

  /**
   * Reasoning/thinking text from the model (if supported)
   * Available when the model uses chain-of-thought reasoning.
   */
  reasoning?: string;

  /**
   * Reason the model finished generating
   * - 'stop': Natural completion
   * - 'length': Hit token limit
   * - 'tool_calls': Requesting tool execution
   */
  finishReason: 'stop' | 'length' | 'tool_calls';
}

/**
 * Error from Copilot SDK operations
 * Extends Error to satisfy Result<T, E extends Error> constraint
 */
export class CopilotError extends Error {
  /**
   * Error code for categorization
   * Examples: 'SDK_ERROR', 'SESSION_NOT_FOUND', 'RATE_LIMIT', 'UNKNOWN_ERROR'
   */
  code: string;

  /**
   * HTTP status code (if applicable)
   */
  statusCode?: number;

  constructor(code: string, message: string, statusCode?: number) {
    super(message);
    this.name = 'CopilotError';
    this.code = code;
    this.statusCode = statusCode;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Copilot client interface
 * 
 * Manages Copilot sessions and message exchange.
 * Implementations wrap the @github/copilot-sdk.
 * 
 * @example
 * ```typescript
 * const client = container.resolve<ICopilotClient>(Tokens.ICopilotClient);
 * 
 * // Create session
 * const sessionResult = await client.createSession({
 *   model: 'gpt-5',
 *   temperature: 0.7
 * });
 * 
 * if (sessionResult.isSuccess()) {
 *   const sessionId = sessionResult.getValue();
 *   
 *   // Send message
 *   const messageResult = await client.sendMessage(sessionId, {
 *     role: 'user',
 *     content: 'Hello!'
 *   });
 *   
 *   if (messageResult.isSuccess()) {
 *     console.log(messageResult.getValue().content);
 *   }
 *   
 *   // Close session
 *   await client.closeSession(sessionId);
 * }
 * ```
 */
export interface ICopilotClient {
  /**
   * Create a new Copilot session
   * 
   * @param config - Session configuration (model, temperature, etc.)
   * @returns Result containing session ID on success, or CopilotError on failure
   */
  createSession(config: SessionConfig): Promise<Result<string, CopilotError>>;

  /**
   * Send a message to a Copilot session
   * 
   * @param sessionId - ID of the session to send the message to
   * @param message - Message to send
   * @returns Result containing assistant response on success, or CopilotError on failure
   */
  sendMessage(
    sessionId: string,
    message: Message
  ): Promise<Result<AssistantResponse, CopilotError>>;

  /**
   * Register a callback for streaming events (deltas + tool events).
   */
  registerStreamingCallback(
    sessionId: string,
    callback: (event: StreamingEvent | ToolEvent) => void
  ): void;

  /**
   * Abort an in-flight session request.
   */
  abortSession(sessionId: string): Promise<Result<void, CopilotError>>;

  /**
   * Close a Copilot session and cleanup resources
   * 
   * @param sessionId - ID of the session to close
   * @returns Result indicating success or failure
   */
  closeSession(sessionId: string): Promise<Result<void, CopilotError>>;

  /**
   * Clone a session's persisted state and resume it as a new session.
   * 
   * Copies the session-state directory (checkpoints, events, files) to a new ID,
   * then resumes the clone. The cloned session has identical conversation history,
   * which enables LLM provider KV cache hits for the shared prefix.
   * 
   * @param sourceSessionId - Session to clone from
   * @param config - Configuration for the cloned session (model, tools, system prompt)
   * @returns Result containing the new session ID
   */
  cloneSession(
    sourceSessionId: string,
    config: SessionConfig
  ): Promise<Result<string, CopilotError>>;

  /**
   * Resume a previous session by ID.
   */
  resumeSession(
    sessionId: string,
    config: SessionConfig
  ): Promise<Result<string, CopilotError>>;

  /**
   * Get the full message history from a session.
   * 
   * Retrieves all messages (user, assistant, system) from the SDK's session history.
   * Used by fork/summary mode to get parent context for summarization.
   * 
   * @param sessionId - Session ID to retrieve messages from
   * @returns Result containing array of messages on success
   */
  getMessages(sessionId: string): Promise<Result<Message[], CopilotError>>;
}
