import chokidar, { FSWatcher } from 'chokidar';
import { PluginError } from '../../core/errors/PluginError.js';
import { Result } from '../../core/types/Result.js';
import { IPluginWatcher, PluginChangeEvent } from '../domain/IPluginWatcher.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import * as path from 'path';

/**
 * Plugin file system watcher using chokidar
 * 
 * Watches skill directories for changes to:
 * - skill.json (manifest changes)
 * - SKILL.md (instruction changes)
 * - *.ts, *.js (script changes)
 * 
 * Emits events when changes are detected, with debouncing to handle
 * rapid changes (e.g., editor save + format).
 */
export class PluginWatcher implements IPluginWatcher {
  private watcher: FSWatcher | null = null;
  private watchedDirectories: string[] = [];
  private changeCallbacks: Array<(event: PluginChangeEvent) => void> = [];
  private debounceTimers: Map<string, NodeJS.Timeout> = new Map();
  private readonly debounceMs = 500;
  
  constructor(
    private readonly logger: ILogger,
    private readonly tracer: ITracer
  ) {}
  
  async start(directories: string[]): Promise<Result<void, PluginError>> {
    return await this.tracer.span('PluginWatcher.start', async (span) => {
      try {
        span.setAttribute('watcher.directories.count', directories.length);
        span.setAttribute('watcher.directories', JSON.stringify(directories));
        
        if (this.watcher) {
          span.addEvent('watcher.already.started');
          this.logger.warn('PluginWatcher already started');
          return Result.ok(undefined);
        }
        
        // Create chokidar watcher
        this.watcher = chokidar.watch(directories, {
          ignored: [
            /(^|[\/\\])\../, // Ignore dotfiles
            /node_modules/,
            /dist/,
            /coverage/,
            /.git/
          ],
          persistent: true,
          ignoreInitial: true, // Don't emit events for existing files
          awaitWriteFinish: {
            stabilityThreshold: 100,
            pollInterval: 100
          }
        });
        
        this.watchedDirectories = [...directories];
        
        // Register event handlers
        this.watcher
          .on('add', (filePath) => this.handleFileChange('add', filePath))
          .on('change', (filePath) => this.handleFileChange('change', filePath))
          .on('unlink', (filePath) => this.handleFileChange('unlink', filePath))
          .on('error', (error) => this.handleError(error));
        
        // Wait for watcher to be ready
        await new Promise<void>((resolve) => {
          this.watcher!.on('ready', () => {
            this.logger.info('PluginWatcher ready', {
              directories: directories.length
            });
            span.addEvent('watcher.ready', {
              'watcher.directories.count': directories.length
            });
            resolve();
          });
        });
        
        span.setStatus('ok');
        return Result.ok(undefined);
        
      } catch (error: any) {
        span.setStatus('error', error.message);
        
        return Result.fail(
          new PluginError(
            'PLUGIN_WATCHER_START_FAILED',
            `Failed to start plugin watcher: ${error.message}`
          )
        );
      }
    });
  }
  
  async stop(): Promise<Result<void, PluginError>> {
    return await this.tracer.span('PluginWatcher.stop', async (span) => {
      try {
        if (!this.watcher) {
          span.addEvent('watcher.not.started');
          return Result.ok(undefined);
        }
        
        // Clear all debounce timers
        for (const timer of this.debounceTimers.values()) {
          clearTimeout(timer);
        }
        this.debounceTimers.clear();
        
        // Close watcher
        await this.watcher.close();
        this.watcher = null;
        this.watchedDirectories = [];
        
        this.logger.info('PluginWatcher stopped');
        span.addEvent('watcher.stopped');
        span.setStatus('ok');
        
        return Result.ok(undefined);
        
      } catch (error: any) {
        span.setStatus('error', error.message);
        
        return Result.fail(
          new PluginError(
            'PLUGIN_WATCHER_STOP_FAILED',
            `Failed to stop plugin watcher: ${error.message}`
          )
        );
      }
    });
  }
  
  isWatching(): boolean {
    return this.watcher !== null;
  }
  
  onChange(callback: (event: PluginChangeEvent) => void): void {
    this.changeCallbacks.push(callback);
    this.logger.debug('PluginWatcher callback registered', {
      totalCallbacks: this.changeCallbacks.length
    });
  }
  
  getWatchedDirectories(): string[] {
    return [...this.watchedDirectories];
  }
  
  /**
   * Handle file change event with debouncing
   */
  private handleFileChange(
    type: 'add' | 'change' | 'unlink',
    filePath: string
  ): void {
    try {
      // Only watch plugin-relevant files
      const fileName = path.basename(filePath);
      const isRelevant = 
        fileName === 'skill.json' ||
        fileName === 'SKILL.md' ||
        fileName.endsWith('.ts') ||
        fileName.endsWith('.js');
      
      if (!isRelevant) {
        this.logger.debug('Ignoring non-plugin file', { path: filePath });
        return;
      }
      
      // Debounce rapid changes
      const existingTimer = this.debounceTimers.get(filePath);
      if (existingTimer) {
        clearTimeout(existingTimer);
        this.logger.debug('Debouncing file change', { path: filePath });
      }
      
      const timer = setTimeout(() => {
        try {
          this.debounceTimers.delete(filePath);
          this.emitChange(type, filePath);
        } catch (error: any) {
          this.logger.error('Error emitting change event', error, {
            path: filePath,
            type
          });
        }
      }, this.debounceMs);
      
      this.debounceTimers.set(filePath, timer);
      
    } catch (error: any) {
      this.logger.error('Error handling file change', error, {
        path: filePath,
        type
      });
    }
  }
  
  /**
   * Emit change event to all registered callbacks
   */
  private emitChange(
    type: 'add' | 'change' | 'unlink',
    filePath: string
  ): void {
    try {
      const event: PluginChangeEvent = {
        type,
        path: filePath,
        timestamp: new Date()
      };
      
      this.logger.info(`Plugin file ${type}: ${filePath}`, {
        type,
        path: filePath
      });
      
      // Notify all callbacks (continue even if one fails)
      for (const callback of this.changeCallbacks) {
        try {
          callback(event);
        } catch (error: any) {
          this.logger.error('Error in plugin change callback', error instanceof Error ? error : undefined, {
            path: filePath
          });
          // Continue to next callback
        }
      }
    } catch (error: any) {
      this.logger.error('Error emitting change', error instanceof Error ? error : undefined, {
        path: filePath,
        type
      });
    }
  }
  
  /**
   * Handle watcher error
   */
  private handleError(error: Error): void {
    this.logger.error('PluginWatcher error', error);
  }
}
