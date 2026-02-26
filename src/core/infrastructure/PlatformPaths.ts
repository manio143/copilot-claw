import * as path from 'path';
import * as fs from 'fs/promises';
import { IPlatformPaths } from '../interfaces/IPlatformPaths.js';
import { IPlatform } from '../interfaces/IPlatform.js';

/**
 * Workspace-local paths implementation
 * 
 * All runtime data lives under `{cwd}/.claw/`. This keeps everything
 * co-located with the workspace — portable, git-ignorable, and simple.
 * 
 * ```
 * my-project/              ← cwd (= workspace)
 * ├── .claw/               ← all openclaw-lite runtime data
 * │   ├── config.json      ← config
 * │   ├── memory.duckdb    ← semantic memory
 * │   ├── scheduler/       ← scheduled jobs
 * │   ├── sessions/        ← per-session traces/logs
 * │   ├── skills/          ← user-installed skills
 * │   ├── logs/
 * │   ├── traces/
 * │   └── tmp/
 * ├── SOUL.md
 * ├── AGENTS.md
 * └── ...
 * ```
 * 
 * @example
 * ```typescript
 * const platform = new Platform();
 * const paths = new PlatformPaths(platform);
 * await paths.ensureDirectories();
 * 
 * paths.getConfigDir();   // → /home/user/my-project/.claw
 * paths.getDataDir();     // → /home/user/my-project/.claw
 * paths.getSessionsDir(); // → /home/user/my-project/.claw/sessions
 * ```
 */
export class PlatformPaths implements IPlatformPaths {
  private readonly clawDir: string;

  /**
   * Create a new PlatformPaths instance
   * 
   * @param _platform - Platform detection instance (kept for interface compat)
   * @param customRoot - Optional custom root directory (for testing); defaults to cwd
   */
  constructor(_platform: IPlatform, customRoot?: string) {
    this.clawDir = path.join(customRoot || process.cwd(), '.claw');
  }

  /** Config directory — same as `.claw/` root. */
  getConfigDir(): string {
    return this.clawDir;
  }

  /** Data directory — same as `.claw/` root. */
  getDataDir(): string {
    return this.clawDir;
  }

  /** Workspace directory — the cwd itself. */
  getWorkspaceDir(): string {
    return path.dirname(this.clawDir);
  }

  /** User-installed skills. */
  getSkillsDir(): string {
    return path.join(this.clawDir, 'skills');
  }

  /** Temporary / cache files. */
  getTempDir(): string {
    return path.join(this.clawDir, 'tmp');
  }

  /** Application logs. */
  getLogsDir(): string {
    return path.join(this.clawDir, 'logs');
  }

  /** OpenTelemetry trace files. */
  getTracesDir(): string {
    return path.join(this.clawDir, 'traces');
  }

  /** Per-session directories (spans, logs, metadata). */
  getSessionsDir(): string {
    return path.join(this.clawDir, 'sessions');
  }

  /**
   * Ensure all required directories exist (idempotent).
   */
  async ensureDirectories(): Promise<void> {
    const directories = [
      this.clawDir,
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
