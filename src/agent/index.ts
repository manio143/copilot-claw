/**
 * Agent module exports
 * Public API for agent slice
 */

// Export domain interfaces
export type { 
  ICopilotClient, 
  SessionConfig, 
  Message, 
  AssistantResponse, 
  ToolDefinition, 
  ToolCall 
} from './domain/interfaces/ICopilotClient';
export type { IAgentSession, SessionState } from './domain/interfaces/IAgentSession';
export type { 
  IAgentSessionManager, 
  AgentSessionConfig 
} from './domain/interfaces/IAgentSessionManager';
export { CopilotError } from './domain/interfaces/ICopilotClient';

// Export domain value objects
export { SessionId } from './domain/value-objects/SessionId';
export { ConversationHistory } from './domain/value-objects/ConversationHistory';

// Export domain events
export { SessionStartedEvent } from './domain/events/SessionStartedEvent';
export type { SessionStartedPayload } from './domain/events/SessionStartedEvent';
export { SessionEndedEvent } from './domain/events/SessionEndedEvent';
export type { SessionEndedPayload } from './domain/events/SessionEndedEvent';

// Export infrastructure (for DI registration)
export { CopilotClient } from './infrastructure/CopilotClient';
export { BasicAgentSession } from './infrastructure/BasicAgentSession';

// Export application services
export { AgentSessionManager } from './application/AgentSessionManager';
