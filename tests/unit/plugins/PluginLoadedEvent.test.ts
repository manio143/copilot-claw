import { PluginLoadedEvent } from '../../../src/plugins/domain/events/PluginLoadedEvent.js';
import { PluginId } from '../../../src/plugins/domain/value-objects/PluginId.js';

describe('PluginLoadedEvent', () => {
  describe('constructor', () => {
    it('should create event with correct payload', () => {
      const pluginId = PluginId.create('weather-plugin');
      const name = 'weather';
      const version = '1.0.0';

      const event = new PluginLoadedEvent(pluginId, name, version);

      expect(event.payload.pluginId).toBe(pluginId);
      expect(event.payload.name).toBe(name);
      expect(event.payload.version).toBe(version);
    });

    it('should generate unique event ID', () => {
      const pluginId = PluginId.create('weather-plugin');
      const event1 = new PluginLoadedEvent(pluginId, 'weather', '1.0.0');
      const event2 = new PluginLoadedEvent(pluginId, 'weather', '1.0.0');

      expect(event1.eventId).not.toBe(event2.eventId);
    });

    it('should set event name to "plugin.loaded"', () => {
      const pluginId = PluginId.create('weather-plugin');
      const event = new PluginLoadedEvent(pluginId, 'weather', '1.0.0');

      expect(event.eventName).toBe('plugin.loaded');
    });

    it('should set occurredAt to current time', () => {
      const pluginId = PluginId.create('weather-plugin');

      const before = new Date();
      const event = new PluginLoadedEvent(pluginId, 'weather', '1.0.0');
      const after = new Date();

      expect(event.occurredAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(event.occurredAt.getTime()).toBeLessThanOrEqual(after.getTime());
    });

    it('should have UUID format for eventId', () => {
      const pluginId = PluginId.create('weather-plugin');
      const event = new PluginLoadedEvent(pluginId, 'weather', '1.0.0');

      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      expect(event.eventId).toMatch(uuidRegex);
    });
  });
});
