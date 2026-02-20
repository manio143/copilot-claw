/**
 * Mock PlatformPaths for testing
 * Provides predictable paths for test isolation
 */

import { IPlatformPaths } from '../../src/core/interfaces/IPlatformPaths';
import os from 'os';
import path from 'path';

export class MockPlatformPaths implements IPlatformPaths {
  private mockConfigDir: string;
  private mockDataDir: string;
  private mockSkillsDir: string;
  private mockTracesDir: string;

  constructor(baseDir?: string) {
    const base = baseDir || path.join(os.tmpdir(), 'openclaw-lite-test');
    this.mockConfigDir = path.join(base, 'config');
    this.mockDataDir = path.join(base, 'data');
    this.mockSkillsDir = path.join(base, 'skills');
    this.mockTracesDir = path.join(base, 'traces');
  }

  getConfigDir(): string {
    return this.mockConfigDir;
  }

  getDataDir(): string {
    return this.mockDataDir;
  }

  getSkillsDir(): string {
    return this.mockSkillsDir;
  }

  getTracesDir(): string {
    return this.mockTracesDir;
  }

  async ensureDirectories(): Promise<void> {
    // Mock implementation - does nothing
  }

  /**
   * Set custom paths for specific tests
   */
  setConfigDir(dir: string): void {
    this.mockConfigDir = dir;
  }

  setDataDir(dir: string): void {
    this.mockDataDir = dir;
  }

  setSkillsDir(dir: string): void {
    this.mockSkillsDir = dir;
  }

  setTracesDir(dir: string): void {
    this.mockTracesDir = dir;
  }
}
