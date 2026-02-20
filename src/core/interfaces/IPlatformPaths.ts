/**
 * Platform paths interface for cross-platform file system access
 * 
 * Abstracts platform-specific directory paths (Windows vs Linux).
 * Provides consistent access to configuration, data, and plugin directories.
 * 
 * @example
 * ```typescript
 * const paths = new PlatformPaths();
 * await paths.ensureDirectories();
 * const configFile = path.join(paths.getConfigDir(), 'config.json');
 * ```
 */
export interface IPlatformPaths {
  /**
   * Get the configuration directory path
   * 
   * @returns Absolute path to config directory
   * @example
   * - Linux: ~/.openclaw-lite
   * - Windows: %APPDATA%/openclaw-lite
   */
  getConfigDir(): string;

  /**
   * Get the data directory path
   * 
   * @returns Absolute path to data directory
   * @example
   * - Linux: ~/.openclaw-lite/data
   * - Windows: %APPDATA%/openclaw-lite/data
   */
  getDataDir(): string;

  /**
   * Get the skills/plugins directory path
   * 
   * @returns Absolute path to skills directory
   * @example
   * - Linux: ~/.openclaw-lite/skills
   * - Windows: %APPDATA%/openclaw-lite/skills
   */
  getSkillsDir(): string;

  /**
   * Get the traces directory path
   * 
   * @returns Absolute path to traces directory
   * @example
   * - Linux: ~/.openclaw-lite/traces
   * - Windows: %APPDATA%/openclaw-lite/traces
   */
  getTracesDir(): string;

  /**
   * Ensure all required directories exist
   * 
   * Creates directories if they don't exist (recursive mkdir).
   * 
   * @throws {Error} If directory creation fails
   */
  ensureDirectories(): Promise<void>;
}
