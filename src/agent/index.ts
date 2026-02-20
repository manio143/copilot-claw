/**
 * Agent slice - Agent session management and Copilot SDK integration.
 * Public API for agent operations.
 */

// Domain interfaces
export type {
  ICopilotClient,
  SessionConfig,
  Message,
  ToolCall,
  ToolDefinition,
  AssistantResponse,
  CopilotError,
} from './domain/interfaces';

// Infrastructure implementations (for DI registration only)
export { CopilotClient } from './infrastructure/CopilotClient';
