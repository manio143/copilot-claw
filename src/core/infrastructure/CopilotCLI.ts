import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { ICopilotCLI } from '../interfaces/ICopilotCLI.js';
import { IPlatform } from '../interfaces/IPlatform.js';

/**
 * Copilot CLI discovery implementation
 * 
 * Locates and verifies the GitHub Copilot CLI installation across
 * different platforms with intelligent search strategies.
 * 
 * @example
 * ```typescript
 * const platform = new Platform();
 * const copilotCLI = new CopilotCLI(platform);
 * 
 * const cliPath = copilotCLI.findCLI();
 * const status = await copilotCLI.verify();
 * ```
 */
export class CopilotCLI implements ICopilotCLI {
  private cachedPath: string | null = null;

  /**
   * Create a new CopilotCLI instance
   * 
   * @param platform - Platform detection instance
   */
  constructor(private readonly platform: IPlatform) {}

  /**
   * Find the Copilot CLI binary
   * 
   * Search strategy:
   * 1. Check cache from previous search
   * 2. Check PATH environment variable
   * 3. Check common installation locations
   * 
   * @returns Path to copilot-cli binary
   * @throws Error if CLI not found
   */
  findCLI(): string {
    // Return cached path if available
    if (this.cachedPath && fs.existsSync(this.cachedPath)) {
      return this.cachedPath;
    }

    // Try PATH first
    const pathResult = this.findInPath();
    if (pathResult) {
      this.cachedPath = pathResult;
      return pathResult;
    }

    // Try common locations
    const commonResult = this.findInCommonLocations();
    if (commonResult) {
      this.cachedPath = commonResult;
      return commonResult;
    }

    throw new Error(
      'Copilot CLI not found. Please install it from: ' +
      'https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli'
    );
  }

  /**
   * Verify Copilot CLI installation and authentication
   * 
   * @returns Installation status
   * @throws Error if CLI not found or not executable
   */
  async verify(): Promise<{
    version: string;
    authenticated: boolean;
    path: string;
  }> {
    const cliPath = this.findCLI();

    try {
      // Check version
      const versionOutput = execSync(`"${cliPath}" --version`, {
        encoding: 'utf-8',
        timeout: 5000,
        windowsHide: true,
      });
      const version = versionOutput.trim();

      // Check authentication status
      let authenticated = false;
      try {
        execSync(`"${cliPath}" auth status`, {
          encoding: 'utf-8',
          timeout: 5000,
          windowsHide: true,
        });
        authenticated = true;
      } catch {
        // Not authenticated or command failed
        authenticated = false;
      }

      return {
        version,
        authenticated,
        path: cliPath,
      };
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Failed to verify Copilot CLI: ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Get the platform-specific binary name
   * 
   * @returns Binary name with platform-specific extension
   */
  getBinaryName(): string {
    return this.platform.isWindows() ? 'copilot-cli.exe' : 'copilot-cli';
  }

  /**
   * Search for CLI in PATH environment variable
   * 
   * @returns Path to CLI or null if not found
   */
  private findInPath(): string | null {
    const pathEnv = process.env.PATH || '';
    const separator = this.platform.getPathSeparator();
    const paths = pathEnv.split(separator);
    const binaryName = this.getBinaryName();

    for (const dir of paths) {
      if (!dir) continue;

      const fullPath = path.join(dir, binaryName);
      if (this.isExecutable(fullPath)) {
        return fullPath;
      }
    }

    return null;
  }

  /**
   * Search for CLI in common installation locations
   * 
   * @returns Path to CLI or null if not found
   */
  private findInCommonLocations(): string | null {
    const searchPaths = this.getCommonLocations();
    const binaryName = this.getBinaryName();

    for (const searchPath of searchPaths) {
      const fullPath = path.join(searchPath, binaryName);
      if (this.isExecutable(fullPath)) {
        return fullPath;
      }
    }

    return null;
  }

  /**
   * Get platform-specific common installation locations
   * 
   * @returns Array of directory paths to search
   */
  private getCommonLocations(): string[] {
    if (this.platform.isWindows()) {
      return [
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'GitHub Copilot CLI'),
        path.join(process.env.PROGRAMFILES || '', 'GitHub Copilot CLI'),
        path.join(process.env['PROGRAMFILES(X86)'] || '', 'GitHub Copilot CLI'),
        path.join(process.env.USERPROFILE || '', 'AppData', 'Local', 'Programs', 'GitHub Copilot CLI'),
      ].filter(p => p); // Filter out empty paths
    } else if (this.platform.isMac()) {
      return [
        '/usr/local/bin',
        '/opt/homebrew/bin',
        '/usr/bin',
        path.join(process.env.HOME || '', '.local', 'bin'),
        path.join(process.env.HOME || '', 'bin'),
      ].filter(p => p);
    } else {
      // Linux
      return [
        '/usr/local/bin',
        '/usr/bin',
        path.join(process.env.HOME || '', '.local', 'bin'),
        path.join(process.env.HOME || '', 'bin'),
      ].filter(p => p);
    }
  }

  /**
   * Check if a file exists and is executable
   * 
   * @param filePath - Path to file
   * @returns true if file exists and is executable
   */
  private isExecutable(filePath: string): boolean {
    try {
      fs.accessSync(filePath, fs.constants.F_OK);
      
      // On Unix, check execute permission
      if (!this.platform.isWindows()) {
        fs.accessSync(filePath, fs.constants.X_OK);
      }
      
      return true;
    } catch {
      return false;
    }
  }
}
