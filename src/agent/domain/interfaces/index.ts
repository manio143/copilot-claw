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
} from './ICopilotClient.js';
export { CopilotError } from './ICopilotClient.js';
export type { IAgentSession, SessionState } from './IAgentSession.js';
export type { 
  IAgentSessionManager, 
  AgentSessionConfig 
} from './IAgentSessionManager.js';
export type {
  ICopilotAuthService,
  AuthStatus,
  DeviceFlowData,
} from './ICopilotAuthService.js';
export { AuthError } from './ICopilotAuthService.js';
export type { IWorkspaceInstructionLoader } from './IWorkspaceInstructionLoader.js';
