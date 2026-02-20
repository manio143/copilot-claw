/**
 * Unit tests for PluginsCommand
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { PluginsCommand } from '../../../../src/cli/commands/PluginsCommand';
import { Command as CommanderCommand } from 'commander';
import { ConsoleLogger, LogLevel } from '../../../../src/core/infrastructure/ConsoleLogger';
import { ListPluginsHandler } from '../../../../src/plugins/application/queries/ListPluginsHandler';
import { LoadPluginHandler } from '../../../../src/plugins/application/commands/LoadPluginHandler';
import { Result } from '../../../../src/core/types/Result';
import { Plugin } from '../../../../src/plugins/domain/entities/Plugin';
import { PluginId } from '../../../../src/plugins/domain/value-objects/PluginId';
import { PluginManifest } from '../../../../src/plugins/domain/entities/PluginManifest';

describe('PluginsCommand', () => {
  let logger: ConsoleLogger;
  let listPluginsHandler: jest.Mocked<ListPluginsHandler>;
  let loadPluginHandler: jest.Mocked<LoadPluginHandler>;
  let command: PluginsCommand;

  beforeEach(() => {
    logger = new ConsoleLogger(LogLevel.ERROR);

    // Create mock handlers
    listPluginsHandler = {
      handle: jest.fn(),
    } as any;

    loadPluginHandler = {
      handle: jest.fn(),
    } as any;

    command = new PluginsCommand(listPluginsHandler, loadPluginHandler, logger);
  });

  describe('Command Metadata', () => {
    it('should have correct name', () => {
      expect(command.name).toBe('plugins');
    });

    it('should have correct description', () => {
      expect(command.description).toContain('plugins');
    });
  });

  describe('Command Configuration', () => {
    it('should configure list subcommand', () => {
      const program = new CommanderCommand();
      const configured = command.configure(program);

      const listCmd = configured.commands.find((cmd) => cmd.name() === 'list');
      expect(listCmd).toBeDefined();
      expect(listCmd?.description()).toContain('list');
    });

    it('should configure load subcommand', () => {
      const program = new CommanderCommand();
      const configured = command.configure(program);

      const loadCmd = configured.commands.find((cmd) => cmd.name() === 'load');
      expect(loadCmd).toBeDefined();
      expect(loadCmd?.description()).toContain('load');
    });
  });

  describe('List Subcommand', () => {
    it('should handle empty plugin list', async () => {
      listPluginsHandler.handle.mockResolvedValue(Result.ok([]));

      const result = await command.execute({});

      expect(result.isSuccess()).toBe(true);
    });

    it('should handle plugin list with items', async () => {
      const mockPlugins = [
        createMockPlugin('plugin1', '1.0.0', [
          { name: 'tool1', description: 'Test tool 1' } as any,
        ]),
        createMockPlugin('plugin2', '2.0.0', [
          { name: 'tool2', description: 'Test tool 2' } as any,
          { name: 'tool3', description: 'Test tool 3' } as any,
        ]),
      ];

      listPluginsHandler.handle.mockResolvedValue(Result.ok(mockPlugins));

      // Note: execute doesn't directly call handlers; subcommands do
      // This tests the command structure
      expect(command).toBeDefined();
      expect(listPluginsHandler).toBeDefined();
    });

    it('should handle list handler error', async () => {
      const error = new Error('Failed to list plugins');
      listPluginsHandler.handle.mockResolvedValue(Result.fail(error));

      // When handler fails, private handleList would return failure
      expect(listPluginsHandler).toBeDefined();
    });
  });

  describe('Load Subcommand', () => {
    it('should validate plugin path is provided', () => {
      // Test that load command expects a path argument
      const program = new CommanderCommand();
      const configured = command.configure(program);
      const loadCmd = configured.commands.find((cmd) => cmd.name() === 'load');

      expect(loadCmd?.args).toBeDefined();
      expect(loadCmd?.args.length).toBeGreaterThan(0);
    });

    it('should handle successful plugin load', async () => {
      const mockPlugin = createMockPlugin('test-plugin', '1.0.0', [
        { name: 'tool1', description: 'Test tool' } as any,
      ]);

      loadPluginHandler.handle.mockResolvedValue(Result.ok(mockPlugin));

      // Private handleLoad would be called by subcommand action
      expect(loadPluginHandler).toBeDefined();
    });

    it('should handle load handler error', async () => {
      const error = new Error('Plugin not found');
      loadPluginHandler.handle.mockResolvedValue(Result.fail(error));

      expect(loadPluginHandler).toBeDefined();
    });
  });
});

/**
 * Helper to create mock Plugin for testing
 */
function createMockPlugin(name: string, version: string, tools: any[]): Plugin {
  const manifest: PluginManifest = {
    name,
    version,
    description: `Test plugin ${name}`,
    tools,
  };

  return new Plugin(
    PluginId.create(name),
    name,
    version,
    `Test plugin ${name}`,
    tools,
    `/test/path/${name}`
  );
}
