/**
 * Unit tests for WebCommand
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { Command as CommanderCommand } from 'commander';
import { WebCommand } from '../../../../src/cli/commands/WebCommand.js';
import { AppConfig, defaultConfig } from '../../../../src/core/config/AppConfig.js';
import { ConsoleLogger, LogLevel } from '../../../../src/core/infrastructure/ConsoleLogger.js';
import { Container } from '../../../../src/composition/index.js';
import { Result } from '../../../../src/core/types/Result.js';
import { WebApprovalProvider } from '../../../../src/web/WebApprovalProvider.js';
import { WebServer } from '../../../../src/web/WebServer.js';
// child_process spawn is used by WebCommand for --open but tested manually

jest.mock('../../../../src/web/WebServer.js', () => {
  const actualResult = jest.requireActual('../../../../src/core/types/Result.js') as typeof import('../../../../src/core/types/Result.js');
  return {
    WebServer: jest.fn().mockImplementation(() => ({
      start: jest.fn().mockResolvedValue(actualResult.Result.ok(undefined)),
      stop: jest.fn().mockResolvedValue(actualResult.Result.ok(undefined)),
    })),
  };
});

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

describe('WebCommand', () => {
  let config: AppConfig;
  let logger: ConsoleLogger;
  let command: WebCommand;
  let mockSessionManager: any;

  beforeEach(() => {
    config = defaultConfig();
    logger = new ConsoleLogger(LogLevel.ERROR);
    command = new WebCommand(config, logger);

    mockSessionManager = {
      initialize: jest.fn<() => Promise<Result<void, Error>>>().mockResolvedValue(Result.ok(undefined)),
      start: jest.fn<() => Promise<Result<void, Error>>>().mockResolvedValue(Result.ok(undefined)),
      stop: jest.fn<() => Promise<Result<void, Error>>>().mockResolvedValue(Result.ok(undefined)),
    };

    const approvalProvider = new WebApprovalProvider(logger);

    const mockResolve = Container.resolve as jest.Mock;
    mockResolve.mockImplementation((token: any) => {
      const tokenString = token.toString();

      if (tokenString.includes('IAgentSessionManager')) {
        return mockSessionManager;
      }

      if (tokenString.includes('IUserApprovalProvider')) {
        return approvalProvider;
      }

      if (tokenString.includes('ILogger')) {
        return logger;
      }

      return {};
    });

  });

  describe('Command Metadata', () => {
    it('should have correct name', () => {
      expect(command.name).toBe('web');
    });

    it('should have correct description', () => {
      expect(command.description).toContain('web chat');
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

    it('should configure port option', () => {
      const program = new CommanderCommand();
      const configured = command.configure(program);

      const portOption = configured.options.find((opt) => opt.flags.includes('--port'));
      expect(portOption).toBeDefined();
      expect(portOption?.defaultValue).toBe('3210');
    });

    it('should configure open option', () => {
      const program = new CommanderCommand();
      const configured = command.configure(program);

      const openOption = configured.options.find((opt) => opt.flags.includes('--open'));
      expect(openOption).toBeDefined();
    });
  });

  describe('Command Execution', () => {
    it('should start the web server with defaults', async () => {
      jest.spyOn(command as any, 'waitForShutdown').mockResolvedValue(undefined);

      const result = await command.execute({});

      expect(result.isSuccess()).toBe(true);

      const webServerMock = WebServer as jest.Mock;
      expect(webServerMock).toHaveBeenCalledTimes(1);
      const configArg = webServerMock.mock.calls[0][3];
      expect(configArg.host).toBe('127.0.0.1');
      expect(configArg.port).toBe(3210);
    });

    it('should accept --open flag', async () => {
      const program = new CommanderCommand();
      const configured = command.configure(program);

      const openOption = configured.options.find((opt) => opt.flags.includes('--open'));
      expect(openOption).toBeDefined();
    });

    it('should reject invalid model name', async () => {
      const result = await command.execute({ model: 'invalid-model-xyz' });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Invalid model');
    });

    it('should reject invalid temperature', async () => {
      const result = await command.execute({ temperature: 2 });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Temperature must be');
    });

    it('should reject invalid maxTokens', async () => {
      const result = await command.execute({ maxTokens: 0 });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Max tokens must be');
    });

    it('should reject invalid port', async () => {
      const result = await command.execute({ port: 0 });

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Port must be');
    });
  });
});
