/**
 * ToolOutputFileManager — Manages temp files for large tool outputs.
 *
 * When tool output exceeds a threshold, the full output is saved to
 * a temp file and a metadata/preview object is returned instead.
 * Files are cleaned up on session end or after a configurable TTL.
 */

import * as fs from 'fs';
import * as path from 'path';
import { ILogger } from '../../core/interfaces/ILogger.js';

const DEFAULT_THRESHOLD = 2048; // 2KB
const DEFAULT_PREVIEW_LENGTH = 500;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24h

export interface LargeOutputMetadata {
  readonly type: 'large_output';
  readonly size: number;
  readonly path: string;
  readonly preview: string;
  readonly truncated: boolean;
}

export class ToolOutputFileManager {
  private readonly outputDir: string;
  private readonly threshold: number;
  private readonly previewLength: number;
  private readonly ttlMs: number;
  private readonly trackedFiles: Set<string> = new Set();

  constructor(
    outputDir: string,
    logger: ILogger,
    options?: {
      threshold?: number;
      previewLength?: number;
      ttlMs?: number;
    },
  ) {
    this.outputDir = outputDir;
    this.threshold = options?.threshold ?? DEFAULT_THRESHOLD;
    this.previewLength = options?.previewLength ?? DEFAULT_PREVIEW_LENGTH;
    this.ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
    this._logger = logger;
  }

  private readonly _logger: ILogger;

  /**
   * Check if content exceeds the threshold.
   */
  exceedsThreshold(content: string): boolean {
    return Buffer.byteLength(content, 'utf-8') > this.threshold;
  }

  /**
   * Save large output to a temp file and return metadata with preview.
   */
  save(content: string, toolName: string): LargeOutputMetadata {
    // Ensure output dir exists
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }

    const timestamp = Date.now();
    const filename = `${toolName}-${timestamp}.txt`;
    const filePath = path.join(this.outputDir, filename);

    fs.writeFileSync(filePath, content, 'utf-8');
    this.trackedFiles.add(filePath);

    const size = Buffer.byteLength(content, 'utf-8');
    const preview = content.substring(0, this.previewLength);

    this._logger.debug('Saved large tool output', {
      toolName,
      size,
      path: filePath,
    });

    return {
      type: 'large_output',
      size,
      path: filePath,
      preview,
      truncated: content.length > this.previewLength,
    };
  }

  /**
   * Read content from a saved output file.
   * Validates path is within the output directory.
   */
  read(filePath: string, offset?: number, limit?: number): string | null {
    // Security: ensure path is within output dir
    const resolved = path.resolve(filePath);
    const resolvedDir = path.resolve(this.outputDir);
    if (!resolved.startsWith(resolvedDir + path.sep) && resolved !== resolvedDir) {
      this._logger.warn('Path traversal attempt blocked', { filePath, outputDir: this.outputDir });
      return null;
    }

    if (!fs.existsSync(resolved)) {
      return null;
    }

    const content = fs.readFileSync(resolved, 'utf-8');

    const start = offset ?? 0;
    const end = limit ? start + limit : undefined;
    return content.substring(start, end);
  }

  /**
   * Clean up all tracked files from the current session.
   */
  cleanupSession(): void {
    for (const filePath of this.trackedFiles) {
      try {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      } catch {
        // Silently ignore cleanup failures
      }
    }
    this.trackedFiles.clear();
    this._logger.debug('Cleaned up session tool output files');
  }

  /**
   * Clean up files older than TTL.
   */
  cleanupStale(): void {
    if (!fs.existsSync(this.outputDir)) {
      return;
    }

    const now = Date.now();
    const files = fs.readdirSync(this.outputDir);

    for (const file of files) {
      const filePath = path.join(this.outputDir, file);
      try {
        const stat = fs.statSync(filePath);
        if (now - stat.mtimeMs > this.ttlMs) {
          fs.unlinkSync(filePath);
          this._logger.debug('Removed stale tool output', { path: filePath });
        }
      } catch {
        // Skip files that can't be stat'd
      }
    }
  }
}
