/**
 * CopilotAuthService Unit Tests
 * 
 * Tests authentication service functionality with mocked filesystem and process operations
 */

import { CopilotAuthService } from '../../../../src/agent/infrastructure/CopilotAuthService.js';
import { AuthError } from '../../../../src/agent/domain/interfaces/ICopilotAuthService.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import * as fs from 'fs/promises';
import { existsSync } from 'fs';
import { spawn } from 'child_process';
import { EventEmitter } from 'events';

// Mock modules
jest.mock('fs/promises');
jest.mock('fs');
jest.mock('child_process');
jest.mock('util', () => {
  const actual = jest.requireActual('util');
  return {
    ...actual,
    promisify: (fn: any) => {
      if (fn.name === 'exec') {
        return jest.fn();
      }
      return actual.promisify(fn);
    },
  };
});

// Test logger
class TestLogger implements ILogger {
  debug = jest.fn();
  info = jest.fn();
  warn = jest.fn();
  error = jest.fn();
}

describe('CopilotAuthService', () => {
  let authService: CopilotAuthService;
  let logger: TestLogger;
  let mockConfigDir: string;

  beforeEach(() => {
    jest.clearAllMocks();
    logger = new TestLogger();
    mockConfigDir = '/tmp/test-copilot';
    authService = new CopilotAuthService(logger, mockConfigDir);
  });

  describe('getStatus', () => {
    it('should return not authenticated when config file does not exist', async () => {
      (existsSync as jest.Mock).mockReturnValue(false);

      const result = await authService.getStatus();

      expect(result.isSuccess()).toBe(true);
      const status = result.getValue();
      expect(status.authenticated).toBe(false);
      expect(status.username).toBeUndefined();
      expect(status.host).toBeUndefined();
    });

    it('should return authenticated when valid config exists', async () => {
      const mockConfig = {
        copilot_tokens: {
          'https://github.com:testuser': 'gho_test_token',
        },
        last_logged_in_user: {
          host: 'https://github.com',
          login: 'testuser',
        },
      };

      (existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify(mockConfig));

      const result = await authService.getStatus();

      expect(result.isSuccess()).toBe(true);
      const status = result.getValue();
      expect(status.authenticated).toBe(true);
      expect(status.username).toBe('testuser');
      expect(status.host).toBe('https://github.com');
    });

    it('should return not authenticated when config has no tokens', async () => {
      const mockConfig = {
        copilot_tokens: {},
      };

      (existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify(mockConfig));

      const result = await authService.getStatus();

      expect(result.isSuccess()).toBe(true);
      const status = result.getValue();
      expect(status.authenticated).toBe(false);
    });

    it('should handle errors reading config file', async () => {
      (existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFile as jest.Mock).mockRejectedValue(new Error('Permission denied'));

      const result = await authService.getStatus();

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error).toBeInstanceOf(AuthError);
      expect(error.code).toBe('STATUS_CHECK_FAILED');
      expect(error.message).toContain('Permission denied');
    });
  });

  describe('isAuthenticated', () => {
    it('should return true when authenticated', async () => {
      const mockConfig = {
        copilot_tokens: {
          'https://github.com:testuser': 'gho_test_token',
        },
        last_logged_in_user: {
          host: 'https://github.com',
          login: 'testuser',
        },
      };

      (existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify(mockConfig));

      const isAuth = await authService.isAuthenticated();

      expect(isAuth).toBe(true);
    });

    it('should return false when not authenticated', async () => {
      (existsSync as jest.Mock).mockReturnValue(false);

      const isAuth = await authService.isAuthenticated();

      expect(isAuth).toBe(false);
    });

    it('should return false on error', async () => {
      (existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFile as jest.Mock).mockRejectedValue(new Error('Read error'));

      const isAuth = await authService.isAuthenticated();

      expect(isAuth).toBe(false);
    });
  });

  describe('getToken', () => {
    it('should return token when authenticated', async () => {
      const mockConfig = {
        copilot_tokens: {
          'https://github.com:testuser': 'gho_test_token_abc123',
        },
        last_logged_in_user: {
          host: 'https://github.com',
          login: 'testuser',
        },
      };

      (existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify(mockConfig));

      const token = await authService.getToken();

      expect(token).toBe('gho_test_token_abc123');
    });

    it('should return null when config does not exist', async () => {
      (existsSync as jest.Mock).mockReturnValue(false);

      const token = await authService.getToken();

      expect(token).toBeNull();
    });

    it('should return null when no token exists', async () => {
      const mockConfig = {
        copilot_tokens: {},
        last_logged_in_user: {
          host: 'https://github.com',
          login: 'testuser',
        },
      };

      (existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify(mockConfig));

      const token = await authService.getToken();

      expect(token).toBeNull();
    });

    it('should handle errors gracefully', async () => {
      (existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFile as jest.Mock).mockRejectedValue(new Error('Read error'));

      const token = await authService.getToken();

      expect(token).toBeNull();
      expect(logger.warn).toHaveBeenCalledWith('Failed to get token', expect.any(Object));
    });
  });

  describe('login', () => {
    it('should spawn copilot login command successfully', async () => {
      const mockProcess = new EventEmitter() as any;
      (spawn as jest.Mock).mockReturnValue(mockProcess);

      // Mock 'which copilot' check
      const util = require('util');
      const execAsync = util.promisify(jest.fn());
      execAsync.mockResolvedValue({ stdout: '/usr/local/bin/copilot' });

      const loginPromise = authService.login();

      // Simulate successful process exit
      setTimeout(() => mockProcess.emit('exit', 0), 10);

      const result = await loginPromise;

      expect(result.isSuccess()).toBe(true);
      expect(spawn).toHaveBeenCalledWith(
        'copilot',
        ['login', '--config-dir', mockConfigDir],
        { stdio: 'inherit' }
      );
    });

    it('should handle spawn errors', async () => {
      const mockProcess = new EventEmitter() as any;
      (spawn as jest.Mock).mockReturnValue(mockProcess);

      const loginPromise = authService.login();

      // Simulate process error
      setTimeout(() => mockProcess.emit('error', new Error('spawn failed')), 10);

      const result = await loginPromise;

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error).toBeInstanceOf(AuthError);
      expect(error.code).toBe('LOGIN_FAILED');
      expect(error.message).toContain('spawn failed');
    });

    it('should handle non-zero exit codes', async () => {
      const mockProcess = new EventEmitter() as any;
      (spawn as jest.Mock).mockReturnValue(mockProcess);

      const loginPromise = authService.login();

      // Simulate process exit with error code
      setTimeout(() => mockProcess.emit('exit', 1), 10);

      const result = await loginPromise;

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error).toBeInstanceOf(AuthError);
      expect(error.code).toBe('LOGIN_FAILED');
      expect(error.message).toContain('exited with code 1');
    });
  });

  describe('logout', () => {
    it('should clear tokens from config', async () => {
      const mockConfig = {
        copilot_tokens: {
          'https://github.com:testuser': 'gho_test_token',
        },
        last_logged_in_user: {
          host: 'https://github.com',
          login: 'testuser',
        },
        logged_in_users: [
          {
            host: 'https://github.com',
            login: 'testuser',
          },
        ],
      };

      (existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify(mockConfig));
      (fs.writeFile as jest.Mock).mockResolvedValue(undefined);

      const result = await authService.logout();

      expect(result.isSuccess()).toBe(true);
      expect(fs.writeFile).toHaveBeenCalledWith(
        expect.any(String),
        expect.stringContaining('"copilot_tokens": {}'),
        { mode: 0o600 }
      );
    });

    it('should succeed when config does not exist', async () => {
      (existsSync as jest.Mock).mockReturnValue(false);

      const result = await authService.logout();

      expect(result.isSuccess()).toBe(true);
      expect(fs.writeFile).not.toHaveBeenCalled();
    });

    it('should handle write errors', async () => {
      const mockConfig = {
        copilot_tokens: {
          'https://github.com:testuser': 'gho_test_token',
        },
      };

      (existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify(mockConfig));
      (fs.writeFile as jest.Mock).mockRejectedValue(new Error('Write failed'));

      const result = await authService.logout();

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error).toBeInstanceOf(AuthError);
      expect(error.code).toBe('LOGOUT_FAILED');
      expect(error.message).toContain('Write failed');
    });
  });

  describe('ensureAuthenticated', () => {
    it('should return success when already authenticated', async () => {
      const mockConfig = {
        copilot_tokens: {
          'https://github.com:testuser': 'gho_test_token',
        },
        last_logged_in_user: {
          host: 'https://github.com',
          login: 'testuser',
        },
      };

      (existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify(mockConfig));

      const result = await authService.ensureAuthenticated(1000);

      expect(result.isSuccess()).toBe(true);
    });

    it('should timeout if authentication takes too long', async () => {
      // Start with not authenticated
      (existsSync as jest.Mock).mockReturnValue(false);

      const mockProcess = new EventEmitter() as any;
      (spawn as jest.Mock).mockReturnValue(mockProcess);

      // Mock exec for 'which copilot' check
      const util = require('util');
      const mockedExec = jest.fn().mockResolvedValue({ stdout: '/usr/local/bin/copilot' });
      util.promisify = jest.fn(() => mockedExec);

      // Simulate successful login process but never complete authentication
      setTimeout(() => mockProcess.emit('exit', 0), 10);

      const result = await authService.ensureAuthenticated(100); // 100ms timeout

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error).toBeInstanceOf(AuthError);
      expect(error.code).toBe('AUTH_TIMEOUT');
    }, 15000);
  });
});
