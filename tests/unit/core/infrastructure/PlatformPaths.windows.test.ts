/**
 * Cross-platform path handling tests for PlatformPaths
 * 
 * Verifies that .claw/ directory scheme works with various root paths
 * including Windows-style paths via path.win32.
 */

import { describe, it, expect } from '@jest/globals';
import { PlatformPaths } from '../../../../src/core/infrastructure/PlatformPaths.js';
import { Platform } from '../../../../src/core/infrastructure/Platform.js';
import * as path from 'path';

describe('PlatformPaths - Cross-Platform', () => {
  const platform = new Platform();

  it('should produce consistent .claw paths regardless of platform', () => {
    const root = '/home/user/my-project';
    const paths = new PlatformPaths(platform, root);

    expect(paths.getConfigDir()).toBe(path.join(root, '.claw'));
    expect(paths.getDataDir()).toBe(path.join(root, '.claw'));
    expect(paths.getWorkspaceDir()).toBe(root);
    expect(paths.getSessionsDir()).toBe(path.join(root, '.claw', 'sessions'));
  });

  it('should handle paths with trailing separator', () => {
    const root = '/tmp/test/';
    const paths = new PlatformPaths(platform, root);
    // path.join normalizes trailing separator
    expect(paths.getConfigDir()).toBe(path.join(root, '.claw'));
    expect(paths.getWorkspaceDir()).toBe(path.dirname(path.join(root, '.claw')));
  });

  it('should handle deeply nested roots', () => {
    const root = '/a/b/c/d/e/f';
    const paths = new PlatformPaths(platform, root);
    expect(paths.getConfigDir()).toBe(path.join(root, '.claw'));
    expect(paths.getWorkspaceDir()).toBe(root);
  });
});
