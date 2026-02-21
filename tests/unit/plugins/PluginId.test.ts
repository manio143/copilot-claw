import { PluginId } from '../../../src/plugins/domain/value-objects/PluginId.js';

describe('PluginId', () => {
  describe('create', () => {
    it('should create plugin ID from string', () => {
      const id = PluginId.create('weather-plugin');

      expect(id.value).toBe('weather-plugin');
    });

    it('should create different instances for same value', () => {
      const id1 = PluginId.create('weather-plugin');
      const id2 = PluginId.create('weather-plugin');

      // Different object instances
      expect(id1).not.toBe(id2);

      // But equal values
      expect(id1.equals(id2)).toBe(true);
    });
  });

  describe('generate', () => {
    it('should generate UUID-based plugin ID', () => {
      const id = PluginId.generate();

      // UUID format: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      expect(id.value).toMatch(uuidRegex);
    });

    it('should generate unique IDs', () => {
      const id1 = PluginId.generate();
      const id2 = PluginId.generate();

      expect(id1.equals(id2)).toBe(false);
    });
  });

  describe('equals', () => {
    it('should return true when values match', () => {
      const id1 = PluginId.create('weather-plugin');
      const id2 = PluginId.create('weather-plugin');

      expect(id1.equals(id2)).toBe(true);
    });

    it('should return false when values differ', () => {
      const id1 = PluginId.create('weather-plugin');
      const id2 = PluginId.create('email-plugin');

      expect(id1.equals(id2)).toBe(false);
    });
  });

  describe('toString', () => {
    it('should return the ID value', () => {
      const id = PluginId.create('weather-plugin');

      expect(id.toString()).toBe('weather-plugin');
    });
  });
});
