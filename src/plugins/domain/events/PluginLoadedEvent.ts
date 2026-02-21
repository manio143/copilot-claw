import { DomainEvent } from '../../../core/interfaces/IEventBus.js';
import { PluginId } from '../value-objects/PluginId.js';
import { randomUUID } from 'crypto';

/**
 * Payload for PluginLoadedEvent
 */
export interface PluginLoadedPayload {
  /** Plugin identifier */
  pluginId: PluginId;

  /** Plugin name */
  name: string;

  /** Plugin version */
  version: string;
}

/**
 * Domain event emitted when a plugin is loaded
 * 
 * This event can be subscribed to by other slices (e.g., MCP slice)
 * to react to plugin loading (e.g., start MCP servers).
 * 
 * @example
 * ```typescript
 * const event = new PluginLoadedEvent(
 *   pluginId,
 *   'weather',
 *   '1.0.0'
 * );
 * 
 * await eventBus.publish(event);
 * ```
 */
export class PluginLoadedEvent implements DomainEvent<PluginLoadedPayload> {
  public readonly eventId: string;
  public readonly eventName = 'plugin.loaded';
  public readonly occurredAt: Date;
  public readonly payload: PluginLoadedPayload;

  constructor(pluginId: PluginId, name: string, version: string) {
    this.eventId = randomUUID();
    this.occurredAt = new Date();
    this.payload = {
      pluginId,
      name,
      version,
    };
  }
}
