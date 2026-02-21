/**
 * CopilotAuthService - Authentication management for GitHub Copilot
 * 
 * Implements ICopilotAuthService by managing authentication through
 * the GitHub Copilot CLI's built-in OAuth device flow.
 * 
 * Authentication flow:
 * 1. User runs `openclaw-lite login` or code detects missing auth
 * 2. Service spawns `copilot login` which starts device flow
 * 3. User visits verification URL and enters code
 * 4. CLI stores token in ~/.copilot/config.json
 * 5. Service detects authentication is complete
 * 
 * Credential storage:
 * - Location: ~/.copilot/config.json
 * - Format: { "copilot_tokens": { "https://github.com:username": "token" } }
 * - Permissions: 0600 (read/write for owner only)
 */

import fs from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import os from 'os';
import { exec, spawn } from 'child_process';
import { promisify } from 'util';
import {
  ICopilotAuthService,
  AuthStatus,
  DeviceFlowData,
  AuthError,
} from '../domain/interfaces/ICopilotAuthService.js';
import { Result } from '../../core/types/Result.js';
import { ILogger } from '../../core/interfaces/ILogger.js';

const execAsync = promisify(exec);

/**
 * Config file structure for ~/.copilot/config.json
 */
interface CopilotConfig {
  copilot_tokens?: Record<string, string>;
  last_logged_in_user?: {
    host: string;
    login: string;
  };
  logged_in_users?: Array<{
    host: string;
    login: string;
  }>;
}

/**
 * Default configuration directory
 */
const DEFAULT_CONFIG_DIR = path.join(os.homedir(), '.copilot');
const CONFIG_FILE = 'config.json';

/**
 * CopilotAuthService implementation
 */
export class CopilotAuthService implements ICopilotAuthService {
  private readonly configDir: string;
  private readonly configPath: string;

  constructor(
    private readonly logger: ILogger,
    configDir?: string
  ) {
    this.configDir = configDir || DEFAULT_CONFIG_DIR;
    this.configPath = path.join(this.configDir, CONFIG_FILE);
    this.logger.debug('CopilotAuthService initialized', {
      configDir: this.configDir,
      configPath: this.configPath,
    });
  }

  /**
   * Get current authentication status
   */
  async getStatus(): Promise<Result<AuthStatus, AuthError>> {
    try {
      // Check if config file exists
      if (!existsSync(this.configPath)) {
        this.logger.debug('Config file does not exist - not authenticated', {
          configPath: this.configPath,
        });
        return Result.ok({
          authenticated: false,
        });
      }

      // Read and parse config
      const configData = await fs.readFile(this.configPath, 'utf-8');
      const config: CopilotConfig = JSON.parse(configData);

      // Check if there's a logged-in user with token
      const hasToken = config.copilot_tokens && Object.keys(config.copilot_tokens).length > 0;
      const lastUser = config.last_logged_in_user;

      if (hasToken && lastUser) {
        this.logger.debug('User is authenticated', {
          username: lastUser.login,
          host: lastUser.host,
        });
        return Result.ok({
          authenticated: true,
          username: lastUser.login,
          host: lastUser.host,
        });
      }

      this.logger.debug('Config exists but no valid authentication found');
      return Result.ok({
        authenticated: false,
      });
    } catch (error) {
      this.logger.error('Failed to get authentication status', error as Error);
      return Result.fail(
        new AuthError(
          'STATUS_CHECK_FAILED',
          `Failed to check authentication status: ${(error as Error).message}`
        )
      );
    }
  }

  /**
   * Check if user is authenticated
   */
  async isAuthenticated(): Promise<boolean> {
    const statusResult = await this.getStatus();
    return statusResult.isSuccess() && statusResult.getValue().authenticated;
  }

  /**
   * Get stored token for the authenticated user
   */
  async getToken(): Promise<string | null> {
    try {
      if (!existsSync(this.configPath)) {
        return null;
      }

      const configData = await fs.readFile(this.configPath, 'utf-8');
      const config: CopilotConfig = JSON.parse(configData);

      if (!config.copilot_tokens || !config.last_logged_in_user) {
        return null;
      }

      // Get token for the last logged-in user
      const tokenKey = `${config.last_logged_in_user.host}:${config.last_logged_in_user.login}`;
      return config.copilot_tokens[tokenKey] || null;
    } catch (error) {
      this.logger.warn('Failed to get token', {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  /**
   * Start GitHub Copilot login flow
   */
  async login(): Promise<Result<DeviceFlowData, AuthError>> {
    try {
      this.logger.info('Starting GitHub Copilot login flow...');

      // Check if copilot CLI is available
      try {
        await execAsync('which copilot');
      } catch {
        return Result.fail(
          new AuthError(
            'CLI_NOT_FOUND',
            'GitHub Copilot CLI not found. Please install it first: https://github.com/github/copilot-cli'
          )
        );
      }

      // Spawn copilot login command
      // This will output device flow instructions to stdout
      const loginProcess = spawn('copilot', ['login', '--config-dir', this.configDir], {
        stdio: 'inherit', // Pass through stdin/stdout/stderr to user
      });

      // Return immediately with placeholder device flow data
      // The actual flow is handled by the CLI directly with the user
      return new Promise((resolve) => {
        loginProcess.on('error', (error) => {
          this.logger.error('Failed to start login process', error);
          resolve(
            Result.fail(
              new AuthError(
                'LOGIN_FAILED',
                `Failed to start login process: ${error.message}`
              )
            )
          );
        });

        loginProcess.on('exit', (code) => {
          if (code === 0) {
            this.logger.info('Login process completed successfully');
            resolve(
              Result.ok({
                userCode: '', // Not available in this flow
                verificationUri: 'https://github.com/login/device',
                expiresIn: 900, // 15 minutes default
                interval: 5, // 5 seconds default
              })
            );
          } else {
            this.logger.warn('Login process exited with non-zero code', { code });
            resolve(
              Result.fail(
                new AuthError(
                  'LOGIN_FAILED',
                  `Login process exited with code ${code}`
                )
              )
            );
          }
        });
      });
    } catch (error) {
      this.logger.error('Failed to start login', error as Error);
      return Result.fail(
        new AuthError(
          'LOGIN_FAILED',
          `Failed to start login: ${(error as Error).message}`
        )
      );
    }
  }

  /**
   * Logout from GitHub Copilot
   */
  async logout(): Promise<Result<void, AuthError>> {
    try {
      this.logger.info('Logging out from GitHub Copilot...');

      // Check if config file exists
      if (!existsSync(this.configPath)) {
        this.logger.debug('Config file does not exist - already logged out');
        return Result.ok(undefined);
      }

      // Read current config
      const configData = await fs.readFile(this.configPath, 'utf-8');
      const config: CopilotConfig = JSON.parse(configData);

      // Clear authentication data
      config.copilot_tokens = {};
      config.last_logged_in_user = undefined;
      config.logged_in_users = [];

      // Write back to file
      await fs.writeFile(
        this.configPath,
        JSON.stringify(config, null, 2),
        { mode: 0o600 }
      );

      this.logger.info('Successfully logged out');
      return Result.ok(undefined);
    } catch (error) {
      this.logger.error('Failed to logout', error as Error);
      return Result.fail(
        new AuthError(
          'LOGOUT_FAILED',
          `Failed to logout: ${(error as Error).message}`
        )
      );
    }
  }

  /**
   * Ensure user is authenticated, prompting login if needed
   */
  async ensureAuthenticated(timeoutMs: number = 300000): Promise<Result<void, AuthError>> {
    try {
      // Check if already authenticated
      const authenticated = await this.isAuthenticated();
      if (authenticated) {
        this.logger.debug('User is already authenticated');
        return Result.ok(undefined);
      }

      this.logger.info('User is not authenticated - starting login flow...');

      // Display instructions
      console.log('\n🔐 GitHub Copilot Authentication Required\n');
      console.log('Starting device flow...');
      console.log('Please follow the instructions to authenticate with GitHub.\n');

      // Start login flow (this will block until user completes)
      const loginResult = await this.login();
      if (loginResult.isFailure()) {
        return Result.fail(loginResult.getError());
      }

      // Wait for authentication to complete (with timeout)
      const startTime = Date.now();
      const pollInterval = 2000; // Check every 2 seconds

      while (Date.now() - startTime < timeoutMs) {
        // Check if authenticated
        const isAuth = await this.isAuthenticated();
        if (isAuth) {
          console.log('\n✅ Authentication successful!\n');
          this.logger.info('Authentication completed successfully');
          return Result.ok(undefined);
        }

        // Wait before next check
        await new Promise((resolve) => setTimeout(resolve, pollInterval));
      }

      // Timeout reached
      this.logger.warn('Authentication timeout reached');
      return Result.fail(
        new AuthError(
          'AUTH_TIMEOUT',
          'Authentication timed out. Please try again with: openclaw-lite login'
        )
      );
    } catch (error) {
      this.logger.error('Failed to ensure authentication', error as Error);
      return Result.fail(
        new AuthError(
          'AUTH_FAILED',
          `Failed to ensure authentication: ${(error as Error).message}`
        )
      );
    }
  }
}
