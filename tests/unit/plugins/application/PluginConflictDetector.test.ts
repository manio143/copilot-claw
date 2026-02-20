import { PluginConflictDetector } from '../../../../src/plugins/application/PluginConflictDetector';
import { Plugin } from '../../../../src/plugins/domain/entities/Plugin';
import { PluginManifest } from '../../../../src/plugins/domain/entities/PluginManifest';
import { PluginId } from '../../../../src/plugins/domain/value-objects/PluginId';
import { PluginVersion } from '../../../../src/plugins/domain/value-objects/PluginVersion';
import { createMockLogger, createMockTracer } from '../../../helpers/mockDependencies';

describe('PluginConflictDetector', () => {
  let detector: PluginConflictDetector;
  let mockLogger: ReturnType<typeof createMockLogger>;

  beforeEach(() => {
    mockLogger = createMockLogger();
    
    detector = new PluginConflictDetector(mockLogger);
  });

  function createTestPlugin(
    name: string,
    version: string = '1.0.0',
    tools: any[] = []
  ): Plugin {
    const manifestData = {
      name,
      version,
      type: 'skill' as const,
      description: `Test plugin ${name}`,
      tools,
    };

    const manifest = PluginManifest.fromJSON(manifestData).getValue();
    const id = PluginId.create(name);
    
    return Plugin.create(id, manifest, `/path/to/${name}`, []);
  }

  describe('detectConflicts', () => {
    it('should return no conflicts for unique plugins', () => {
      const plugins = [
        createTestPlugin('plugin-a'),
        createTestPlugin('plugin-b'),
        createTestPlugin('plugin-c'),
      ];

      const result = detector.detectConflicts(plugins);

      expect(result.isSuccess()).toBe(true);
      const conflicts = result.getValue();
      expect(conflicts.length).toBe(0);
    });

    it('should return no conflicts for empty plugin list', () => {
      const result = detector.detectConflicts([]);

      expect(result.isSuccess()).toBe(true);
      const conflicts = result.getValue();
      expect(conflicts.length).toBe(0);
    });

    it('should return no conflicts for single plugin', () => {
      const plugins = [createTestPlugin('single-plugin')];

      const result = detector.detectConflicts(plugins);

      expect(result.isSuccess()).toBe(true);
      const conflicts = result.getValue();
      expect(conflicts.length).toBe(0);
    });
  });

  describe('duplicate name detection', () => {
    it('should detect duplicate plugin names', () => {
      const plugins = [
        createTestPlugin('duplicate', '1.0.0'),
        createTestPlugin('duplicate', '2.0.0'),
      ];

      const result = detector.detectConflicts(plugins);

      expect(result.isSuccess()).toBe(true);
      const conflicts = result.getValue();
      // Should detect both name and ID conflicts (ID is derived from name)
      expect(conflicts.length).toBeGreaterThanOrEqual(1);
      expect(conflicts.some(c => c.type === 'duplicate_name')).toBe(true);
      expect(conflicts[0].conflictingValue).toBe('duplicate');
      expect(conflicts[0].plugins.length).toBe(2);
    });

    it('should detect multiple duplicate names', () => {
      const plugins = [
        createTestPlugin('dup1', '1.0.0'),
        createTestPlugin('dup1', '2.0.0'),
        createTestPlugin('dup2', '1.0.0'),
        createTestPlugin('dup2', '2.0.0'),
      ];

      const result = detector.detectConflicts(plugins);

      expect(result.isSuccess()).toBe(true);
      const conflicts = result.getValue();
      expect(conflicts.length).toBeGreaterThanOrEqual(2);
      expect(conflicts.filter(c => c.type === 'duplicate_name').length).toBeGreaterThanOrEqual(2);
    });

    it('should handle case-insensitive name comparison', () => {
      const plugins = [
        createTestPlugin('MyPlugin', '1.0.0'),
        createTestPlugin('myplugin', '2.0.0'),
      ];

      const result = detector.detectConflicts(plugins);

      expect(result.isSuccess()).toBe(true);
      const conflicts = result.getValue();
      expect(conflicts.length).toBe(1);
      expect(conflicts[0].type).toBe('duplicate_name');
    });

    it('should provide resolution suggestion for name conflicts', () => {
      const plugins = [
        createTestPlugin('duplicate', '1.0.0'),
        createTestPlugin('duplicate', '2.0.0'),
      ];

      const result = detector.detectConflicts(plugins);

      expect(result.isSuccess()).toBe(true);
      const conflicts = result.getValue();
      expect(conflicts[0].resolution).toBeDefined();
      expect(conflicts[0].resolution).toContain('Rename');
    });
  });

  describe('duplicate ID detection', () => {
    it('should detect duplicate plugin IDs', () => {
      const manifest1 = PluginManifest.fromJSON({
        name: 'plugin1',
        version: '1.0.0',
      }).getValue();
      
      const manifest2 = PluginManifest.fromJSON({
        name: 'plugin2',
        version: '1.0.0',
      }).getValue();

      const id = PluginId.create('same-id');

      const plugin1 = Plugin.create(id, manifest1, '/path/1', []);
      const plugin2 = Plugin.create(id, manifest2, '/path/2', []);

      const result = detector.detectConflicts([plugin1, plugin2]);

      expect(result.isSuccess()).toBe(true);
      const conflicts = result.getValue();
      expect(conflicts.some(c => c.type === 'duplicate_id')).toBe(true);
    });

    it('should provide resolution suggestion for ID conflicts', () => {
      const manifest1 = PluginManifest.fromJSON({
        name: 'plugin1',
        version: '1.0.0',
      }).getValue();

      const manifest2 = PluginManifest.fromJSON({
        name: 'plugin2',
        version: '1.0.0',
      }).getValue();

      const id = PluginId.create('same-id');

      const plugin1 = Plugin.create(id, manifest1, '/path/1', []);
      const plugin2 = Plugin.create(id, manifest2, '/path/2', []);

      const result = detector.detectConflicts([plugin1, plugin2]);

      expect(result.isSuccess()).toBe(true);
      const conflicts = result.getValue();
      const idConflict = conflicts.find(c => c.type === 'duplicate_id');
      expect(idConflict?.resolution).toBeDefined();
      expect(idConflict?.resolution).toContain('unique');
    });
  });

  describe('tool collision detection', () => {
    it('should detect tool name collisions', () => {
      const plugins = [
        createTestPlugin('plugin-a', '1.0.0', [
          { type: 'native', name: 'shared_tool' },
        ]),
        createTestPlugin('plugin-b', '1.0.0', [
          { type: 'native', name: 'shared_tool' },
        ]),
      ];

      const result = detector.detectConflicts(plugins);

      expect(result.isSuccess()).toBe(true);
      const conflicts = result.getValue();
      expect(conflicts.some(c => c.type === 'tool_collision')).toBe(true);
      const toolConflict = conflicts.find(c => c.type === 'tool_collision');
      expect(toolConflict?.conflictingValue).toBe('shared_tool');
    });

    it('should detect multiple tool collisions', () => {
      const plugins = [
        createTestPlugin('plugin-a', '1.0.0', [
          { type: 'native', name: 'tool1' },
          { type: 'native', name: 'tool2' },
        ]),
        createTestPlugin('plugin-b', '1.0.0', [
          { type: 'native', name: 'tool1' },
          { type: 'native', name: 'tool2' },
        ]),
      ];

      const result = detector.detectConflicts(plugins);

      expect(result.isSuccess()).toBe(true);
      const conflicts = result.getValue();
      const toolConflicts = conflicts.filter(c => c.type === 'tool_collision');
      expect(toolConflicts.length).toBe(2);
    });

    it('should not report collision for unique tool names', () => {
      const plugins = [
        createTestPlugin('plugin-a', '1.0.0', [
          { type: 'native', name: 'tool_a' },
        ]),
        createTestPlugin('plugin-b', '1.0.0', [
          { type: 'native', name: 'tool_b' },
        ]),
      ];

      const result = detector.detectConflicts(plugins);

      expect(result.isSuccess()).toBe(true);
      const conflicts = result.getValue();
      expect(conflicts.filter(c => c.type === 'tool_collision').length).toBe(0);
    });

    it('should provide namespacing suggestion for tool collisions', () => {
      const plugins = [
        createTestPlugin('plugin-a', '1.0.0', [
          { type: 'native', name: 'shared_tool' },
        ]),
        createTestPlugin('plugin-b', '1.0.0', [
          { type: 'native', name: 'shared_tool' },
        ]),
      ];

      const result = detector.detectConflicts(plugins);

      expect(result.isSuccess()).toBe(true);
      const conflicts = result.getValue();
      const toolConflict = conflicts.find(c => c.type === 'tool_collision');
      expect(toolConflict?.resolution).toBeDefined();
      expect(toolConflict?.resolution?.toLowerCase()).toContain('namespace');
    });
  });

  describe('multiple conflict types', () => {
    it('should detect all conflict types simultaneously', () => {
      const plugins = [
        createTestPlugin('duplicate', '1.0.0', [
          { type: 'native', name: 'tool1' },
        ]),
        createTestPlugin('duplicate', '2.0.0', [
          { type: 'native', name: 'tool1' },
        ]),
      ];

      const result = detector.detectConflicts(plugins);

      expect(result.isSuccess()).toBe(true);
      const conflicts = result.getValue();
      
      // Should detect both name and tool conflicts
      expect(conflicts.length).toBeGreaterThan(1);
      expect(conflicts.some(c => c.type === 'duplicate_name')).toBe(true);
      expect(conflicts.some(c => c.type === 'tool_collision')).toBe(true);
    });
  });

  describe('hasConflicts', () => {
    it('should return true when conflicts exist', () => {
      const plugins = [
        createTestPlugin('duplicate', '1.0.0'),
        createTestPlugin('duplicate', '2.0.0'),
      ];

      const hasConflicts = detector.hasConflicts(plugins);

      expect(hasConflicts).toBe(true);
    });

    it('should return false when no conflicts exist', () => {
      const plugins = [
        createTestPlugin('plugin-a', '1.0.0'),
        createTestPlugin('plugin-b', '1.0.0'),
      ];

      const hasConflicts = detector.hasConflicts(plugins);

      expect(hasConflicts).toBe(false);
    });
  });

  describe('getConflictSummary', () => {
    it('should generate summary for no conflicts', () => {
      const summary = detector.getConflictSummary([]);

      expect(summary).toContain('No conflicts');
    });

    it('should generate summary for conflicts', () => {
      const plugins = [
        createTestPlugin('duplicate', '1.0.0'),
        createTestPlugin('duplicate', '2.0.0'),
      ];

      const result = detector.detectConflicts(plugins);
      const conflicts = result.getValue();
      const summary = detector.getConflictSummary(conflicts);

      expect(summary).toContain('conflict');
      expect(summary).toContain('duplicate_name');
      expect(summary).toContain('duplicate');
    });
  });

  describe('logging and tracing', () => {
    it('should log conflicts when detected', () => {
      const plugins = [
        createTestPlugin('duplicate', '1.0.0'),
        createTestPlugin('duplicate', '2.0.0'),
      ];

      detector.detectConflicts(plugins);

      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Plugin conflicts detected',
        expect.any(Object)
      );
    });
  });
});
