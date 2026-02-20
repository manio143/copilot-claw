/**
 * Agent domain interfaces exports
 */

export type { 
  ICopilotClient, 
  SessionConfig, 
  Message, 
  AssistantResponse, 
  ToolDefinition, 
  ToolCall 
} from './ICopilotClient';
export { CopilotError } from './ICopilotClient';
export type { IAgentSession, SessionState } from './IAgentSession';
export type { 
  IAgentSessionManager, 
  AgentSessionConfig 
} from './IAgentSessionManager';
