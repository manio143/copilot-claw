/**
 * ToolUnregisteredEvent - Published when a tool is unregistered
 * 
 * This event allows other parts of the system to react to tools
 * being removed from the registry.
 * 
 * @example
 * ```typescript
 * eventBus.subscribe<ToolUnregisteredPayload>(
 *   'tool.unregistered',
 *   async (event) => {
 *     console.log(`Tool unregistered: ${event.payload.toolName}`);
 *   }
 * );
 * ```
 */

import { DomainEvent } from '../../../core/interfaces/IEventBus.js';

export interface ToolUnregisteredPayload {
  /**
   * Name of the unregistered tool
   */
  toolName: string;
}

export class ToolUnregisteredEvent
  implements DomainEvent<ToolUnregisteredPayload>
{
  readonly eventId: string;
  readonly eventName = 'tool.unregistered';
  readonly occurredAt: Date;

  constructor(public readonly payload: ToolUnregisteredPayload) {
    this.eventId = `tool-unregistered-${Date.now()}-${Math.random()
      .toString(36)
      .substring(7)}`;
    this.occurredAt = new Date();
  }
}
