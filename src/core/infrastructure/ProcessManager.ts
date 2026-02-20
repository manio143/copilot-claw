import { spawn, ChildProcess } from 'child_process';
import { IProcessManager, SpawnOptions } from '../interfaces/IProcessManager';
import { IPlatform } from '../interfaces/IPlatform';

/**
 * Cross-platform process manager implementation
 * 
 * Handles process spawning, lifecycle management, and graceful shutdown
 * with platform-specific behavior for Windows and Unix systems.
 * 
 * @example
 * ```typescript
 * const platform = new Platform();
 * const processManager = new ProcessManager(platform);
 * 
 * // Spawn a process
 * const child = processManager.spawn('node', ['--version']);
 * 
 * // Kill gracefully
 * await processManager.killGracefully(child.pid!, 5000);
 * ```
 */
export class ProcessManager implements IProcessManager {
  /**
   * Create a new ProcessManager instance
   * 
   * @param platform - Platform detection instance
   */
  constructor(private readonly platform: IPlatform) {}

  /**
   * Spawn a child process with platform-appropriate options
   * 
   * Automatically sets platform-specific defaults:
   * - Windows: shell=true, windowsHide=true
   * - Unix: shell=false (unless explicitly set)
   * 
   * @param command - Command to execute
   * @param args - Command arguments
   * @param options - Spawn options
   * @returns ChildProcess instance
   * @throws Error if spawn fails
   */
  spawn(command: string, args: string[] = [], options: SpawnOptions = {}): ChildProcess {
    try {
      // Platform-specific defaults
      const spawnOptions: SpawnOptions = {
        stdio: 'pipe',
        windowsHide: true,
        ...options,
      };

      // On Windows, use shell by default for .bat, .cmd, etc.
      if (this.platform.isWindows() && options.shell === undefined) {
        spawnOptions.shell = true;
      }

      const child = spawn(command, args, spawnOptions);

      return child;
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Process spawn failed: ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Kill a process by PID (force kill)
   * 
   * On Windows: Uses taskkill /F /T (force + kill tree)
   * On Unix: Sends SIGKILL
   * 
   * @param pid - Process ID
   * @returns Promise that resolves when kill command completes
   * @throws Error if kill fails
   */
  async kill(pid: number): Promise<void> {
    if (!this.isValidPid(pid)) {
      throw new Error(`Invalid PID: ${pid}`);
    }

    try {
      if (this.platform.isWindows()) {
        // Windows: Use taskkill to force kill process tree
        await this.execTaskKill(pid, true);
      } else {
        // Unix: Send SIGKILL
        process.kill(pid, 'SIGKILL');
      }
    } catch (error) {
      // If process doesn't exist (ESRCH), that's okay - already dead
      if (error instanceof Error && error.message.includes('ESRCH')) {
        return;
      }
      
      if (error instanceof Error) {
        throw new Error(`Failed to kill process ${pid}: ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Kill a process gracefully with fallback to force kill
   * 
   * Strategy:
   * 1. Try SIGTERM (or taskkill without /F on Windows)
   * 2. Wait for process to exit or timeout
   * 3. If timeout, use SIGKILL (or taskkill /F)
   * 
   * @param pid - Process ID
   * @param timeoutMs - Timeout before force kill (default: 5000ms)
   * @returns Promise that resolves when process exits
   * @throws Error if process doesn't exist or kill fails
   */
  async killGracefully(pid: number, timeoutMs: number = 5000): Promise<void> {
    if (!this.isValidPid(pid)) {
      throw new Error(`Invalid PID: ${pid}`);
    }

    try {
      // Step 1: Try graceful shutdown
      if (this.platform.isWindows()) {
        // Windows: taskkill without /F (sends WM_CLOSE)
        try {
          await this.execTaskKill(pid, false);
        } catch (error) {
          // Process might not exist, that's okay
          if (!this.processExists(pid)) {
            return;
          }
        }
      } else {
        // Unix: Send SIGTERM
        try {
          process.kill(pid, 'SIGTERM');
        } catch (error) {
          // Process might not exist, that's okay
          if (!this.processExists(pid)) {
            return;
          }
          throw error;
        }
      }

      // Step 2: Wait for process to exit
      const exited = await this.waitForExit(pid, timeoutMs);

      // Step 3: Force kill if still running
      if (!exited && this.processExists(pid)) {
        await this.kill(pid);
      }
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Failed to kill process ${pid} gracefully: ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Get the platform-specific shell executable
   * 
   * @returns Shell path/name
   */
  getShell(): string {
    return this.platform.getShell();
  }

  /**
   * Execute taskkill command on Windows
   * 
   * @param pid - Process ID
   * @param force - Whether to use /F flag (force)
   * @returns Promise that resolves when taskkill completes
   */
  private async execTaskKill(pid: number, force: boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      const args = ['/PID', pid.toString(), '/T']; // /T kills process tree
      if (force) {
        args.push('/F'); // /F forces termination
      }

      const child = spawn('taskkill', args, {
        stdio: 'ignore',
        windowsHide: true,
      });

      child.on('exit', (code) => {
        if (code === 0 || code === 128) {
          // 128 = process not found (already exited)
          resolve();
        } else {
          reject(new Error(`taskkill exited with code ${code}`));
        }
      });

      child.on('error', (error) => {
        reject(error);
      });
    });
  }

  /**
   * Wait for a process to exit
   * 
   * @param pid - Process ID
   * @param timeoutMs - Maximum time to wait
   * @returns Promise that resolves to true if process exited, false if timeout
   */
  private async waitForExit(pid: number, timeoutMs: number): Promise<boolean> {
    const startTime = Date.now();

    while (Date.now() - startTime < timeoutMs) {
      if (!this.processExists(pid)) {
        return true;
      }

      // Poll every 100ms
      await this.sleep(100);
    }

    return false;
  }

  /**
   * Check if a process exists
   * 
   * @param pid - Process ID
   * @returns true if process exists, false otherwise
   */
  private processExists(pid: number): boolean {
    try {
      // Sending signal 0 checks if process exists without actually sending a signal
      process.kill(pid, 0);
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Check if PID is valid
   * 
   * @param pid - Process ID
   * @returns true if valid, false otherwise
   */
  private isValidPid(pid: number): boolean {
    return Number.isInteger(pid) && pid > 0;
  }

  /**
   * Sleep for a specified duration
   * 
   * @param ms - Milliseconds to sleep
   * @returns Promise that resolves after timeout
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
