/**
 * ToolRegisteredEvent - Published when a tool is registered
 */

import { DomainEvent } from '../../../core/interfaces/IEventBus.js';

export interface ToolRegisteredPayload {
  /**
   * Name of the registered tool
   */
  toolName: string;

  /**
   * Description of the tool
   */
  description: string;
}

export class ToolRegisteredEvent
  implements DomainEvent<ToolRegisteredPayload>
{
  readonly eventId: string;
  readonly eventName = 'tool.registered';
  readonly occurredAt: Date;

  constructor(public readonly payload: ToolRegisteredPayload) {
    this.eventId = `tool-registered-${Date.now()}-${Math.random()
      .toString(36)
      .substring(7)}`;
    this.occurredAt = new Date();
  }
}
