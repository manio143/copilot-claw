/**
 * REPL history persistence
 *
 * Loads and saves readline history to a file so arrow-key recall
 * works across sessions. History is capped at a configurable max.
 */

import * as fs from 'fs';
import * as path from 'path';

const DEFAULT_MAX_LINES = 1000;

export class ReplHistory {
  private readonly filePath: string;
  private readonly maxLines: number;

  constructor(filePath: string, maxLines: number = DEFAULT_MAX_LINES) {
    this.filePath = filePath;
    this.maxLines = maxLines;
  }

  /**
   * Load history from file. Returns empty array if file doesn't exist.
   * Readline expects most-recent-last order.
   */
  load(): string[] {
    try {
      const content = fs.readFileSync(this.filePath, 'utf-8');
      const lines = content.split('\n').filter((l) => l.length > 0);
      // Return only the last maxLines entries
      return lines.slice(-this.maxLines);
    } catch {
      return [];
    }
  }

  /**
   * Append a single line to the history file.
   * Creates parent directories if needed.
   */
  append(line: string): void {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      return;
    }

    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.appendFileSync(this.filePath, trimmed + '\n');
    } catch {
      // Silently ignore write failures — history is best-effort
    }
  }

  /**
   * Rotate history file if it exceeds maxLines.
   * Call on session end to keep file size bounded.
   */
  rotate(): void {
    try {
      const content = fs.readFileSync(this.filePath, 'utf-8');
      const lines = content.split('\n').filter((l) => l.length > 0);
      if (lines.length > this.maxLines) {
        const trimmed = lines.slice(-this.maxLines);
        fs.writeFileSync(this.filePath, trimmed.join('\n') + '\n');
      }
    } catch {
      // Silently ignore
    }
  }
}
