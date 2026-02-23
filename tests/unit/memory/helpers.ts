import * as path from 'path';
import { IPlatformPaths } from '../../../src/core/interfaces/IPlatformPaths.js';

/**
 * Create a mock IPlatformPaths pointing at a temp directory
 */
export function createMockPlatformPaths(baseDir: string): IPlatformPaths {
  return {
    getDataDir: () => baseDir,
    getConfigDir: () => baseDir,
    getSkillsDir: () => path.join(baseDir, 'skills'),
    getLogsDir: () => path.join(baseDir, 'logs'),
    getTracesDir: () => path.join(baseDir, 'traces'),
    getSessionsDir: () => path.join(baseDir, 'sessions'),
    getWorkspaceDir: () => path.join(baseDir, 'workspace'),
    getTempDir: () => path.join(baseDir, 'tmp'),
    ensureDirectories: async () => {},
  };
}
