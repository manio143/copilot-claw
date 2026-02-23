/**
 * MemoryGC - Generational garbage collection for memory chunks
 * 
 * Inspired by generational GC (JVM G1/ZGC, .NET GC):
 * - Most memories die young (ephemeral conversation context)
 * - Frequently accessed memories get promoted to higher tiers
 * - Each tier has different retention policies and GC frequency
 * 
 * Tiers:
 *   Gen 0 (short-term): Raw conversation chunks, recent context. Daily cleanup.
 *   Gen 1 (medium-term): Survived multiple accesses. Weekly cleanup.
 *   Gen 2 (long-term): Core decisions, preferences. Quarterly review.
 */

import { DuckDBConnection } from '../database/DuckDBConnection.js';
import { ILogger } from '../../core/interfaces/ILogger.js';

export interface GCConfig {
  shortTerm: {
    /** Max age before eligible for collection (default: 30 days) */
    maxAgeDays: number;
    /** Accesses needed for promotion to Gen 1 (default: 3) */
    promotionThreshold: number;
    /** Window for counting promotion accesses (default: 7 days) */
    promotionWindowDays: number;
    /** Fast-collect threshold: remove if below this importance with 0 accesses (default: 14 days) */
    lowImportanceAgeDays: number;
    /** Importance threshold for fast collection (default: 0.3) */
    lowImportanceThreshold: number;
  };
  mediumTerm: {
    /** Days inactive before demotion (default: 90) */
    demotionInactiveDays: number;
    /** Lifetime accesses needed for promotion to Gen 2 (default: 10) */
    promotionThreshold: number;
    /** Days inactive before removal (default: 180) */
    removalInactiveDays: number;
    /** Min accesses to survive removal (default: 3) */
    removalMinAccesses: number;
  };
}

export interface GCResult {
  tier: number;
  promoted: number;
  demoted: number;
  removed: number;
  durationMs: number;
}

export interface TierStats {
  tier: number;
  count: number;
  avgAccessCount: number;
  avgImportance: number;
  oldestDays: number;
}

const DEFAULT_CONFIG: GCConfig = {
  shortTerm: {
    maxAgeDays: 30,
    promotionThreshold: 3,
    promotionWindowDays: 7,
    lowImportanceAgeDays: 14,
    lowImportanceThreshold: 0.3,
  },
  mediumTerm: {
    demotionInactiveDays: 90,
    promotionThreshold: 10,
    removalInactiveDays: 180,
    removalMinAccesses: 3,
  },
};

export class MemoryGC {
  private readonly config: GCConfig;

  constructor(
    private readonly db: DuckDBConnection,
    private readonly logger: ILogger,
    config?: Partial<GCConfig>
  ) {
    this.config = {
      shortTerm: { ...DEFAULT_CONFIG.shortTerm, ...config?.shortTerm },
      mediumTerm: { ...DEFAULT_CONFIG.mediumTerm, ...config?.mediumTerm },
    };
  }

  /**
   * Run minor GC: promote eligible Gen 0 chunks, collect dead ones.
   * Designed to run daily. Fast because Gen 0 is mostly ephemeral.
   */
  async minorGC(): Promise<GCResult> {
    const start = Date.now();
    const cfg = this.config.shortTerm;

    // 1. Promote Gen 0 → Gen 1 (frequently accessed)
    const promoted = await this.promoteGen0(cfg);

    // 2. Collect dead Gen 0 chunks
    const removed = await this.collectGen0(cfg);

    const result: GCResult = {
      tier: 0,
      promoted,
      demoted: 0,
      removed,
      durationMs: Date.now() - start,
    };

    this.logger.info('Minor GC complete (Gen 0)', {
      promoted: result.promoted,
      removed: result.removed,
      durationMs: result.durationMs,
    });

    return result;
  }

  /**
   * Run major GC: promote eligible Gen 1 chunks, demote/collect inactive ones.
   * Designed to run weekly. More thorough than minor GC.
   */
  async majorGC(): Promise<GCResult> {
    const start = Date.now();
    const cfg = this.config.mediumTerm;

    // 1. Promote Gen 1 → Gen 2 (sustained access)
    const promoted = await this.promoteGen1(cfg);

    // 2. Demote inactive Gen 1 → Gen 0 (for next minor GC to clean)
    const demoted = await this.demoteGen1(cfg);

    // 3. Remove very old, barely-accessed Gen 1 chunks
    const removed = await this.collectGen1(cfg);

    const result: GCResult = {
      tier: 1,
      promoted,
      demoted,
      removed,
      durationMs: Date.now() - start,
    };

    this.logger.info('Major GC complete (Gen 1)', {
      promoted: result.promoted,
      demoted: result.demoted,
      removed: result.removed,
      durationMs: result.durationMs,
    });

    return result;
  }

  /**
   * Get per-tier statistics for monitoring
   */
  async getStats(): Promise<TierStats[]> {
    const sql = `
      SELECT 
        tier,
        COUNT(*) as count,
        COALESCE(AVG(access_count), 0) as avg_access_count,
        COALESCE(AVG(importance), 0) as avg_importance,
        COALESCE(
          DATEDIFF('day', MIN(created_at), CURRENT_TIMESTAMP),
          0
        ) as oldest_days
      FROM memory_chunks
      GROUP BY tier
      ORDER BY tier
    `;

    try {
      const rows = await this.db.all<{
        tier: number;
        count: number;
        avg_access_count: number;
        avg_importance: number;
        oldest_days: number;
      }>(sql);

      return rows.map(row => ({
        tier: Number(row.tier ?? 0),
        count: Number(row.count),
        avgAccessCount: Math.round(Number(row.avg_access_count) * 10) / 10,
        avgImportance: Math.round(Number(row.avg_importance) * 100) / 100,
        oldestDays: Math.round(Number(row.oldest_days)),
      }));
    } catch (error) {
      this.logger.error('Failed to get tier stats', error as Error);
      return [];
    }
  }

  // --- Private: Promotion & Collection Logic ---

  /**
   * Helper: count rows matching a WHERE clause, then execute UPDATE/DELETE.
   * DuckDB's run() returns void, so we count first.
   */
  private async countAndExecute(
    countSql: string, 
    executeSql: string, 
    params: unknown[] = []
  ): Promise<number> {
    const countResult = await this.db.get<{ cnt: number }>(countSql, ...params);
    const count = Number(countResult?.cnt ?? 0);
    if (count > 0) {
      await this.db.run(executeSql, ...params);
    }
    return count;
  }

  /**
   * Promote Gen 0 chunks that have been accessed enough times recently
   */
  private async promoteGen0(cfg: GCConfig['shortTerm']): Promise<number> {
    const accessWhere = `tier = 0 AND access_count >= ${cfg.promotionThreshold} AND last_accessed_at >= CURRENT_TIMESTAMP - INTERVAL '${cfg.promotionWindowDays} days'`;
    const p1 = await this.countAndExecute(
      `SELECT COUNT(*) as cnt FROM memory_chunks WHERE ${accessWhere}`,
      `UPDATE memory_chunks SET tier = 1, promoted_at = CURRENT_TIMESTAMP, promotion_reason = 'access_threshold' WHERE ${accessWhere}`
    );

    // Also auto-promote high-importance Gen 0 chunks
    const importWhere = `tier = 0 AND importance >= 0.8 AND created_at < CURRENT_TIMESTAMP - INTERVAL '1 day'`;
    const p2 = await this.countAndExecute(
      `SELECT COUNT(*) as cnt FROM memory_chunks WHERE ${importWhere}`,
      `UPDATE memory_chunks SET tier = 1, promoted_at = CURRENT_TIMESTAMP, promotion_reason = 'importance' WHERE ${importWhere}`
    );

    return p1 + p2;
  }

  /**
   * Collect dead Gen 0 chunks (old, never accessed)
   */
  private async collectGen0(cfg: GCConfig['shortTerm']): Promise<number> {
    // Fast-collect: low importance + no accesses + old enough
    const fastWhere = `tier = 0 AND access_count = 0 AND importance < ${cfg.lowImportanceThreshold} AND created_at < CURRENT_TIMESTAMP - INTERVAL '${cfg.lowImportanceAgeDays} days'`;
    const c1 = await this.countAndExecute(
      `SELECT COUNT(*) as cnt FROM memory_chunks WHERE ${fastWhere}`,
      `DELETE FROM memory_chunks WHERE ${fastWhere}`
    );

    // Standard collect: any Gen 0 with no accesses past max age
    const stdWhere = `tier = 0 AND access_count = 0 AND created_at < CURRENT_TIMESTAMP - INTERVAL '${cfg.maxAgeDays} days'`;
    const c2 = await this.countAndExecute(
      `SELECT COUNT(*) as cnt FROM memory_chunks WHERE ${stdWhere}`,
      `DELETE FROM memory_chunks WHERE ${stdWhere}`
    );

    return c1 + c2;
  }

  /**
   * Promote Gen 1 chunks with sustained high access
   */
  private async promoteGen1(cfg: GCConfig['mediumTerm']): Promise<number> {
    const where = `tier = 1 AND access_count >= ${cfg.promotionThreshold}`;
    return this.countAndExecute(
      `SELECT COUNT(*) as cnt FROM memory_chunks WHERE ${where}`,
      `UPDATE memory_chunks SET tier = 2, promoted_at = CURRENT_TIMESTAMP, promotion_reason = 'sustained_access' WHERE ${where}`
    );
  }

  /**
   * Demote inactive Gen 1 chunks back to Gen 0
   */
  private async demoteGen1(cfg: GCConfig['mediumTerm']): Promise<number> {
    const where = `tier = 1 AND (last_accessed_at IS NULL OR last_accessed_at < CURRENT_TIMESTAMP - INTERVAL '${cfg.demotionInactiveDays} days') AND access_count < 5 AND COALESCE(promotion_reason, '') != 'explicit'`;
    return this.countAndExecute(
      `SELECT COUNT(*) as cnt FROM memory_chunks WHERE ${where}`,
      `UPDATE memory_chunks SET tier = 0, promoted_at = NULL, promotion_reason = NULL WHERE ${where}`
    );
  }

  /**
   * Remove very old, barely-accessed Gen 1 chunks
   */
  private async collectGen1(cfg: GCConfig['mediumTerm']): Promise<number> {
    const where = `tier = 1 AND (last_accessed_at IS NULL OR last_accessed_at < CURRENT_TIMESTAMP - INTERVAL '${cfg.removalInactiveDays} days') AND access_count < ${cfg.removalMinAccesses} AND COALESCE(promotion_reason, '') != 'explicit'`;
    return this.countAndExecute(
      `SELECT COUNT(*) as cnt FROM memory_chunks WHERE ${where}`,
      `DELETE FROM memory_chunks WHERE ${where}`
    );
  }
}
