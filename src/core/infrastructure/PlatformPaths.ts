import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs/promises';
import { IPlatformPaths } from '../interfaces/IPlatformPaths';

/**
 * Platform-specific paths implementation
 * 
 * Provides consistent access to configuration, data, and plugin directories
 * across different operating systems (Linux, Windows, macOS).
 * 
 * This is a basic Phase 0 implementation. Phase 1 will enhance with:
 * - Windows AppData support
 * - XDG Base Directory support on Linux
 * - Template variable expansion
 * - Custom base directory configuration
 * 
 * @example
 * ```typescript
 * const paths = new PlatformPaths();
 * await paths.ensureDirectories();
 * 
 * const configFile = path.join(paths.getConfigDir(), 'config.json');
 * const traceFile = path.join(paths.getTracesDir(), 'traces.jsonl');
 * ```
 */
export class PlatformPaths implements IPlatformPaths {
  private readonly homeDir: string;
  private readonly configDir: string;

  /**
   * Create a new PlatformPaths instance
   * 
   * @param customHomeDir - Optional custom home directory (for testing)
   */
  constructor(customHomeDir?: string) {
    this.homeDir = customHomeDir || os.homedir();
    this.configDir = path.join(this.homeDir, '.openclaw-lite');
  }

  /**
   * Get the configuration directory path
   * 
   * Phase 0: ~/.openclaw-lite
   * Phase 1: Windows: %APPDATA%/openclaw-lite, Linux: ~/.config/openclaw-lite
   */
  getConfigDir(): string {
    return this.configDir;
  }

  /**
   * Get the data directory path
   * 
   * Used for databases, caches, and other runtime data.
   */
  getDataDir(): string {
    return path.join(this.configDir, 'data');
  }

  /**
   * Get the skills/plugins directory path
   * 
   * Where user-installed plugins and skills are stored.
   */
  getSkillsDir(): string {
    return path.join(this.configDir, 'skills');
  }

  /**
   * Get the traces directory path
   * 
   * Where OpenTelemetry traces are written (JSONL files).
   */
  getTracesDir(): string {
    return path.join(this.configDir, 'traces');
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
      this.getSkillsDir(),
      this.getTracesDir(),
    ];

    for (const dir of directories) {
      await fs.mkdir(dir, { recursive: true });
    }
  }
}
