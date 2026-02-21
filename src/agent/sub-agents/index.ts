/**
 * Sub-agent management module
 * 
 * Provides sub-agent spawning, orchestration, and lifecycle management.
 */

export { SubAgentManager } from './SubAgentManager.js';
export {
  OpenClawStyleOrchestrator,
  OpenClawSpawnOptions,
} from './OpenClawStyleOrchestrator.js';
export { ForkableSession } from './ForkableSession.js';
export { SpawnOptions, AgentInfo, SpawnResult } from './types.js';
export {
  ForkOptions,
  ForkResult,
  SessionMessage,
  ContextDepth,
} from './fork-types.js';
export {
  SubAgentSpawnedEvent,
  SubAgentCompletedEvent,
  SubAgentFailedEvent,
  SubAgentSpawnedPayload,
  SubAgentCompletedPayload,
  SubAgentFailedPayload,
} from './events.js';
export {
  registerSubAgentTools,
  sessionsSpawnTool,
  sessionsListTool,
  sessionsSendTool,
  sessionsHistoryTool,
  sessionsDestroyTool,
} from './tools.js';
