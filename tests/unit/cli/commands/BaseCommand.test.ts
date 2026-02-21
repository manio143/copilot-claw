/**
 * Unit tests for BaseCommand
 */

import { describe, it, expect } from '@jest/globals';
import { BaseCommand } from '../../../../src/cli/commands/BaseCommand.js';
import { Command as CommanderCommand } from 'commander';
import { Result } from '../../../../src/core/types/Result.js';

/**
 * Concrete implementation of BaseCommand for testing
 */
class TestCommand extends BaseCommand {
  readonly name = 'test';
  readonly description = 'Test command';

  configure(program: CommanderCommand): CommanderCommand {
    return program.option('-o, --option <value>', 'Test option');
  }

  async execute(options: any): Promise<Result<void, Error>> {
    return Result.ok(undefined);
  }
}

describe('BaseCommand', () => {
  describe('Abstract Interface', () => {
    it('should define required properties and methods', () => {
      const command = new TestCommand();

      expect(command.name).toBe('test');
      expect(command.description).toBe('Test command');
      expect(typeof command.configure).toBe('function');
      expect(typeof command.execute).toBe('function');
    });

    it('should allow concrete command to configure options', () => {
      const command = new TestCommand();
      const program = new CommanderCommand();

      const configured = command.configure(program);

      expect(configured).toBe(program);
      expect(configured.options.length).toBeGreaterThan(0);
      expect(configured.options[0].flags).toContain('--option');
    });

    it('should allow concrete command to execute', async () => {
      const command = new TestCommand();

      const result = await command.execute({});

      expect(result.isSuccess()).toBe(true);
    });
  });

  describe('Command Validation', () => {
    class ValidatingCommand extends BaseCommand {
      readonly name = 'validate';
      readonly description = 'Validation test';

      configure(program: CommanderCommand): CommanderCommand {
        return program;
      }

      async execute(options: any): Promise<Result<void, Error>> {
        if (!options.required) {
          return Result.fail(new Error('Required option missing'));
        }
        return Result.ok(undefined);
      }
    }

    it('should validate command arguments', async () => {
      const command = new ValidatingCommand();

      const result = await command.execute({});

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toBe('Required option missing');
    });

    it('should accept valid command arguments', async () => {
      const command = new ValidatingCommand();

      const result = await command.execute({ required: true });

      expect(result.isSuccess()).toBe(true);
    });
  });
});
