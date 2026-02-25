/**
 * Agent Session Manager Interface
 * 
 * Orchestrates the complete agent session lifecycle, integrating all Phase 1 components:
 * - Platform abstractions
 * - Plugin discovery and hot-reload
 * - MCP server connections
 * - Tracing instrumentation
 * - Tool registry and execution
 * 
 * @example
 * ```typescript
 * const manager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);
 * 
 * // Initialize with all Phase 1 components
 * const initResult = await manager.initialize({
 *   model: 'gpt-4',
 *   temperature: 0.7
 * });
 * 
 * if (initResult.isSuccess()) {
 *   // Start agent session
 *   await manager.start();
 *   
 *   // Send message
 *   const response = await manager.sendMessage('Hello!');
 *   
 *   // Stop when done
 *   await manager.stop();
 * }
 * ```
 */

import { Result } from '../../../core/types/Result.js';
import { DomainError } from '../../../core/errors/DomainError.js';
import { IMessageBroker } from '../../../communication/domain/IMessageBroker.js';
import { SessionTranscript } from '../value-objects/SessionTranscript.js';

/**
 * Agent session configuration
 */
export interface AgentSessionConfig {
  /** Model to use (e.g., 'gpt-4', 'claude-3') */
  model: string;

  /** System prompt (optional - will be aggregated from plugins) */
  systemPrompt?: string;

  /** Temperature for generation (0-2) */
  temperature?: number;

  /** Maximum tokens for generation */
  maxTokens?: number;

  /** Enable tracing instrumentation */
  enableTracing?: boolean;

  /** Enable hot-reload (default: true in development) */
  enableHotReload?: boolean;
}

/**
 * Agent session manager interface
 * 
 * High-level orchestrator for agent session lifecycle.
 * Coordinates all Phase 1 components and provides a unified initialization flow.
 */
export interface IAgentSessionManager {
  /**
   * Initialize agent session with all Phase 1 components
   * 
   * This method orchestrates:
   * 1. Plugin discovery and loading via PluginOrchestrator
   * 2. MCP server initialization via MCPManager
   * 3. Tool registration from plugins and MCP servers
   * 4. System prompt aggregation from all plugins
   * 5. Agent session preparation
   * 
   * @param config - Agent session configuration
   * @returns Success or error
   * 
   * Events emitted:
   * - agent.initializing
   * - agent.initialized
   * - agent.init_failed (on error)
   */
  initialize(config: AgentSessionConfig): Promise<Result<void, Error>>;

  /**
   * Start agent session (begin accepting requests)
   * 
   * Starts the underlying Copilot SDK session and transitions to running state.
   * Must be called after initialize().
   * 
   * @returns Success or error
   * 
   * Events emitted:
   * - agent.started
   */
  start(): Promise<Result<void, Error>>;

  /**
   * Stop agent session gracefully
   * 
   * Performs graceful shutdown:
   * 1. Disable hot-reload (if enabled)
   * 2. Disconnect MCP servers
   * 3. Stop agent session
   * 4. Cleanup resources
   * 
   * @returns Success or error
   * 
   * Events emitted:
   * - agent.stopping
   * - agent.stopped
   */
  stop(): Promise<Result<void, Error>>;

  /**
   * Check if agent session is running
   * 
   * @returns true if running, false otherwise
   */
  isRunning(): boolean;

  /**
   * Send a message to the agent
   * 
   * The agent will process the message, potentially calling tools,
   * and return a response.
   * 
   * @param message - User message
   * @returns Agent response or error
   */
  sendMessage(message: string): Promise<Result<string, Error>>;

  /**
   * Inject a system message and trigger an agent turn.
   * 
   * Used for event-driven wake-up: sub-agent completions, scheduled events, etc.
   * Works like sendMessage but the message is presented as a system notification,
   * not a user message.
   * 
   * @param content - Message content to inject
   * @param source - Source identifier (e.g., sub-agent ID)
   * @returns Agent response or error
   */
  injectMessage(content: string, source?: string): Promise<Result<string, Error>>;

  /**
   * Register a callback for async responses (e.g., from injected messages).
   * Multiple callbacks can be registered.
   * 
   * @param callback - Called with the response text whenever the agent responds
   *                   to an injected message
   */
  onAsyncResponse(callback: (response: string, source?: string) => void): void;

  /**
   * Set the MessageBroker for receiving messages from other agents/systems.
   * The session manager subscribes as 'main' and injects incoming messages
   * as new agent turns.
   * 
   * @param broker - MessageBroker instance
   */
  setMessageBroker(broker: IMessageBroker): void;

  /**
   * Get the underlying Copilot SDK session ID.
   * Returns null if no session has been created yet.
   */
  getSessionId(): string | null;

  /**
   * Execute a tool
   * 
   * Routes tool execution to the appropriate handler (plugin or MCP)
   * with proper tracing, error handling, and lifecycle events.
   * 
   * @param toolName - Tool name
   * @param args - Tool arguments
   * @returns Tool execution result or error
   */
  executeTool(
    toolName: string,
    args: Record<string, unknown>
  ): Promise<Result<unknown, DomainError>>;

  /**
   * Get available tools
   * 
   * Returns a list of all registered tool names from both
   * plugins and MCP servers.
   * 
   * @returns List of tool names
   */
  getAvailableTools(): Promise<string[]>;

  /**
   * Get session transcript for context cloning (if supported).
   */
  getTranscript?(): SessionTranscript;
}
