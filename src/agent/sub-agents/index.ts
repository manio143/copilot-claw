/**
 * Sub-agent management module
 * 
 * Provides sub-agent spawning, orchestration, and lifecycle management.
 */

export { SubAgentManager } from './SubAgentManager.js';
export { SpawnOptions, AgentInfo, SpawnResult } from './types.js';
export {
  SubAgentSpawnedEvent,
  SubAgentCompletedEvent,
  SubAgentFailedEvent,
  SubAgentSpawnedPayload,
  SubAgentCompletedPayload,
  SubAgentFailedPayload,
} from './events.js';
