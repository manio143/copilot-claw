/**
 * Unit tests for StartCommand
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { StartCommand } from '../../../../src/cli/commands/StartCommand.js';
import { Command as CommanderCommand } from 'commander';
import { AppConfig, defaultConfig } from '../../../../src/core/config/AppConfig.js';
import { ConsoleLogger, LogLevel } from '../../../../src/core/infrastructure/ConsoleLogger.js';
import { Container } from '../../../../src/composition/index.js';
import { Result } from '../../../../src/core/types/Result.js';
import * as readline from 'readline';

// Mock readline module
jest.mock('readline');

// Mock registerPlugins to prevent plugin discovery during unit tests
jest.mock('../../../../src/composition/registerPlugins', () => ({
  registerPlugins: jest.fn(async () => {}),
}));

// Mock Container
jest.mock('../../../../src/composition', () => {
  const actualComposition = jest.requireActual('../../../../src/composition') as typeof import('../../../../src/composition');
  return {
    ...actualComposition,
    Container: {
      ...actualComposition.Container,
      resolve: jest.fn(),
    },
  };
});

describe('StartCommand', () => {
  let config: AppConfig;
  let logger: ConsoleLogger;
  let command: StartCommand;
  let mockSession: any;
  let mockReadline: any;

  beforeEach(() => {
    config = defaultConfig();
    logger = new ConsoleLogger(LogLevel.ERROR); // Suppress logs in tests
    command = new StartCommand(config, logger);

    // Mock stdin.isTTY to force non-interactive (batch) mode in tests
    Object.defineProperty(process.stdin, 'isTTY', {
      value: false,
      configurable: true,
    });

    // Create mock session
    mockSession = {
      start: jest.fn<() => Promise<Result<void, Error>>>().mockResolvedValue(Result.ok(undefined)),
      end: jest.fn<() => Promise<Result<void, Error>>>().mockResolvedValue(Result.ok(undefined)),
      sendMessage: jest.fn<(content: string) => Promise<Result<any, Error>>>().mockResolvedValue(
        Result.ok({
          content: 'Test response',
          finishReason: 'stop' as const,
        })
      ),
      getHistory: jest.fn<() => Promise<Result<any[], Error>>>().mockResolvedValue(Result.ok([])),
      getState: jest.fn<() => string>().mockReturnValue('running' as const),
    };

    // Mock readline interface that immediately closes
    mockReadline = {
      prompt: jest.fn(),
      on: jest.fn((event: string, handler: any) => {
        // Immediately trigger close event for batch mode tests
        if (event === 'close') {
          setTimeout(() => handler(), 0);
        }
        return mockReadline;
      }),
      close: jest.fn(),
    };

    // Mock readline.createInterface
    (readline.createInterface as jest.Mock).mockReturnValue(mockReadline);

    // Mock Container.resolve to return dependencies
    const mockResolve = Container.resolve as jest.Mock;
    mockResolve.mockImplementation((token: any) => {
      const tokenString = token.toString();
      
      if (tokenString.includes('ICopilotClient')) {
        return {
          createSession: jest.fn<() => Promise<Result<string, Error>>>().mockResolvedValue(Result.ok('test-session-id')),
          sendMessage: jest.fn<() => Promise<Result<any, Error>>>().mockResolvedValue(
            Result.ok({
              content: 'Test response',
              finishReason: 'stop' as const,
            })
          ),
          closeSession: jest.fn<() => Promise<Result<void, Error>>>().mockResolvedValue(Result.ok(undefined)),
        };
      }
      
      if (tokenString.includes('ILogger')) {
        return logger;
      }
      
      if (tokenString.includes('ITracer')) {
        return {
          span: jest.fn().mockImplementation(async (_name: any, fn: any) => {
            const mockSpan = {
              setAttribute: jest.fn(),
              setStatus: jest.fn(),
            };
            return fn(mockSpan);
          }),
        };
      }
      
      if (tokenString.includes('IEventBus')) {
        return {
          publish: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
          subscribe: jest.fn(),
        };
      }
      
      if (tokenString.includes('IAgentSessionManager')) {
        return {
          initialize: jest.fn<() => Promise<Result<void, Error>>>().mockResolvedValue(Result.ok(undefined)),
          start: jest.fn<() => Promise<Result<void, Error>>>().mockResolvedValue(Result.ok(undefined)),
          stop: jest.fn<() => Promise<Result<void, Error>>>().mockResolvedValue(Result.ok(undefined)),
          sendMessage: jest.fn<() => Promise<Result<any, Error>>>().mockResolvedValue(
            Result.ok({
              content: 'Test response',
              finishReason: 'stop' as const,
            })
          ),
          getHistory: jest.fn<() => Promise<Result<any[], Error>>>().mockResolvedValue(Result.ok([])),
        };
      }

      return {};
    });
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
      const result = await command.execute({ batch: true });

      expect(result.isSuccess()).toBe(true);
    });

    it('should accept valid model name', async () => {
      const validModel = config.agent.model.availableModels[0];
      const result = await command.execute({ model: validModel, batch: true });

      expect(result.isSuccess()).toBe(true);
    });

    it('should reject invalid model name', async () => {
      const result = await command.execute({ model: 'invalid-model-xyz', batch: true });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Invalid model');
      expect(result.getError().message).toContain('invalid-model-xyz');
    });

    it('should accept valid temperature', async () => {
      const result = await command.execute({ temperature: 0.5, batch: true });

      expect(result.isSuccess()).toBe(true);
    });

    it('should reject temperature below 0', async () => {
      const result = await command.execute({ temperature: -0.1, batch: true });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Temperature must be');
      expect(result.getError().message).toContain('0.0 and 1.0');
    });

    it('should reject temperature above 1', async () => {
      const result = await command.execute({ temperature: 1.5, batch: true });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Temperature must be');
    });

    it('should reject non-numeric temperature', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = await command.execute({ temperature: 'not-a-number' as any, batch: true });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Temperature must be');
    });

    it('should accept valid maxTokens', async () => {
      const result = await command.execute({ maxTokens: 2048, batch: true });

      expect(result.isSuccess()).toBe(true);
    });

    it('should reject zero maxTokens', async () => {
      const result = await command.execute({ maxTokens: 0, batch: true });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Max tokens must be');
    });

    it('should reject negative maxTokens', async () => {
      const result = await command.execute({ maxTokens: -100, batch: true });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Max tokens must be');
    });

    it('should reject non-numeric maxTokens', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = await command.execute({ maxTokens: 'not-a-number' as any, batch: true });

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
        batch: true,
      });

      expect(result.isSuccess()).toBe(true);
    });

    it('should use defaults when options are undefined', async () => {
      const result = await command.execute({ model: undefined, temperature: undefined, batch: true });

      expect(result.isSuccess()).toBe(true);
    });
  });
});
