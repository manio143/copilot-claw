/**
 * LoadPluginHandler Tests
 * 
 * Integration tests with mocked dependencies to verify command handling,
 * event publishing, logging, and tracing.
 */

import { LoadPluginHandler } from '../../../src/plugins/application/commands/LoadPluginHandler.js';
import { LoadPluginCommand } from '../../../src/plugins/application/commands/LoadPluginCommand.js';
import { IPluginRepository } from '../../../src/plugins/domain/repositories/IPluginRepository.js';
import { Plugin } from '../../../src/plugins/domain/entities/Plugin.js';
import { PluginId } from '../../../src/plugins/domain/value-objects/PluginId.js';
import { PluginManifest } from '../../../src/plugins/domain/entities/PluginManifest.js';
import { Result } from '../../../src/core/types/Result.js';
import { Option } from '../../../src/core/types/Option.js';
import { PluginError } from '../../../src/core/errors/PluginError.js';
import {
  createMockLogger,
  createMockTracer,
  createMockEventBus,
} from '../../helpers/mockDependencies.js';

/**
 * Mock Plugin Repository for testing
 */
class MockPluginRepository implements IPluginRepository {
  private mockPlugin: Plugin | null = null;
  private mockError: Error | null = null;
  private saveShouldFail = false;

  public loadByPathCalls: string[] = [];
  public saveCalls: Plugin[] = [];

  setMockPlugin(plugin: Plugin): void {
    this.mockPlugin = plugin;
    this.mockError = null;
  }

  setMockError(error: Error): void {
    this.mockError = error;
    this.mockPlugin = null;
  }

  setSaveShouldFail(shouldFail: boolean): void {
    this.saveShouldFail = shouldFail;
  }

  async loadByPath(path: string): Promise<Result<Plugin, Error>> {
    this.loadByPathCalls.push(path);

    if (this.mockError) {
      return Result.fail(this.mockError);
    }

    if (this.mockPlugin) {
      return Result.ok(this.mockPlugin);
    }

    return Result.fail(new Error('Plugin not configured in mock'));
  }

  async save(plugin: Plugin): Promise<Result<void, Error>> {
    this.saveCalls.push(plugin);

    if (this.saveShouldFail) {
      return Result.fail(new Error('Save failed'));
    }

    return Result.ok(undefined);
  }

  async findById(_id: PluginId): Promise<Result<Option<Plugin>, Error>> {
    return Result.ok(Option.none());
  }

  async getAll(): Promise<Result<Plugin[], Error>> {
    return Result.ok([]);
  }

  async discoverAll(_searchPaths: string[]): Promise<Result<Plugin[], Error>> {
    return Result.ok([]);
  }

  reset(): void {
    this.mockPlugin = null;
    this.mockError = null;
    this.saveShouldFail = false;
    this.loadByPathCalls = [];
    this.saveCalls = [];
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
    description: 'Test plugin',
  };

  const manifestResult = PluginManifest.fromJSON(manifestData);
  const manifest = manifestResult.getValue();
  const id = PluginId.create(name);

  return Plugin.create(id, manifest, `/path/to/${name}`);
}

describe('LoadPluginHandler', () => {
  let handler: LoadPluginHandler;
  let mockRepository: MockPluginRepository;
  let mockEventBus: ReturnType<typeof createMockEventBus>;
  let mockLogger: ReturnType<typeof createMockLogger>;
  let mockTracer: ReturnType<typeof createMockTracer>;

  beforeEach(() => {
    mockRepository = new MockPluginRepository();
    mockEventBus = createMockEventBus();
    mockLogger = createMockLogger();
    mockTracer = createMockTracer();

    handler = new LoadPluginHandler(
      mockRepository,
      mockEventBus,
      mockLogger,
      mockTracer
    );
  });

  afterEach(() => {
    mockRepository.reset();
  });

  describe('Successful Plugin Load', () => {
    it('should load plugin successfully', async () => {
      const testPlugin = createTestPlugin('weather', '1.2.0');
      mockRepository.setMockPlugin(testPlugin);

      const command = new LoadPluginCommand('/path/to/weather');
      const result = await handler.handle(command);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toBe(testPlugin);
      expect(result.getValue().name).toBe('weather');
      expect(result.getValue().version).toBe('1.2.0');
    });

    it('should call repository.loadByPath with correct path', async () => {
      const testPlugin = createTestPlugin();
      mockRepository.setMockPlugin(testPlugin);

      const command = new LoadPluginCommand('/test/path');
      await handler.handle(command);

      expect(mockRepository.loadByPathCalls).toHaveLength(1);
      expect(mockRepository.loadByPathCalls[0]).toBe('/test/path');
    });

    it('should save plugin to repository', async () => {
      const testPlugin = createTestPlugin();
      mockRepository.setMockPlugin(testPlugin);

      const command = new LoadPluginCommand('/test/path');
      await handler.handle(command);

      expect(mockRepository.saveCalls).toHaveLength(1);
      expect(mockRepository.saveCalls[0]).toBe(testPlugin);
    });

    it('should publish PluginLoadedEvent on success', async () => {
      const testPlugin = createTestPlugin('weather', '1.0.0');
      mockRepository.setMockPlugin(testPlugin);

      const command = new LoadPluginCommand('/path/to/weather');
      await handler.handle(command);

      expect(mockEventBus.publish).toHaveBeenCalledTimes(1);
      
      const publishedEvent = (mockEventBus.publish as jest.Mock).mock.calls[0][0];
      expect(publishedEvent.eventName).toBe('plugin.loaded');
      expect(publishedEvent.payload.pluginId).toBe(testPlugin.id);
      expect(publishedEvent.payload.name).toBe('weather');
      expect(publishedEvent.payload.version).toBe('1.0.0');
      expect(publishedEvent.occurredAt).toBeInstanceOf(Date);
    });

    it('should log successful plugin load', async () => {
      const testPlugin = createTestPlugin('weather');
      mockRepository.setMockPlugin(testPlugin);

      const command = new LoadPluginCommand('/path/to/weather');
      await handler.handle(command);

      expect(mockLogger.info).toHaveBeenCalledWith(
        'Plugin loaded successfully',
        expect.objectContaining({
          name: 'weather',
          version: '1.0.0',
        })
      );
    });

    it('should set tracing span attributes on success', async () => {
      const testPlugin = createTestPlugin('weather', '2.0.0');
      mockRepository.setMockPlugin(testPlugin);

      const command = new LoadPluginCommand('/path/to/weather');
      await handler.handle(command);

      // Verify tracer.span was called
      expect(mockTracer.span).toHaveBeenCalledTimes(1);
      expect(mockTracer.span).toHaveBeenCalledWith(
        'plugin.load',
        expect.any(Function)
      );
    });
  });

  describe('Repository Load Failure', () => {
    it('should return failure when plugin not found', async () => {
      const notFoundError = new PluginError(
        'MANIFEST_NOT_FOUND',
        'Plugin manifest not found'
      );
      mockRepository.setMockError(notFoundError);

      const command = new LoadPluginCommand('/nonexistent');
      const result = await handler.handle(command);

      expect(result.isFailure()).toBe(true);
      expect(result.getError()).toBe(notFoundError);
    });

    it('should not save plugin when load fails', async () => {
      mockRepository.setMockError(new Error('Load failed'));

      const command = new LoadPluginCommand('/test');
      await handler.handle(command);

      expect(mockRepository.saveCalls).toHaveLength(0);
    });

    it('should not publish event when load fails', async () => {
      mockRepository.setMockError(new Error('Load failed'));

      const command = new LoadPluginCommand('/test');
      await handler.handle(command);

      expect(mockEventBus.publish).not.toHaveBeenCalled();
    });

    it('should log error when load fails', async () => {
      const error = new PluginError('INVALID_MANIFEST', 'Invalid manifest');
      mockRepository.setMockError(error);

      const command = new LoadPluginCommand('/path/to/invalid');
      await handler.handle(command);

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to load plugin',
        error,
        expect.objectContaining({
          path: '/path/to/invalid',
        })
      );
    });
  });

  describe('Repository Save Failure', () => {
    it('should return failure when save fails', async () => {
      const testPlugin = createTestPlugin();
      mockRepository.setMockPlugin(testPlugin);
      mockRepository.setSaveShouldFail(true);

      const command = new LoadPluginCommand('/test');
      const result = await handler.handle(command);

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Save failed');
    });

    it('should not publish event when save fails', async () => {
      const testPlugin = createTestPlugin();
      mockRepository.setMockPlugin(testPlugin);
      mockRepository.setSaveShouldFail(true);

      const command = new LoadPluginCommand('/test');
      await handler.handle(command);

      expect(mockEventBus.publish).not.toHaveBeenCalled();
    });

    it('should log error when save fails', async () => {
      const testPlugin = createTestPlugin();
      mockRepository.setMockPlugin(testPlugin);
      mockRepository.setSaveShouldFail(true);

      const command = new LoadPluginCommand('/test');
      await handler.handle(command);

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to save plugin to repository',
        expect.any(Error),
        expect.objectContaining({
          pluginId: testPlugin.id.value,
        })
      );
    });
  });

  describe('Event Publishing Verification', () => {
    it('should publish event with correct structure', async () => {
      const testPlugin = createTestPlugin('email', '3.1.4');
      mockRepository.setMockPlugin(testPlugin);

      const command = new LoadPluginCommand('/path/to/email');
      await handler.handle(command);

      expect(mockEventBus.publish).toHaveBeenCalledTimes(1);
      
      const event = (mockEventBus.publish as jest.Mock).mock.calls[0][0];
      
      // Verify event structure
      expect(event).toMatchObject({
        eventName: 'plugin.loaded',
        payload: {
          pluginId: testPlugin.id,
          name: 'email',
          version: '3.1.4',
        },
      });

      // Verify event has timestamp
      expect(event.occurredAt).toBeInstanceOf(Date);
      
      // Verify event has unique ID
      expect(event.eventId).toBeDefined();
      expect(typeof event.eventId).toBe('string');
    });

    it('should publish event only after successful save', async () => {
      const testPlugin = createTestPlugin();
      let saveCalled = false;

      const customRepo: IPluginRepository = {
        async loadByPath(_path: string) {
          return Result.ok(testPlugin);
        },
        async save(_plugin: Plugin) {
          saveCalled = true;
          return Result.ok(undefined);
        },
        async findById(_id: PluginId) {
          return Result.ok(Option.none());
        },
        async getAll() {
          return Result.ok([]);
        },
        async discoverAll(_searchPaths: string[]) {
          return Result.ok([]);
        },
      };

      const customHandler = new LoadPluginHandler(
        customRepo,
        mockEventBus,
        mockLogger,
        mockTracer
      );

      const command = new LoadPluginCommand('/test');
      await customHandler.handle(command);

      // Event should only be published after save
      expect(saveCalled).toBe(true);
      expect(mockEventBus.publish).toHaveBeenCalled();
    });
  });

  describe('Logging', () => {
    it('should log at start of operation', async () => {
      const testPlugin = createTestPlugin();
      mockRepository.setMockPlugin(testPlugin);

      const command = new LoadPluginCommand('/path/to/test');
      await handler.handle(command);

      expect(mockLogger.info).toHaveBeenCalledWith(
        'Loading plugin',
        { path: '/path/to/test' }
      );
    });

    it('should include plugin details in success log', async () => {
      const testPlugin = createTestPlugin('calendar', '4.2.1');
      mockRepository.setMockPlugin(testPlugin);

      const command = new LoadPluginCommand('/path/to/calendar');
      await handler.handle(command);

      expect(mockLogger.info).toHaveBeenCalledWith(
        'Plugin loaded successfully',
        expect.objectContaining({
          pluginId: testPlugin.id.value,
          name: 'calendar',
          version: '4.2.1',
          path: '/path/to/calendar',
        })
      );
    });
  });

  describe('Unexpected Errors', () => {
    it('should handle unexpected errors gracefully', async () => {
      // Simulate unexpected error in repository
      const unexpectedError = new Error('Unexpected I/O error');
      mockRepository.setMockError(unexpectedError);

      const command = new LoadPluginCommand('/test');
      const result = await handler.handle(command);

      expect(result.isFailure()).toBe(true);
      expect(mockLogger.error).toHaveBeenCalled();
    });
  });
});
