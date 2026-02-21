/**
 * ToolRegisteredEvent - Published when a tool is registered
 * 
 * This event allows other parts of the system to react to new tools
 * being added to the registry.
 * 
 * @example
 * ```typescript
 * eventBus.subscribe<ToolRegisteredPayload>(
 *   'tool.registered',
 *   async (event) => {
 *     console.log(`Tool registered: ${event.payload.toolName}`);
 *   }
 * );
 * ```
 */

import { DomainEvent } from '../../../core/interfaces/IEventBus.js';
import { PluginId } from '../../../plugins/domain/value-objects/PluginId.js';

export interface ToolRegisteredPayload {
  /**
   * Name of the registered tool
   */
  toolName: string;

  /**
   * Description of the tool
   */
  description: string;

  /**
   * ID of the plugin that provides the tool
   */
  pluginId: PluginId;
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
