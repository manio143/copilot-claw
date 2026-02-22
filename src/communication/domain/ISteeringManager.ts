/**
 * ISteeringManager - Interface for mid-execution message injection
 * 
 * Domain interface (DIP).
 */

export interface InjectOptions {
  /** When to inject */
  timing: 'immediate' | 'after-tool' | 'before-response';
  /** Only inject after these tools */
  toolFilter?: string[];
  /** Priority */
  priority: 'background' | 'normal' | 'interrupt';
}

export interface PendingInjection {
  id: string;
  agentId: string;
  message: string;
  options: InjectOptions;
  createdAt: number;
  status: 'pending' | 'delivered' | 'expired';
}

export interface ISteeringManager {
  /** Queue a message for injection at next opportunity */
  inject(agentId: string, message: string, options?: Partial<InjectOptions>): string;

  /** Check if agent has pending injections */
  hasPending(agentId: string): boolean;

  /** Get and consume pending injections for an agent (optionally filtered by tool) */
  consume(agentId: string, currentTool?: string): PendingInjection[];

  /** Pause agent at next inject point */
  pause(agentId: string): void;

  /** Resume paused agent */
  resume(agentId: string): void;

  /** Check if agent is paused */
  isPaused(agentId: string): boolean;

  /** Get all pending injections for an agent */
  getPending(agentId: string): readonly PendingInjection[];

  /** Clear all pending injections */
  clearPending(agentId: string): void;
}
