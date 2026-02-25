/**
 * Integration tests for CLI system
 * 
 * Tests the CLI with mocked orchestrators and real DI container
 */

import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { bootstrap, shutdown, Container, Tokens } from '../../../src/composition/index.js';
import { CommandRouter } from '../../../src/cli/CommandRouter.js';
import { StartCommand } from '../../../src/cli/commands/StartCommand.js';
import { ConfigCommand } from '../../../src/cli/commands/ConfigCommand.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { IPlatformPaths } from '../../../src/core/interfaces/IPlatformPaths.js';
import { AppConfig } from '../../../src/core/config/AppConfig.js';

describe('CLI Integration Tests', () => {
  beforeEach(async () => {
    // Bootstrap the application with test configuration
    await bootstrap();
  });

  afterEach(() => {
    // Clean up DI container
    shutdown();
  });

  describe('DI Container Registration', () => {
    it('should resolve logger from container', () => {
      const logger = Container.resolve<ILogger>(Tokens.ILogger);
      
      expect(logger).toBeDefined();
      expect(typeof logger.info).toBe('function');
      expect(typeof logger.error).toBe('function');
    });

    it('should resolve platform paths from container', () => {
      const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
      
      expect(platformPaths).toBeDefined();
      expect(typeof platformPaths.getConfigDir).toBe('function');
    });

    it('should resolve app config from container', () => {
      const config = Container.resolve<AppConfig>(Tokens.AppConfig);
      
      expect(config).toBeDefined();
      expect(config.agent).toBeDefined();
      expect(config.logging).toBeDefined();
    });

  });

  describe('Command Creation', () => {
    it('should create StartCommand with dependencies', () => {
      const logger = Container.resolve<ILogger>(Tokens.ILogger);
      const config = Container.resolve<AppConfig>(Tokens.AppConfig);
      
      const command = new StartCommand(config, logger);
      
      expect(command.name).toBe('start');
      expect(command.description).toBeDefined();
    });

    it('should create ConfigCommand with dependencies', () => {
      const logger = Container.resolve<ILogger>(Tokens.ILogger);
      const config = Container.resolve<AppConfig>(Tokens.AppConfig);
      const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
      
      const command = new ConfigCommand(config, platformPaths, logger);
      
      expect(command.name).toBe('config');
      expect(command.description).toBeDefined();
    });
  });

  describe('CommandRouter Integration', () => {
    it('should create router with all commands', () => {
      const logger = Container.resolve<ILogger>(Tokens.ILogger);
      const config = Container.resolve<AppConfig>(Tokens.AppConfig);
      const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
      const router = new CommandRouter(logger, '1.0.0');

      router.register(new StartCommand(config, logger));
      router.register(new ConfigCommand(config, platformPaths, logger));

      const commands = router.getCommands();
      expect(commands.size).toBe(2);
      expect(commands.has('start')).toBe(true);
      expect(commands.has('config')).toBe(true);
    });

    it('should route to start command', () => {
      const logger = Container.resolve<ILogger>(Tokens.ILogger);
      const config = Container.resolve<AppConfig>(Tokens.AppConfig);

      const router = new CommandRouter(logger, '1.0.0');
      const startCommand = new StartCommand(config, logger);
      router.register(startCommand);

      const program = router.getProgram();
      const startCmd = program.commands.find((cmd) => cmd.name() === 'start');

      expect(startCmd).toBeDefined();
      expect(startCmd?.name()).toBe('start');
    });

    it('should route to config command', () => {
      const logger = Container.resolve<ILogger>(Tokens.ILogger);
      const config = Container.resolve<AppConfig>(Tokens.AppConfig);
      const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);

      const router = new CommandRouter(logger, '1.0.0');
      const configCommand = new ConfigCommand(config, platformPaths, logger);
      router.register(configCommand);

      const program = router.getProgram();
      const configCmd = program.commands.find((cmd) => cmd.name() === 'config');

      expect(configCmd).toBeDefined();
      expect(configCmd?.name()).toBe('config');
      
      // Verify subcommands
      expect(configCmd?.commands.length).toBeGreaterThan(0);
      const showSubcmd = configCmd?.commands.find((cmd) => cmd.name() === 'show');
      const initSubcmd = configCmd?.commands.find((cmd) => cmd.name() === 'init');
      expect(showSubcmd).toBeDefined();
      expect(initSubcmd).toBeDefined();
    });
  });

  describe('Full CLI Workflow', () => {
    it('should handle complete CLI setup', () => {
      const logger = Container.resolve<ILogger>(Tokens.ILogger);
      const config = Container.resolve<AppConfig>(Tokens.AppConfig);
      const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
      // Create router and register all commands (as in cli.ts)
      const router = new CommandRouter(logger, '1.0.0');
      router.register(new StartCommand(config, logger));
      router.register(new ConfigCommand(config, platformPaths, logger));

      const commands = router.getCommands();
      expect(commands.size).toBe(2);

      const program = router.getProgram();
      expect(program.commands.length).toBe(2);

      const help = program.helpInformation();
      expect(help).toContain('start');
      expect(help).toContain('config');
    });
  });

  describe('Error Handling', () => {
    it('should handle missing config gracefully', async () => {
      // Bootstrap already handles missing config by using defaults
      const config = Container.resolve<AppConfig>(Tokens.AppConfig);
      
      expect(config).toBeDefined();
      expect(config.agent.model.defaultModel).toBeDefined();
    });

    it('should handle container resolution errors', () => {
      // Try to resolve non-existent token
      expect(() => {
        Container.resolve(Symbol.for('NonExistentService'));
      }).toThrow();
    });
  });
});
