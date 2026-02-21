import { PluginManifest } from '../../../src/plugins/domain/entities/PluginManifest.js';

describe('PluginManifest', () => {
  describe('fromJSON', () => {
    it('should parse valid minimal manifest', () => {
      const data = {
        name: 'weather-plugin',
        version: '1.0.0',
      };

      const result = PluginManifest.fromJSON(data);

      expect(result.isSuccess()).toBe(true);

      const manifest = result.getValue();
      expect(manifest.name).toBe('weather-plugin');
      expect(manifest.versionString).toBe('1.0.0');
      expect(manifest.type).toBe('skill'); // default
      expect(manifest.description).toBe(''); // default
      expect(manifest.tools).toEqual([]);
      expect(manifest.mcpServers).toEqual([]);
      expect(manifest.dependencies).toEqual({});
      expect(manifest.config).toEqual({});
    });

    it('should parse manifest with all fields', () => {
      const data = {
        name: 'weather-plugin',
        version: '1.2.3',
        type: 'hybrid',
        description: 'Weather information plugin',
        author: 'OpenClaw Team',
        license: 'MIT',
        skill: {
          instructions: 'SKILL.md',
          references: ['api-docs.md'],
        },
        tools: [
          {
            type: 'native',
            name: 'get_weather',
            module: './weather.ts',
            export: 'getWeatherTool',
          },
        ],
        mcpServers: [
          {
            name: 'weather-mcp',
            transport: 'stdio',
            command: ['node', 'mcp-server.js'],
          },
        ],
        dependencies: {
          axios: '^1.0.0',
        },
        config: {
          apiKey: {
            type: 'string',
            required: true,
            env: 'WEATHER_API_KEY',
          },
        },
      };

      const result = PluginManifest.fromJSON(data);

      expect(result.isSuccess()).toBe(true);

      const manifest = result.getValue();
      expect(manifest.name).toBe('weather-plugin');
      expect(manifest.versionString).toBe('1.2.3');
      expect(manifest.type).toBe('hybrid');
      expect(manifest.description).toBe('Weather information plugin');
      expect(manifest.author).toBe('OpenClaw Team');
      expect(manifest.license).toBe('MIT');
      expect(manifest.skill).toEqual({
        instructions: 'SKILL.md',
        references: ['api-docs.md'],
      });
      expect(manifest.tools).toHaveLength(1);
      expect(manifest.tools[0].name).toBe('get_weather');
      expect(manifest.mcpServers).toHaveLength(1);
      expect(manifest.mcpServers[0].name).toBe('weather-mcp');
      expect(manifest.dependencies).toEqual({ axios: '^1.0.0' });
      expect(manifest.config.apiKey).toBeDefined();
    });

    it('should reject manifest missing required name', () => {
      const data = {
        version: '1.0.0',
      };

      const result = PluginManifest.fromJSON(data);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('name');
    });

    it('should reject manifest missing required version', () => {
      const data = {
        name: 'weather-plugin',
      };

      const result = PluginManifest.fromJSON(data);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('version');
    });

    it('should reject manifest with invalid version format', () => {
      const data = {
        name: 'weather-plugin',
        version: 'invalid-version',
      };

      const result = PluginManifest.fromJSON(data);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Invalid version format');
    });

    it('should default type to "skill" when not specified', () => {
      const data = {
        name: 'weather-plugin',
        version: '1.0.0',
      };

      const result = PluginManifest.fromJSON(data);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue().type).toBe('skill');
    });

    it('should reject invalid plugin type', () => {
      const data = {
        name: 'weather-plugin',
        version: '1.0.0',
        type: 'invalid-type',
      };

      const result = PluginManifest.fromJSON(data);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Invalid plugin type');
    });

    it('should reject manifest with non-array tools', () => {
      const data = {
        name: 'weather-plugin',
        version: '1.0.0',
        tools: 'not-an-array',
      };

      const result = PluginManifest.fromJSON(data);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('tools');
    });

    it('should reject tool with invalid type', () => {
      const data = {
        name: 'weather-plugin',
        version: '1.0.0',
        tools: [
          {
            type: 'invalid-type',
            name: 'test_tool',
          },
        ],
      };

      const result = PluginManifest.fromJSON(data);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Invalid tool type');
    });

    it('should reject tool without name', () => {
      const data = {
        name: 'weather-plugin',
        version: '1.0.0',
        tools: [
          {
            type: 'native',
          },
        ],
      };

      const result = PluginManifest.fromJSON(data);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('name');
    });

    it('should reject non-object manifest', () => {
      const data = 'not-an-object';

      const result = PluginManifest.fromJSON(data);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('object');
    });

    it('should reject null manifest', () => {
      const result = PluginManifest.fromJSON(null);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('object');
    });
  });

  describe('versionString', () => {
    it('should return version as string', () => {
      const data = {
        name: 'weather-plugin',
        version: '1.2.3',
      };

      const result = PluginManifest.fromJSON(data);
      const manifest = result.getValue();

      expect(manifest.versionString).toBe('1.2.3');
    });
  });
});
