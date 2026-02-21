import { PluginError } from '../../core/errors/PluginError.js';
import { Result } from '../../core/types/Result.js';

/**
 * Event emitted when a plugin file changes
 */
export interface PluginChangeEvent {
  /** Type of change: 'add' | 'change' | 'unlink' */
  type: 'add' | 'change' | 'unlink';
  
  /** Path to the changed file */
  path: string;
  
  /** Plugin ID (if known) */
  pluginId?: string;
  
  /** Timestamp of the change */
  timestamp: Date;
}

/**
 * Plugin file system watcher
 * 
 * Watches skill directories for changes to plugin files and emits events
 * when changes are detected. Supports debouncing to handle rapid changes.
 */
export interface IPluginWatcher {
  /**
   * Start watching directories
   * 
   * @param directories - Directories to watch
   * @returns Success or error
   */
  start(directories: string[]): Promise<Result<void, PluginError>>;
  
  /**
   * Stop watching all directories
   */
  stop(): Promise<Result<void, PluginError>>;
  
  /**
   * Check if watcher is currently active
   */
  isWatching(): boolean;
  
  /**
   * Register a callback for plugin changes
   * 
   * @param callback - Function to call when plugin changes
   */
  onChange(callback: (event: PluginChangeEvent) => void): void;
  
  /**
   * Get list of currently watched directories
   */
  getWatchedDirectories(): string[];
}
