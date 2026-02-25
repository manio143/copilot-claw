"use strict";
/**
 * Agent Session Manager Interface
 *
 * Orchestrates the complete agent session lifecycle, integrating:
 * - Workspace instruction loading
 * - Tool registry and execution
 * - Tracing instrumentation
 * - Event coordination
 *
 * @example
 * ```typescript
 * const manager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);
 *
 * // Initialize with configuration
 * const initResult = await manager.initialize({
 *   model: 'gpt-4',
 *   temperature: 0.7
 * });
 *
 * if (initResult.isSuccess()) {
 *   await manager.start();
 *   const response = await manager.sendMessage('Hello!');
 *   await manager.stop();
 * }
 * ```
 */
Object.defineProperty(exports, "__esModule", { value: true });
