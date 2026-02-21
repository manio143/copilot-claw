import { Plugin } from '../../../src/plugins/domain/entities/Plugin.js';
import { PluginId } from '../../../src/plugins/domain/value-objects/PluginId.js';
import { PluginManifest } from '../../../src/plugins/domain/entities/PluginManifest.js';

describe('Plugin', () => {
  const createTestManifest = (overrides?: Partial<any>): PluginManifest => {
    const data = {
      name: 'test-plugin',
      version: '1.0.0',
      type: 'skill',
      description: 'Test plugin',
      ...overrides,
    };
    const result = PluginManifest.fromJSON(data);
    return result.getValue();
  };

  describe('create', () => {
    it('should create plugin entity', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest();
      const path = '/path/to/plugin';

      const plugin = Plugin.create(id, manifest, path);

      expect(plugin.id).toBe(id);
      expect(plugin.manifest).toBe(manifest);
      expect(plugin.path).toBe(path);
      expect(plugin.tools).toEqual([]);
      expect(plugin.loadedAt).toBeInstanceOf(Date);
    });

    it('should create plugin with tools', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest();
      const path = '/path/to/plugin';
      const tools = [{ name: 'tool1' }, { name: 'tool2' }];

      const plugin = Plugin.create(id, manifest, path, tools);

      expect(plugin.tools).toHaveLength(2);
      expect(plugin.tools).toEqual(tools);
    });

    it('should set loadedAt to current time', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest();
      const path = '/path/to/plugin';

      const before = new Date();
      const plugin = Plugin.create(id, manifest, path);
      const after = new Date();

      expect(plugin.loadedAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(plugin.loadedAt.getTime()).toBeLessThanOrEqual(after.getTime());
    });
  });

  describe('name', () => {
    it('should get plugin name from manifest', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest({ name: 'weather' });
      const path = '/path/to/plugin';

      const plugin = Plugin.create(id, manifest, path);

      expect(plugin.name).toBe('weather');
    });
  });

  describe('version', () => {
    it('should get plugin version from manifest', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest({ version: '2.5.1' });
      const path = '/path/to/plugin';

      const plugin = Plugin.create(id, manifest, path);

      expect(plugin.version).toBe('2.5.1');
    });
  });

  describe('isType', () => {
    it('should return true when type matches', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest({ type: 'skill' });
      const path = '/path/to/plugin';

      const plugin = Plugin.create(id, manifest, path);

      expect(plugin.isType('skill')).toBe(true);
    });

    it('should return false when type does not match', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest({ type: 'skill' });
      const path = '/path/to/plugin';

      const plugin = Plugin.create(id, manifest, path);

      expect(plugin.isType('mcp')).toBe(false);
    });
  });

  describe('description', () => {
    it('should get plugin description', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest({ description: 'A test plugin' });
      const path = '/path/to/plugin';

      const plugin = Plugin.create(id, manifest, path);

      expect(plugin.description).toBe('A test plugin');
    });
  });

  describe('hasTools', () => {
    it('should return true when plugin has loaded tools', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest();
      const path = '/path/to/plugin';
      const tools = [{ name: 'tool1' }];

      const plugin = Plugin.create(id, manifest, path, tools);

      expect(plugin.hasTools).toBe(true);
    });

    it('should return true when manifest declares tools', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest({
        tools: [
          {
            type: 'native',
            name: 'test_tool',
          },
        ],
      });
      const path = '/path/to/plugin';

      const plugin = Plugin.create(id, manifest, path);

      expect(plugin.hasTools).toBe(true);
    });

    it('should return false when plugin has no tools', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest();
      const path = '/path/to/plugin';

      const plugin = Plugin.create(id, manifest, path);

      expect(plugin.hasTools).toBe(false);
    });
  });

  describe('hasMCPServers', () => {
    it('should return true when manifest declares MCP servers', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest({
        mcpServers: [
          {
            name: 'test-mcp',
            transport: 'stdio',
            command: ['node', 'server.js'],
          },
        ],
      });
      const path = '/path/to/plugin';

      const plugin = Plugin.create(id, manifest, path);

      expect(plugin.hasMCPServers).toBe(true);
    });

    it('should return false when plugin has no MCP servers', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest();
      const path = '/path/to/plugin';

      const plugin = Plugin.create(id, manifest, path);

      expect(plugin.hasMCPServers).toBe(false);
    });
  });

  describe('hasInstructions', () => {
    it('should return true when manifest has skill instructions', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest({
        skill: {
          instructions: 'SKILL.md',
        },
      });
      const path = '/path/to/plugin';

      const plugin = Plugin.create(id, manifest, path);

      expect(plugin.hasInstructions).toBe(true);
    });

    it('should return false when plugin has no skill section', () => {
      const id = PluginId.create('test-plugin');
      const manifest = createTestManifest();
      const path = '/path/to/plugin';

      const plugin = Plugin.create(id, manifest, path);

      expect(plugin.hasInstructions).toBe(false);
    });
  });
});
