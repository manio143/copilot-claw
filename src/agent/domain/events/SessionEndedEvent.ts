/**
 * SessionEndedEvent - Published when a session ends
 * 
 * Indicates that an agent session has been closed and resources cleaned up.
 */

import { DomainEvent } from '../../../core/interfaces/IEventBus.js';
import { SessionId } from '../value-objects/SessionId.js';

/**
 * Payload for SessionEndedEvent
 */
export interface SessionEndedPayload {
  /** Session identifier */
  sessionId: SessionId;

  /** Number of messages exchanged during the session */
  messageCount: number;

  /** Session duration in milliseconds */
  durationMs: number;
}

/**
 * SessionEndedEvent
 * 
 * Published when an agent session is successfully ended.
 */
export class SessionEndedEvent implements DomainEvent<SessionEndedPayload> {
  readonly eventName = 'agent.session.ended';
  readonly occurredAt: Date;

  constructor(public readonly payload: SessionEndedPayload) {
    this.occurredAt = new Date();
  }
}
