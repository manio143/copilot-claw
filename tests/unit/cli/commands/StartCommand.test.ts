/**
 * Unit tests for StartCommand
 */

import { describe, it, expect, beforeEach } from '@jest/globals';
import { StartCommand } from '../../../../src/cli/commands/StartCommand';
import { Command as CommanderCommand } from 'commander';
import { AppConfig, defaultConfig } from '../../../../src/core/config/AppConfig';
import { ConsoleLogger, LogLevel } from '../../../../src/core/infrastructure/ConsoleLogger';

describe('StartCommand', () => {
  let config: AppConfig;
  let logger: ConsoleLogger;
  let command: StartCommand;

  beforeEach(() => {
    config = defaultConfig();
    logger = new ConsoleLogger(LogLevel.ERROR); // Suppress logs in tests
    command = new StartCommand(config, logger);
  });

  describe('Command Metadata', () => {
    it('should have correct name', () => {
      expect(command.name).toBe('start');
    });

    it('should have correct description', () => {
      expect(command.description).toContain('agent session');
    });
  });

  describe('Command Configuration', () => {
    it('should configure model option', () => {
      const program = new CommanderCommand();
      const configured = command.configure(program);

      const modelOption = configured.options.find((opt) => opt.flags.includes('--model'));
      expect(modelOption).toBeDefined();
      expect(modelOption?.defaultValue).toBe(config.agent.model.defaultModel);
    });

    it('should configure temperature option', () => {
      const program = new CommanderCommand();
      const configured = command.configure(program);

      const tempOption = configured.options.find((opt) => opt.flags.includes('--temperature'));
      expect(tempOption).toBeDefined();
    });

    it('should configure max-tokens option', () => {
      const program = new CommanderCommand();
      const configured = command.configure(program);

      const maxTokensOption = configured.options.find((opt) => opt.flags.includes('--max-tokens'));
      expect(maxTokensOption).toBeDefined();
    });
  });

  describe('Command Execution', () => {
    it('should use default model when not specified', async () => {
      const result = await command.execute({});

      expect(result.isSuccess()).toBe(true);
    });

    it('should accept valid model name', async () => {
      const validModel = config.agent.model.availableModels[0];
      const result = await command.execute({ model: validModel });

      expect(result.isSuccess()).toBe(true);
    });

    it('should reject invalid model name', async () => {
      const result = await command.execute({ model: 'invalid-model-xyz' });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Invalid model');
      expect(result.getError().message).toContain('invalid-model-xyz');
    });

    it('should accept valid temperature', async () => {
      const result = await command.execute({ temperature: 0.5 });

      expect(result.isSuccess()).toBe(true);
    });

    it('should reject temperature below 0', async () => {
      const result = await command.execute({ temperature: -0.1 });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Temperature must be');
      expect(result.getError().message).toContain('0.0 and 1.0');
    });

    it('should reject temperature above 1', async () => {
      const result = await command.execute({ temperature: 1.5 });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Temperature must be');
    });

    it('should reject non-numeric temperature', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = await command.execute({ temperature: 'not-a-number' as any });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Temperature must be');
    });

    it('should accept valid maxTokens', async () => {
      const result = await command.execute({ maxTokens: 2048 });

      expect(result.isSuccess()).toBe(true);
    });

    it('should reject zero maxTokens', async () => {
      const result = await command.execute({ maxTokens: 0 });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Max tokens must be');
    });

    it('should reject negative maxTokens', async () => {
      const result = await command.execute({ maxTokens: -100 });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Max tokens must be');
    });

    it('should reject non-numeric maxTokens', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = await command.execute({ maxTokens: 'not-a-number' as any });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Max tokens must be');
    });
  });

  describe('Edge Cases', () => {
    it('should handle all valid options together', async () => {
      const validModel = config.agent.model.availableModels[1] || config.agent.model.defaultModel;
      const result = await command.execute({
        model: validModel,
        temperature: 0.8,
        maxTokens: 2048,
      });

      expect(result.isSuccess()).toBe(true);
    });

    it('should use defaults when options are undefined', async () => {
      const result = await command.execute({ model: undefined, temperature: undefined });

      expect(result.isSuccess()).toBe(true);
    });
  });
});
