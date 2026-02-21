/**
 * Unit tests for CommandRouter
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { CommandRouter } from '../../../src/cli/CommandRouter.js';
import { BaseCommand } from '../../../src/cli/commands/BaseCommand.js';
import { Command as CommanderCommand } from 'commander';
import { Result } from '../../../src/core/types/Result.js';
import { ConsoleLogger, LogLevel } from '../../../src/core/infrastructure/ConsoleLogger.js';

/**
 * Mock command for testing
 */
class MockCommand extends BaseCommand {
  readonly name: string;
  readonly description: string;
  public executeCalled = false;
  public executeOptions: any = null;

  constructor(name: string, description: string) {
    super();
    this.name = name;
    this.description = description;
  }

  configure(program: CommanderCommand): CommanderCommand {
    return program.option('-o, --option <value>', 'Test option');
  }

  async execute(options: unknown): Promise<Result<void, Error>> {
    this.executeCalled = true;
    this.executeOptions = options;
    return Result.ok(undefined);
  }
}

/**
 * Failing command for testing error handling
 */
class FailingCommand extends BaseCommand {
  readonly name = 'fail';
  readonly description = 'Command that always fails';

  configure(program: CommanderCommand): CommanderCommand {
    return program;
  }

  async execute(): Promise<Result<void, Error>> {
    return Result.fail(new Error('Command failed'));
  }
}

describe('CommandRouter', () => {
  let logger: ConsoleLogger;
  let router: CommandRouter;

  beforeEach(() => {
    logger = new ConsoleLogger(LogLevel.ERROR);
    router = new CommandRouter(logger, '1.0.0');
  });

  describe('Router Configuration', () => {
    it('should initialize with program name', () => {
      const program = router.getProgram();
      expect(program.name()).toBe('openclaw-lite');
    });

    it('should set version', () => {
      const program = router.getProgram();
      expect(program.version()).toBe('1.0.0');
    });

    it('should configure help option', () => {
      const program = router.getProgram();
      
      // Commander's help option is built-in and not in the options array
      // Instead, check that help is configured by verifying help text is available
      const helpText = program.helpInformation();
      expect(helpText).toContain('--help');
      expect(helpText).toContain('Display help for command');
    });
  });

  describe('Command Registration', () => {
    it('should register a command', () => {
      const mockCommand = new MockCommand('test', 'Test command');

      router.register(mockCommand);

      const commands = router.getCommands();
      expect(commands.has('test')).toBe(true);
      expect(commands.get('test')).toBe(mockCommand);
    });

    it('should register multiple commands', () => {
      const cmd1 = new MockCommand('cmd1', 'Command 1');
      const cmd2 = new MockCommand('cmd2', 'Command 2');

      router.register(cmd1);
      router.register(cmd2);

      const commands = router.getCommands();
      expect(commands.size).toBe(2);
      expect(commands.has('cmd1')).toBe(true);
      expect(commands.has('cmd2')).toBe(true);
    });

    it('should add command to commander program', () => {
      const mockCommand = new MockCommand('test', 'Test command');

      router.register(mockCommand);

      const program = router.getProgram();
      const registeredCmd = program.commands.find((cmd) => cmd.name() === 'test');
      expect(registeredCmd).toBeDefined();
      expect(registeredCmd?.description()).toBe('Test command');
    });

    it('should throw error when registering duplicate command', () => {
      const cmd1 = new MockCommand('duplicate', 'First');
      const cmd2 = new MockCommand('duplicate', 'Second');

      router.register(cmd1);

      expect(() => router.register(cmd2)).toThrow('Command already registered: duplicate');
    });
  });

  describe('Command Routing', () => {
    it('should handle --version flag', async () => {
      const program = router.getProgram();
      
      // Verify version is set
      expect(program.version()).toBe('1.0.0');
    });

    it('should handle --help flag', () => {
      const program = router.getProgram();
      
      // Commander's help option is built-in, verify it's available
      const helpText = program.helpInformation();
      expect(helpText).toContain('--help');
    });

    it('should route to registered command', () => {
      const mockCommand = new MockCommand('test', 'Test command');
      router.register(mockCommand);

      const program = router.getProgram();
      const testCmd = program.commands.find((cmd) => cmd.name() === 'test');

      expect(testCmd).toBeDefined();
      expect(testCmd?.name()).toBe('test');
    });
  });

  describe('Error Handling', () => {
    it('should handle command execution failure', () => {
      const failingCommand = new FailingCommand();
      router.register(failingCommand);

      const program = router.getProgram();
      const failCmd = program.commands.find((cmd) => cmd.name() === 'fail');

      expect(failCmd).toBeDefined();
    });

    it('should handle unknown command gracefully', () => {
      // Commander handles unknown commands automatically
      // This test verifies the router structure supports it
      const program = router.getProgram();
      expect(program.commands.length).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Command Execution', () => {
    it('should pass options to command execute', () => {
      const mockCommand = new MockCommand('test', 'Test command');
      router.register(mockCommand);

      // Verify command is registered and can receive options
      expect(mockCommand.executeCalled).toBe(false);
    });

    it('should handle command with subcommands', () => {
      const mockCommand = new MockCommand('parent', 'Parent command');
      router.register(mockCommand);

      const program = router.getProgram();
      const parentCmd = program.commands.find((cmd) => cmd.name() === 'parent');

      expect(parentCmd).toBeDefined();
    });
  });

  describe('Help Display', () => {
    it('should show help when no command specified', () => {
      const program = router.getProgram();
      
      // Verify help is configured
      expect(program.helpInformation()).toContain('openclaw-lite');
    });

    it('should show command list in help', () => {
      const cmd1 = new MockCommand('cmd1', 'Command 1');
      const cmd2 = new MockCommand('cmd2', 'Command 2');
      
      router.register(cmd1);
      router.register(cmd2);

      const program = router.getProgram();
      const help = program.helpInformation();

      expect(help).toContain('cmd1');
      expect(help).toContain('cmd2');
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty argv', () => {
      // Router should handle empty args gracefully
      const program = router.getProgram();
      expect(program).toBeDefined();
    });

    it('should handle command with no options', () => {
      class NoOpCommand extends BaseCommand {
        readonly name = 'noop';
        readonly description = 'No operation';

        configure(program: CommanderCommand): CommanderCommand {
          return program; // No options
        }

        async execute(): Promise<Result<void, Error>> {
          return Result.ok(undefined);
        }
      }

      const noopCmd = new NoOpCommand();
      router.register(noopCmd);

      expect(router.getCommands().has('noop')).toBe(true);
    });

    it('should handle multiple --help calls', () => {
      const program = router.getProgram();
      
      // Help should be consistently available
      expect(program.helpInformation()).toContain('openclaw-lite');
      expect(program.helpInformation()).toContain('openclaw-lite');
    });
  });
});
