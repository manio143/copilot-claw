/**
 * SessionStartedEvent - Published when a session starts
 * 
 * Indicates that an agent session has been successfully created and is ready
 * to accept messages.
 */

import { DomainEvent } from '../../../core/interfaces/IEventBus.js';
import { SessionId } from '../value-objects/SessionId.js';

/**
 * Payload for SessionStartedEvent
 */
export interface SessionStartedPayload {
  /** Session identifier */
  sessionId: SessionId;

  /** Model used for this session */
  model: string;

  /** Temperature setting */
  temperature?: number;

  /** Max tokens setting */
  maxTokens?: number;
}

/**
 * SessionStartedEvent
 * 
 * Published when an agent session successfully starts.
 */
export class SessionStartedEvent implements DomainEvent<SessionStartedPayload> {
  readonly eventName = 'agent.session.started';
  readonly occurredAt: Date;

  constructor(public readonly payload: SessionStartedPayload) {
    this.occurredAt = new Date();
  }
}
