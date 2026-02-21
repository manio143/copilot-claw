/**
 * Copilot authentication service interface
 * 
 * Manages GitHub Copilot authentication using OAuth device flow.
 * Authentication is handled via the GitHub Copilot CLI which stores
 * credentials in ~/.copilot/config.json
 */

import { Result } from '../../../core/types/Result.js';

/**
 * Device flow data returned when starting authentication
 */
export interface DeviceFlowData {
  /**
   * User code to enter on GitHub (8-character code)
   */
  userCode: string;

  /**
   * URL where user should enter the code
   */
  verificationUri: string;

  /**
   * Time in seconds until the code expires
   */
  expiresIn: number;

  /**
   * Polling interval in seconds
   */
  interval: number;
}

/**
 * Authentication status information
 */
export interface AuthStatus {
  /**
   * Whether user is authenticated
   */
  authenticated: boolean;

  /**
   * GitHub username (if authenticated)
   */
  username?: string;

  /**
   * GitHub host URL
   */
  host?: string;
}

/**
 * Error during authentication operations
 */
export class AuthError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Copilot authentication service interface
 * 
 * Provides authentication management for GitHub Copilot.
 * Uses the GitHub Copilot CLI's built-in OAuth device flow.
 * 
 * @example
 * ```typescript
 * const authService = container.resolve<ICopilotAuthService>(Tokens.ICopilotAuthService);
 * 
 * // Check authentication status
 * const statusResult = await authService.getStatus();
 * if (statusResult.isSuccess() && !statusResult.getValue().authenticated) {
 *   // Start device flow
 *   const flowResult = await authService.login();
 *   if (flowResult.isSuccess()) {
 *     const flow = flowResult.getValue();
 *     console.log(`Visit: ${flow.verificationUri}`);
 *     console.log(`Code: ${flow.userCode}`);
 *   }
 * }
 * ```
 */
export interface ICopilotAuthService {
  /**
   * Get current authentication status
   * 
   * Checks if the user is authenticated by verifying credentials
   * in ~/.copilot/config.json
   * 
   * @returns Result containing authentication status
   */
  getStatus(): Promise<Result<AuthStatus, AuthError>>;

  /**
   * Check if user is authenticated
   * 
   * Convenience method that returns a boolean.
   * Equivalent to: getStatus().then(r => r.isSuccess() && r.getValue().authenticated)
   * 
   * @returns true if authenticated, false otherwise
   */
  isAuthenticated(): Promise<boolean>;

  /**
   * Start GitHub Copilot login flow
   * 
   * Initiates OAuth device flow by spawning `copilot login` command.
   * This is non-blocking - the command continues in the background.
   * 
   * The flow will prompt the user with:
   * 1. A verification URL (e.g., https://github.com/login/device)
   * 2. An 8-character user code
   * 3. Instructions to complete authentication in their browser
   * 
   * After the user completes the flow, credentials are stored in
   * ~/.copilot/config.json
   * 
   * @returns Result containing device flow data on success
   */
  login(): Promise<Result<DeviceFlowData, AuthError>>;

  /**
   * Logout from GitHub Copilot
   * 
   * Removes stored credentials from ~/.copilot/config.json
   * 
   * @returns Result indicating success or failure
   */
  logout(): Promise<Result<void, AuthError>>;

  /**
   * Get stored token for the authenticated user
   * 
   * Reads the token from ~/.copilot/config.json
   * 
   * @returns Token string if authenticated, null otherwise
   */
  getToken(): Promise<string | null>;

  /**
   * Ensure user is authenticated, prompting login if needed
   * 
   * Convenience method that:
   * 1. Checks if authenticated
   * 2. If not, starts login flow and displays instructions
   * 3. Waits for authentication to complete (with timeout)
   * 
   * This is useful for CLI tools that need to ensure authentication
   * before proceeding.
   * 
   * @param timeoutMs - Maximum time to wait for user to complete login (default: 5 minutes)
   * @returns Result indicating success or failure
   */
  ensureAuthenticated(timeoutMs?: number): Promise<Result<void, AuthError>>;
}
