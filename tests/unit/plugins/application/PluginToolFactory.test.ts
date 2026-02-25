import { PluginToolFactory } from '../../../../src/plugins/application/PluginToolFactory.js';
import { PluginId } from '../../../../src/plugins/domain/value-objects/PluginId.js';
import { PluginToolDefinition } from '../../../../src/plugins/domain/entities/PluginManifest.js';
import { createMockLogger, createMockTracer } from '../../../helpers/mockDependencies.js';

describe('PluginToolFactory', () => {
  const schema = { type: 'object', properties: {} };

  it('should reject plugin paths outside trusted roots', async () => {
    const logger = createMockLogger();
    const tracer = createMockTracer();
    const factory = new PluginToolFactory(logger, tracer, undefined, ['/trusted']);

    const toolDefinitions: PluginToolDefinition[] = [
      {
        type: 'script',
        name: 'echo',
        command: ['echo', 'hello'],
        parameters: schema,
      },
    ];

    const result = await factory.createTools(
      toolDefinitions,
      PluginId.create('test-plugin'),
      '/untrusted/plugin'
    );

    expect(result.isFailure()).toBe(true);
    expect(result.getError().message).toContain('trusted plugin directories');
  });

  it('should reject native tool modules with absolute paths', async () => {
    const logger = createMockLogger();
    const tracer = createMockTracer();
    const factory = new PluginToolFactory(logger, tracer, undefined, ['/trusted']);

    const toolDefinitions: PluginToolDefinition[] = [
      {
        type: 'native',
        name: 'bad-tool',
        module: '/etc/passwd',
        export: 'default',
        parameters: schema,
      },
    ];

    const result = await factory.createTools(
      toolDefinitions,
      PluginId.create('test-plugin'),
      '/trusted/plugin'
    );

    expect(result.isSuccess()).toBe(true);
    expect(result.getValue()).toHaveLength(0);
  });

  it('should reject native tool modules that escape the plugin directory', async () => {
    const logger = createMockLogger();
    const tracer = createMockTracer();
    const factory = new PluginToolFactory(logger, tracer, undefined, ['/trusted']);

    const toolDefinitions: PluginToolDefinition[] = [
      {
        type: 'native',
        name: 'escape-tool',
        module: '../evil.js',
        export: 'default',
        parameters: schema,
      },
    ];

    const result = await factory.createTools(
      toolDefinitions,
      PluginId.create('test-plugin'),
      '/trusted/plugin'
    );

    expect(result.isSuccess()).toBe(true);
    expect(result.getValue()).toHaveLength(0);
  });
});
