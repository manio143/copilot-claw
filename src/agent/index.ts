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
} from './domain/interfaces/ICopilotClient.js';
export type { IAgentSession, SessionState } from './domain/interfaces/IAgentSession.js';
export type { 
  IAgentSessionManager, 
  AgentSessionConfig 
} from './domain/interfaces/IAgentSessionManager.js';
export { CopilotError } from './domain/interfaces/ICopilotClient.js';

// Export domain value objects
export { SessionId } from './domain/value-objects/SessionId.js';
export { ConversationHistory } from './domain/value-objects/ConversationHistory.js';

// Export domain events
export { SessionStartedEvent } from './domain/events/SessionStartedEvent.js';
export type { SessionStartedPayload } from './domain/events/SessionStartedEvent.js';
export { SessionEndedEvent } from './domain/events/SessionEndedEvent.js';
export type { SessionEndedPayload } from './domain/events/SessionEndedEvent.js';
export type { StreamingEvent, ToolEvent } from './domain/events/StreamingEvents.js';

// Export infrastructure (for DI registration)
export { CopilotClient } from './infrastructure/CopilotClient.js';

// Export application services
export { AgentSessionManager } from './application/AgentSessionManager.js';
