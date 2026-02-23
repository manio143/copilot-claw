/**
 * Mock PlatformPaths for testing
 * Provides predictable paths for test isolation
 */

import { IPlatformPaths } from '../../src/core/interfaces/IPlatformPaths.js';
import os from 'os';
import path from 'path';

export class MockPlatformPaths implements IPlatformPaths {
  private mockConfigDir: string;
  private mockDataDir: string;
  private mockWorkspaceDir: string;
  private mockSkillsDir: string;
  private mockTempDir: string;
  private mockLogsDir: string;
  private mockTracesDir: string;
  private mockSessionsDir: string;

  constructor(baseDir?: string) {
    const base = baseDir || path.join(os.tmpdir(), 'openclaw-lite-test');
    this.mockConfigDir = path.join(base, 'config');
    this.mockDataDir = path.join(base, 'data');
    this.mockWorkspaceDir = path.join(base, 'workspace');
    this.mockSkillsDir = path.join(base, 'skills');
    this.mockTempDir = path.join(base, 'temp');
    this.mockLogsDir = path.join(base, 'logs');
    this.mockTracesDir = path.join(base, 'traces');
    this.mockSessionsDir = path.join(base, 'sessions');
  }

  getConfigDir(): string {
    return this.mockConfigDir;
  }

  getDataDir(): string {
    return this.mockDataDir;
  }

  getWorkspaceDir(): string {
    return this.mockWorkspaceDir;
  }

  getSkillsDir(): string {
    return this.mockSkillsDir;
  }

  getTempDir(): string {
    return this.mockTempDir;
  }

  getLogsDir(): string {
    return this.mockLogsDir;
  }

  getTracesDir(): string {
    return this.mockTracesDir;
  }

  getSessionsDir(): string {
    return this.mockSessionsDir;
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

  setWorkspaceDir(dir: string): void {
    this.mockWorkspaceDir = dir;
  }

  setSkillsDir(dir: string): void {
    this.mockSkillsDir = dir;
  }

  setTempDir(dir: string): void {
    this.mockTempDir = dir;
  }

  setLogsDir(dir: string): void {
    this.mockLogsDir = dir;
  }

  setTracesDir(dir: string): void {
    this.mockTracesDir = dir;
  }

  setSessionsDir(dir: string): void {
    this.mockSessionsDir = dir;
  }
}
