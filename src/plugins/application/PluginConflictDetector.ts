import { Plugin } from '../domain/entities/Plugin.js';
import { Result } from '../../core/types/Result.js';
import { PluginError } from '../../core/errors/PluginError.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';

/**
 * Plugin conflict types
 */
export type PluginConflictType = 'duplicate_name' | 'duplicate_id' | 'tool_collision';

/**
 * Plugin conflict information
 */
export interface PluginConflict {
  /** Type of conflict */
  type: PluginConflictType;

  /** Plugin IDs involved in the conflict */
  plugins: string[];

  /** Conflicting value (name, ID, or tool name) */
  conflictingValue: string;

  /** Suggested resolution (optional) */
  resolution?: string;
}

/**
 * Plugin conflict detector interface
 */
export interface IPluginConflictDetector {
  /**
   * Detect conflicts between plugins
   * 
   * @param plugins - Array of plugins to check for conflicts
   * @returns Promise resolving to Result containing array of conflicts (empty if no conflicts)
   */
  detectConflicts(plugins: Plugin[]): Promise<Result<PluginConflict[], PluginError>>;
}

/**
 * Plugin conflict detector implementation
 * 
 * Detects duplicate names, IDs, and tool name collisions between plugins.
 * Provides resolution suggestions for conflicts.
 * 
 * @example
 * ```typescript
 * const detector = new PluginConflictDetector(logger, tracer);
 * const result = await detector.detectConflicts(plugins);
 * 
 * if (result.isSuccess()) {
 *   const conflicts = result.getValue();
 *   if (conflicts.length > 0) {
 *     console.log(`Found ${conflicts.length} conflicts`);
 *   }
 * }
 * ```
 */
export class PluginConflictDetector implements IPluginConflictDetector {
  constructor(
    private readonly logger: ILogger,
    private readonly tracer: ITracer
  ) {}

  /**
   * Detect conflicts between plugins
   * 
   * @param plugins - Array of plugins to check for conflicts
   * @returns Promise resolving to Result containing array of conflicts (empty if no conflicts)
   */
  async detectConflicts(plugins: Plugin[]): Promise<Result<PluginConflict[], PluginError>> {
    return await this.tracer.span('PluginConflictDetector.detectConflicts', async (span) => {
      span.setAttribute('plugin.conflicts.checked', plugins.length);

      try {
        this.logger.debug('Detecting plugin conflicts', { pluginCount: plugins.length });

        const conflicts: PluginConflict[] = [];

        // 1. Detect duplicate names
        const nameConflicts = this.detectDuplicateNames(plugins);
        conflicts.push(...nameConflicts);

        // 2. Detect duplicate IDs
        const idConflicts = this.detectDuplicateIds(plugins);
        conflicts.push(...idConflicts);

        // 3. Detect tool name collisions
        const toolConflicts = this.detectToolCollisions(plugins);
        conflicts.push(...toolConflicts);

        span.setAttribute('plugin.conflicts.found', conflicts.length);
        span.setAttribute('plugin.conflicts.duplicate_names', nameConflicts.length);
        span.setAttribute('plugin.conflicts.duplicate_ids', idConflicts.length);
        span.setAttribute('plugin.conflicts.tool_collisions', toolConflicts.length);

        if (conflicts.length > 0) {
          span.addEvent('plugin.conflicts.detected', {
            conflictCount: conflicts.length,
            types: conflicts.map(c => c.type).join(', ')
          });

          this.logger.warn('Plugin conflicts detected', {
            conflictCount: conflicts.length,
            conflicts: conflicts.map(c => ({
              type: c.type,
              value: c.conflictingValue,
              plugins: c.plugins,
            })),
          });
        } else {
          this.logger.debug('No plugin conflicts detected');
        }

        span.setStatus('ok');
        return Result.ok(conflicts);
      } catch (error) {
        const err = error as Error;
        span.setAttribute('plugin.conflicts.error', err.message);
        span.setStatus('error', err.message);

        this.logger.error('Failed to detect plugin conflicts', err);

        return Result.fail(
          new PluginError(
            'CONFLICT_DETECTION_FAILED',
            `Failed to detect plugin conflicts: ${err.message}`,
            { error: err.message }
          )
        );
      }
    });
  }

  /**
   * Detect duplicate plugin names
   */
  private detectDuplicateNames(plugins: Plugin[]): PluginConflict[] {
    const conflicts: PluginConflict[] = [];
    const nameMap = new Map<string, Plugin[]>();

    // Group plugins by name
    for (const plugin of plugins) {
      const name = plugin.name.toLowerCase(); // Case-insensitive
      const existing = nameMap.get(name) || [];
      existing.push(plugin);
      nameMap.set(name, existing);
    }

    // Find duplicates
    for (const [name, pluginGroup] of nameMap.entries()) {
      if (pluginGroup.length > 1) {
        conflicts.push({
          type: 'duplicate_name',
          plugins: pluginGroup.map(p => p.id.value),
          conflictingValue: name,
          resolution: `Rename one of the plugins or use plugin IDs to disambiguate: ${pluginGroup
            .map(p => `${p.name}@${p.version} (${p.id.value})`)
            .join(', ')}`,
        });
      }
    }

    return conflicts;
  }

  /**
   * Detect duplicate plugin IDs
   */
  private detectDuplicateIds(plugins: Plugin[]): PluginConflict[] {
    const conflicts: PluginConflict[] = [];
    const idMap = new Map<string, Plugin[]>();

    // Group plugins by ID
    for (const plugin of plugins) {
      const id = plugin.id.value;
      const existing = idMap.get(id) || [];
      existing.push(plugin);
      idMap.set(id, existing);
    }

    // Find duplicates
    for (const [id, pluginGroup] of idMap.entries()) {
      if (pluginGroup.length > 1) {
        conflicts.push({
          type: 'duplicate_id',
          plugins: pluginGroup.map(p => p.id.value),
          conflictingValue: id,
          resolution: `Plugin ID must be unique. Found duplicate: ${id}. Check plugin paths: ${pluginGroup
            .map(p => p.path)
            .join(', ')}`,
        });
      }
    }

    return conflicts;
  }

  /**
   * Detect tool name collisions
   */
  private detectToolCollisions(plugins: Plugin[]): PluginConflict[] {
    const conflicts: PluginConflict[] = [];
    const toolMap = new Map<string, Plugin[]>();

    // Group tools by name across all plugins
    for (const plugin of plugins) {
      const toolNames = plugin.manifest.tools.map(t => t.name);

      for (const toolName of toolNames) {
        const existing = toolMap.get(toolName) || [];
        if (!existing.includes(plugin)) {
          existing.push(plugin);
        }
        toolMap.set(toolName, existing);
      }
    }

    // Find collisions
    for (const [toolName, pluginGroup] of toolMap.entries()) {
      if (pluginGroup.length > 1) {
        conflicts.push({
          type: 'tool_collision',
          plugins: pluginGroup.map(p => p.id.value),
          conflictingValue: toolName,
          resolution: `Tool name "${toolName}" is used by multiple plugins. Consider using namespace prefixes: ${pluginGroup
            .map(p => `${p.name}:${toolName}`)
            .join(', ')}`,
        });
      }
    }

    return conflicts;
  }

  /**
   * Check if conflicts exist (convenience method)
   * 
   * @param plugins - Array of plugins to check
   * @returns Promise resolving to true if any conflicts detected
   */
  async hasConflicts(plugins: Plugin[]): Promise<boolean> {
    const result = await this.detectConflicts(plugins);
    return result.isSuccess() && result.getValue().length > 0;
  }

  /**
   * Get conflict summary for logging/reporting
   * 
   * @param conflicts - Array of conflicts
   * @returns Human-readable summary
   */
  getConflictSummary(conflicts: PluginConflict[]): string {
    if (conflicts.length === 0) {
      return 'No conflicts detected';
    }

    const lines: string[] = [`Found ${conflicts.length} conflict(s):\n`];

    for (const conflict of conflicts) {
      lines.push(`  - ${conflict.type}: ${conflict.conflictingValue}`);
      lines.push(`    Plugins: ${conflict.plugins.join(', ')}`);
      if (conflict.resolution) {
        lines.push(`    Resolution: ${conflict.resolution}`);
      }
    }

    return lines.join('\n');
  }
}
