/**
 * ListPluginsHandler Tests
 * 
 * Unit tests for the query handler that retrieves all plugins.
 */

import { ListPluginsHandler } from '../../../src/plugins/application/queries/ListPluginsHandler.js';
import { ListPluginsQuery } from '../../../src/plugins/application/queries/ListPluginsQuery.js';
import { IPluginRepository } from '../../../src/plugins/domain/repositories/IPluginRepository.js';
import { Plugin } from '../../../src/plugins/domain/entities/Plugin.js';
import { PluginId } from '../../../src/plugins/domain/value-objects/PluginId.js';
import { PluginManifest } from '../../../src/plugins/domain/entities/PluginManifest.js';
import { Result } from '../../../src/core/types/Result.js';
import { Option } from '../../../src/core/types/Option.js';
import {
  createMockLogger,
  createMockTracer,
} from '../../helpers/mockDependencies.js';

/**
 * Mock Plugin Repository for testing
 */
class MockPluginRepository implements IPluginRepository {
  private mockPlugins: Plugin[] = [];
  private mockError: Error | null = null;

  setMockPlugins(plugins: Plugin[]): void {
    this.mockPlugins = plugins;
    this.mockError = null;
  }

  setMockError(error: Error): void {
    this.mockError = error;
    this.mockPlugins = [];
  }

  async getAll(): Promise<Result<Plugin[], Error>> {
    if (this.mockError) {
      return Result.fail(this.mockError);
    }
    return Result.ok(this.mockPlugins);
  }

  async loadByPath(_path: string): Promise<Result<Plugin, Error>> {
    return Result.fail(new Error('Not implemented'));
  }

  async findById(_id: PluginId): Promise<Result<Option<Plugin>, Error>> {
    return Result.ok(Option.none());
  }

  async save(_plugin: Plugin): Promise<Result<void, Error>> {
    return Result.ok(undefined);
  }

  async discoverAll(_searchPaths: string[]): Promise<Result<Plugin[], Error>> {
    return Result.ok([]);
  }

  reset(): void {
    this.mockPlugins = [];
    this.mockError = null;
  }
}

/**
 * Helper to create a test plugin
 */
function createTestPlugin(name = 'test-plugin', version = '1.0.0'): Plugin {
  const manifestData = {
    name,
    version,
    type: 'skill' as const,
    description: `Test plugin: ${name}`,
  };

  const manifestResult = PluginManifest.fromJSON(manifestData);
  const manifest = manifestResult.getValue();
  const id = PluginId.create(name);

  return Plugin.create(id, manifest, `/path/to/${name}`);
}

describe('ListPluginsHandler', () => {
  let handler: ListPluginsHandler;
  let mockRepository: MockPluginRepository;
  let mockLogger: ReturnType<typeof createMockLogger>;
  let mockTracer: ReturnType<typeof createMockTracer>;

  beforeEach(() => {
    mockRepository = new MockPluginRepository();
    mockLogger = createMockLogger();
    mockTracer = createMockTracer();

    handler = new ListPluginsHandler(mockRepository, mockLogger, mockTracer);
  });

  afterEach(() => {
    mockRepository.reset();
  });

  describe('Successful Listing', () => {
    it('should return empty array when no plugins loaded', async () => {
      mockRepository.setMockPlugins([]);

      const query = new ListPluginsQuery();
      const result = await handler.handle(query);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toEqual([]);
      expect(result.getValue()).toHaveLength(0);
    });

    it('should return all plugins when multiple loaded', async () => {
      const plugin1 = createTestPlugin('weather', '1.0.0');
      const plugin2 = createTestPlugin('email', '2.0.0');
      const plugin3 = createTestPlugin('calendar', '3.0.0');

      mockRepository.setMockPlugins([plugin1, plugin2, plugin3]);

      const query = new ListPluginsQuery();
      const result = await handler.handle(query);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toHaveLength(3);
      expect(result.getValue()).toEqual([plugin1, plugin2, plugin3]);
    });

    it('should return single plugin when only one loaded', async () => {
      const plugin = createTestPlugin('weather', '1.0.0');
      mockRepository.setMockPlugins([plugin]);

      const query = new ListPluginsQuery();
      const result = await handler.handle(query);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toHaveLength(1);
      expect(result.getValue()[0]).toBe(plugin);
      expect(result.getValue()[0].name).toBe('weather');
    });

    it('should log plugin count', async () => {
      const plugins = [
        createTestPlugin('plugin1'),
        createTestPlugin('plugin2'),
      ];
      mockRepository.setMockPlugins(plugins);

      const query = new ListPluginsQuery();
      await handler.handle(query);

      expect(mockLogger.debug).toHaveBeenCalledWith(
        'Listed plugins',
        { count: 2 }
      );
    });

    it('should set tracing span attributes', async () => {
      const plugins = [createTestPlugin(), createTestPlugin('plugin2')];
      mockRepository.setMockPlugins(plugins);

      const query = new ListPluginsQuery();
      await handler.handle(query);

      expect(mockTracer.span).toHaveBeenCalledWith(
        'plugin.list',
        expect.any(Function)
      );
    });
  });

  describe('Repository Failure', () => {
    it('should return failure when repository fails', async () => {
      const error = new Error('Database error');
      mockRepository.setMockError(error);

      const query = new ListPluginsQuery();
      const result = await handler.handle(query);

      expect(result.isFailure()).toBe(true);
      expect(result.getError()).toBe(error);
    });

    it('should log error when repository fails', async () => {
      const error = new Error('Repository failure');
      mockRepository.setMockError(error);

      const query = new ListPluginsQuery();
      await handler.handle(query);

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Error listing plugins',
        error
      );
    });
  });

  describe('Edge Cases', () => {
    it('should handle unexpected errors', async () => {
      // Simulate unexpected error
      const unexpectedError = new Error('Unexpected error');
      mockRepository.setMockError(unexpectedError);

      const query = new ListPluginsQuery();
      const result = await handler.handle(query);

      expect(result.isFailure()).toBe(true);
      expect(mockLogger.error).toHaveBeenCalled();
    });
  });
});
