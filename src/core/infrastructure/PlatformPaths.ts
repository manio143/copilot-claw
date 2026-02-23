import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs/promises';
import { IPlatformPaths } from '../interfaces/IPlatformPaths.js';
import { IPlatform } from '../interfaces/IPlatform.js';

/**
 * Platform-specific paths implementation
 * 
 * Provides consistent access to configuration, data, and plugin directories
 * across different operating systems (Linux, Windows, macOS).
 * 
 * Phase 1 implementation with full cross-platform support:
 * - Windows: Uses %APPDATA%, %LOCALAPPDATA%, %USERPROFILE%
 * - Linux: Uses XDG Base Directory spec (~/.config, ~/.local/share)
 * - macOS: Uses standard macOS directories
 * 
 * @example
 * ```typescript
 * const platform = new Platform();
 * const paths = new PlatformPaths(platform);
 * await paths.ensureDirectories();
 * 
 * const configFile = path.join(paths.getConfigDir(), 'config.json');
 * const traceFile = path.join(paths.getTracesDir(), 'traces.jsonl');
 * ```
 */
export class PlatformPaths implements IPlatformPaths {
  private readonly homeDir: string;
  private readonly platform: IPlatform;

  /**
   * Create a new PlatformPaths instance
   * 
   * @param platform - Platform detection instance
   * @param customHomeDir - Optional custom home directory (for testing)
   */
  constructor(platform: IPlatform, customHomeDir?: string) {
    this.platform = platform;
    this.homeDir = customHomeDir || os.homedir();
  }

  /**
   * Get the configuration directory path
   * 
   * - Windows: %APPDATA%/openclaw-lite
   * - Linux: ~/.config/openclaw-lite
   * - macOS: ~/Library/Application Support/openclaw-lite
   */
  getConfigDir(): string {
    if (this.platform.isWindows()) {
      return path.join(process.env.APPDATA || this.homeDir, 'openclaw-lite');
    } else if (this.platform.isMac()) {
      return path.join(this.homeDir, 'Library', 'Application Support', 'openclaw-lite');
    } else {
      // Linux - XDG Base Directory
      return path.join(this.homeDir, '.config', 'openclaw-lite');
    }
  }

  /**
   * Get the data directory path
   * 
   * Used for databases, caches, and other runtime data.
   * 
   * - Windows: %LOCALAPPDATA%/openclaw-lite
   * - Linux: ~/.local/share/openclaw-lite
   * - macOS: ~/Library/Application Support/openclaw-lite
   */
  getDataDir(): string {
    if (this.platform.isWindows()) {
      return path.join(process.env.LOCALAPPDATA || this.homeDir, 'openclaw-lite');
    } else if (this.platform.isMac()) {
      return path.join(this.homeDir, 'Library', 'Application Support', 'openclaw-lite');
    } else {
      // Linux - XDG Base Directory
      return path.join(this.homeDir, '.local', 'share', 'openclaw-lite');
    }
  }

  /**
   * Get the workspace directory path
   * 
   * Default user workspace for agent operations.
   * 
   * - Windows: %USERPROFILE%/Documents/workspace
   * - Linux: ~/workspace
   * - macOS: ~/workspace
   */
  getWorkspaceDir(): string {
    if (this.platform.isWindows()) {
      return path.join(this.homeDir, 'Documents', 'workspace');
    } else {
      return path.join(this.homeDir, 'workspace');
    }
  }

  /**
   * Get the skills/plugins directory path
   * 
   * Where user-installed plugins and skills are stored.
   */
  getSkillsDir(): string {
    return path.join(this.getDataDir(), 'skills');
  }

  /**
   * Get the temporary files directory path
   * 
   * - Windows: %TEMP%/openclaw-lite
   * - Linux: ~/.cache/openclaw-lite
   * - macOS: ~/Library/Caches/openclaw-lite
   */
  getTempDir(): string {
    if (this.platform.isWindows()) {
      return path.join(process.env.TEMP || path.join(this.homeDir, 'AppData', 'Local', 'Temp'), 'openclaw-lite');
    } else if (this.platform.isMac()) {
      return path.join(this.homeDir, 'Library', 'Caches', 'openclaw-lite');
    } else {
      // Linux - XDG Base Directory
      return path.join(this.homeDir, '.cache', 'openclaw-lite');
    }
  }

  /**
   * Get the logs directory path
   * 
   * Where application logs are written.
   */
  getLogsDir(): string {
    return path.join(this.getDataDir(), 'logs');
  }

  /**
   * Get the traces directory path
   * 
   * Where OpenTelemetry traces are written (JSONL files).
   */
  getTracesDir(): string {
    return path.join(this.getDataDir(), 'traces');
  }

  /**
   * Get the sessions directory path
   * 
   * Per-session directories with spans, logs, and metadata.
   */
  getSessionsDir(): string {
    return path.join(this.getDataDir(), 'sessions');
  }

  /**
   * Ensure all required directories exist
   * 
   * Creates directories recursively if they don't exist. Safe to call
   * multiple times (idempotent).
   * 
   * @throws {Error} If directory creation fails due to permissions or other I/O errors
   */
  async ensureDirectories(): Promise<void> {
    const directories = [
      this.getConfigDir(),
      this.getDataDir(),
      this.getWorkspaceDir(),
      this.getSkillsDir(),
      this.getTempDir(),
      this.getLogsDir(),
      this.getTracesDir(),
      this.getSessionsDir(),
    ];

    for (const dir of directories) {
      await fs.mkdir(dir, { recursive: true });
    }
  }
}
