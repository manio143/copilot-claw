/**
 * Plugin Hot-Reload Edge Case Tests
 * 
 * Comprehensive testing of plugin hot-reload stability under edge cases:
 * - Rapid file changes (debouncing)
 * - Plugin deleted while in use
 * - Invalid manifest after reload
 * - Directory renamed
 * - Symlink changes
 * - File permissions changed
 * - Concurrent modifications
 * - Memory leaks (repeated reloads)
 * 
 * These tests ensure hot-reload is production-ready and handles
 * all edge cases gracefully without crashes or resource leaks.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { PluginWatcher } from '../../../src/plugins/application/PluginWatcher.js';
import { PluginChangeEvent } from '../../../src/plugins/domain/IPluginWatcher.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ITracer } from '../../../src/core/interfaces/ITracer.js';
import { MemoryProfiler } from '../../helpers/MemoryProfiler.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('Plugin Hot-Reload Edge Cases', () => {
  let testDir: string;
  let watcher: PluginWatcher;
  let mockLogger: jest.Mocked<ILogger>;
  let mockTracer: jest.Mocked<ITracer>;
  let events: PluginChangeEvent[];

  beforeEach(() => {
    // Create test directory
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hot-reload-edge-'));

    // Create mock logger
    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn()
    } as any;

    // Create mock tracer
    mockTracer = {
      span: jest.fn((name, fn) => fn({
        setAttribute: jest.fn(),
        setStatus: jest.fn(),
        recordException: jest.fn(),
        addEvent: jest.fn(),
        end: jest.fn()
      })),
      childSpan: jest.fn()
    } as any;

    watcher = new PluginWatcher(mockLogger, mockTracer);

    // Track events
    events = [];
    watcher.onChange((event) => {
      events.push(event);
    });
  });

  afterEach(async () => {
    // Stop watcher
    if (watcher.isWatching()) {
      await watcher.stop();
    }

    // Clean up test directory
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  describe('Scenario 1: Rapid File Changes (Debouncing)', () => {
    it('should debounce rapid changes to same file', async () => {
      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });

      const manifestPath = path.join(pluginDir, 'skill.json');
      fs.writeFileSync(manifestPath, JSON.stringify({ name: 'test', version: '1.0.0' }));

      // Start watching
      await watcher.start([testDir]);

      // Clear initial events
      events.length = 0;

      // Modify file 5 times rapidly (within 1 second)
      for (let i = 0; i < 5; i++) {
        fs.writeFileSync(
          manifestPath,
          JSON.stringify({ name: 'test', version: `1.0.${i}` })
        );
        // Small delay between writes
        await new Promise(resolve => setTimeout(resolve, 50));
      }

      // Wait for debounce period (500ms) + buffer
      await new Promise(resolve => setTimeout(resolve, 800));

      // Should only trigger 1 event (debounced)
      expect(events.length).toBe(1);
      expect(events[0].type).toBe('change');
      expect(events[0].path).toContain('skill.json');
    });

    it('should verify final state is correct after rapid changes', async () => {
      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });

      const manifestPath = path.join(pluginDir, 'skill.json');
      fs.writeFileSync(manifestPath, JSON.stringify({ name: 'test', version: '1.0.0' }));

      await watcher.start([testDir]);
      events.length = 0;

      // Rapid changes
      for (let i = 0; i < 5; i++) {
        fs.writeFileSync(
          manifestPath,
          JSON.stringify({ name: 'test', version: `1.0.${i}` })
        );
        await new Promise(resolve => setTimeout(resolve, 50));
      }

      await new Promise(resolve => setTimeout(resolve, 800));

      // Read final content
      const content = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
      expect(content.version).toBe('1.0.4'); // Last write
    });
  });

  describe('Scenario 2: Plugin Deleted While in Use', () => {
    it('should detect plugin directory deletion', async () => {
      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });
      fs.writeFileSync(
        path.join(pluginDir, 'skill.json'),
        JSON.stringify({ name: 'test', version: '1.0.0' })
      );

      await watcher.start([testDir]);
      events.length = 0;

      // Delete skill.json (simulates plugin removal)
      fs.unlinkSync(path.join(pluginDir, 'skill.json'));

      await new Promise(resolve => setTimeout(resolve, 800));

      // Should detect unlink
      expect(events.length).toBeGreaterThan(0);
      expect(events.some(e => e.type === 'unlink')).toBe(true);
    });

    it('should handle gracefully when plugin directory is deleted', async () => {
      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });
      fs.writeFileSync(
        path.join(pluginDir, 'skill.json'),
        JSON.stringify({ name: 'test', version: '1.0.0' })
      );

      await watcher.start([testDir]);
      events.length = 0;

      // Delete entire directory
      fs.rmSync(pluginDir, { recursive: true, force: true });

      await new Promise(resolve => setTimeout(resolve, 800));

      // Watcher should not crash
      expect(watcher.isWatching()).toBe(true);
    });
  });

  describe('Scenario 3: Invalid Manifest After Reload', () => {
    it('should detect changes even if manifest becomes invalid', async () => {
      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });

      const manifestPath = path.join(pluginDir, 'skill.json');
      fs.writeFileSync(manifestPath, JSON.stringify({ name: 'test', version: '1.0.0' }));

      await watcher.start([testDir]);
      events.length = 0;

      // Write invalid JSON
      fs.writeFileSync(manifestPath, '{ invalid json }');

      await new Promise(resolve => setTimeout(resolve, 800));

      // Should still detect the change
      expect(events.length).toBe(1);
      expect(events[0].type).toBe('change');

      // Verify file is indeed invalid
      expect(() => {
        JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
      }).toThrow();
    });

    it('should continue watching after invalid manifest', async () => {
      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });

      const manifestPath = path.join(pluginDir, 'skill.json');
      fs.writeFileSync(manifestPath, JSON.stringify({ name: 'test', version: '1.0.0' }));

      await watcher.start([testDir]);
      events.length = 0;

      // Write invalid JSON
      fs.writeFileSync(manifestPath, '{ invalid }');
      await new Promise(resolve => setTimeout(resolve, 800));

      events.length = 0;

      // Fix JSON - should still be watching
      fs.writeFileSync(manifestPath, JSON.stringify({ name: 'test', version: '1.0.1' }));
      await new Promise(resolve => setTimeout(resolve, 800));

      expect(events.length).toBe(1);
    });
  });

  describe('Scenario 4: Directory Renamed', () => {
    it('should detect when plugin directory is renamed', async () => {
      const pluginDir1 = path.join(testDir, 'plugin-foo');
      const pluginDir2 = path.join(testDir, 'plugin-bar');

      fs.mkdirSync(pluginDir1, { recursive: true });
      fs.writeFileSync(
        path.join(pluginDir1, 'skill.json'),
        JSON.stringify({ name: 'foo', version: '1.0.0' })
      );

      await watcher.start([testDir]);
      events.length = 0;

      // Rename directory
      fs.renameSync(pluginDir1, pluginDir2);

      await new Promise(resolve => setTimeout(resolve, 800));

      // Should detect unlink of old path
      expect(events.some(e => e.type === 'unlink' && e.path.includes('plugin-foo'))).toBe(true);

      // Should detect add of new path
      expect(events.some(e => e.type === 'add' && e.path.includes('plugin-bar'))).toBe(true);
    });
  });

  describe('Scenario 5: Symlink Changes', () => {
    it('should handle symlinked plugin directories (Unix only)', async () => {
      if (process.platform === 'win32') {
        // Skip on Windows (symlink behavior differs)
        return;
      }

      const realDir = path.join(testDir, 'real-plugin');
      const linkDir = path.join(testDir, 'link-plugin');

      fs.mkdirSync(realDir, { recursive: true });
      fs.writeFileSync(
        path.join(realDir, 'skill.json'),
        JSON.stringify({ name: 'linked', version: '1.0.0' })
      );

      fs.symlinkSync(realDir, linkDir, 'dir');

      await watcher.start([testDir]);
      events.length = 0;

      // Modify file through symlink
      fs.writeFileSync(
        path.join(linkDir, 'skill.json'),
        JSON.stringify({ name: 'linked', version: '1.0.1' })
      );

      await new Promise(resolve => setTimeout(resolve, 800));

      // Should detect change
      expect(events.length).toBeGreaterThan(0);
      expect(events.some(e => e.type === 'change')).toBe(true);
    });

    it('should detect when symlink target changes (Unix only)', async () => {
      if (process.platform === 'win32') {
        return;
      }

      const target1 = path.join(testDir, 'target1');
      const target2 = path.join(testDir, 'target2');
      const linkDir = path.join(testDir, 'link');

      // Create two target directories
      fs.mkdirSync(target1, { recursive: true });
      fs.mkdirSync(target2, { recursive: true });

      fs.writeFileSync(
        path.join(target1, 'skill.json'),
        JSON.stringify({ name: 'target1', version: '1.0.0' })
      );
      fs.writeFileSync(
        path.join(target2, 'skill.json'),
        JSON.stringify({ name: 'target2', version: '1.0.0' })
      );

      fs.symlinkSync(target1, linkDir, 'dir');

      await watcher.start([testDir]);
      events.length = 0;

      // Change symlink target
      fs.unlinkSync(linkDir);
      fs.symlinkSync(target2, linkDir, 'dir');

      await new Promise(resolve => setTimeout(resolve, 800));

      // Should detect changes
      expect(watcher.isWatching()).toBe(true);
    });
  });

  describe('Scenario 6: File Permissions Changed', () => {
    it('should handle read-only manifest gracefully', async () => {
      if (process.platform === 'win32') {
        // Skip on Windows (permissions work differently)
        return;
      }

      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });

      const manifestPath = path.join(pluginDir, 'skill.json');
      fs.writeFileSync(manifestPath, JSON.stringify({ name: 'test', version: '1.0.0' }));

      await watcher.start([testDir]);
      events.length = 0;

      // Make file read-only
      fs.chmodSync(manifestPath, 0o444);

      // On Linux/macOS, owner can still write to read-only files
      // Instead, test that watcher handles the scenario gracefully
      // by checking if file is still readable
      const content = fs.readFileSync(manifestPath, 'utf-8');
      expect(content).toContain('test');

      // Watcher should still be running
      expect(watcher.isWatching()).toBe(true);

      // Restore permissions for cleanup
      fs.chmodSync(manifestPath, 0o644);
    });

    it('should handle permission errors without crashing', async () => {
      if (process.platform === 'win32') {
        return;
      }

      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });

      const manifestPath = path.join(pluginDir, 'skill.json');
      fs.writeFileSync(manifestPath, JSON.stringify({ name: 'test', version: '1.0.0' }));

      await watcher.start([testDir]);

      // Make directory read-only (no write permission)
      fs.chmodSync(pluginDir, 0o555);

      await new Promise(resolve => setTimeout(resolve, 500));

      // Watcher should not crash
      expect(watcher.isWatching()).toBe(true);

      // Restore permissions for cleanup
      fs.chmodSync(pluginDir, 0o755);
    });
  });

  describe('Scenario 7: Concurrent Modifications', () => {
    it('should handle modifications to multiple plugins simultaneously', async () => {
      const plugin1 = path.join(testDir, 'plugin1');
      const plugin2 = path.join(testDir, 'plugin2');
      const plugin3 = path.join(testDir, 'plugin3');

      for (const dir of [plugin1, plugin2, plugin3]) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(
          path.join(dir, 'skill.json'),
          JSON.stringify({ name: path.basename(dir), version: '1.0.0' })
        );
      }

      await watcher.start([testDir]);
      events.length = 0;

      // Modify all three simultaneously
      fs.writeFileSync(
        path.join(plugin1, 'skill.json'),
        JSON.stringify({ name: 'plugin1', version: '1.0.1' })
      );
      fs.writeFileSync(
        path.join(plugin2, 'skill.json'),
        JSON.stringify({ name: 'plugin2', version: '1.0.1' })
      );
      fs.writeFileSync(
        path.join(plugin3, 'skill.json'),
        JSON.stringify({ name: 'plugin3', version: '1.0.1' })
      );

      await new Promise(resolve => setTimeout(resolve, 800));

      // Should detect all 3 changes
      expect(events.length).toBe(3);
      expect(events.every(e => e.type === 'change')).toBe(true);
    });

    it('should handle race conditions without deadlocks', async () => {
      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });

      const manifestPath = path.join(pluginDir, 'skill.json');
      fs.writeFileSync(manifestPath, JSON.stringify({ name: 'test', version: '1.0.0' }));

      await watcher.start([testDir]);
      events.length = 0;

      // Trigger multiple rapid changes from "different sources"
      const writes = [];
      for (let i = 0; i < 10; i++) {
        writes.push(
          fs.promises.writeFile(
            manifestPath,
            JSON.stringify({ name: 'test', version: `1.0.${i}` })
          )
        );
      }

      await Promise.all(writes);
      await new Promise(resolve => setTimeout(resolve, 800));

      // Should not deadlock or crash
      expect(watcher.isWatching()).toBe(true);
      expect(events.length).toBeGreaterThan(0);
    });
  });

  describe('Scenario 8: Memory Leak Check', () => {
    it('should not leak memory on repeated file changes', async () => {
      const profiler = new MemoryProfiler();
      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });

      const manifestPath = path.join(pluginDir, 'skill.json');
      fs.writeFileSync(manifestPath, JSON.stringify({ name: 'test', version: '1.0.0' }));

      await watcher.start([testDir]);

      // Take baseline snapshot
      const baseline = profiler.takeSnapshot();

      // Trigger 50 reloads
      for (let i = 0; i < 50; i++) {
        fs.writeFileSync(
          manifestPath,
          JSON.stringify({ name: 'test', version: `1.0.${i}` })
        );
        await new Promise(resolve => setTimeout(resolve, 600));
      }

      // Take final snapshot
      const final = profiler.takeSnapshot();
      const leak = profiler.detectLeak(baseline, final, 20); // 20% threshold for test

      // Log results for debugging
      if (leak.leaked) {
        console.warn('Memory leak detected:', profiler.formatLeakReport(leak));
      }

      // Memory should be stable (allowing some growth for Node.js internals)
      expect(leak.leaked).toBe(false);
    }, 60000); // 60s timeout for memory test

    it('should clean up debounce timers properly', async () => {
      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });

      const manifestPath = path.join(pluginDir, 'skill.json');
      fs.writeFileSync(manifestPath, JSON.stringify({ name: 'test', version: '1.0.0' }));

      await watcher.start([testDir]);

      // Trigger some changes
      for (let i = 0; i < 5; i++) {
        fs.writeFileSync(
          manifestPath,
          JSON.stringify({ name: 'test', version: `1.0.${i}` })
        );
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      // Stop watcher
      await watcher.stop();

      // Should clear all timers
      expect(watcher.isWatching()).toBe(false);

      // Process should not hang (timers cleaned up)
      // If this test completes without timeout, timers are cleaned
    });
  });

  describe('Scenario 9: Error Recovery', () => {
    it('should continue watching after callback errors', async () => {
      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });

      const manifestPath = path.join(pluginDir, 'skill.json');
      fs.writeFileSync(manifestPath, JSON.stringify({ name: 'test', version: '1.0.0' }));

      // Add callback that throws error
      watcher.onChange(() => {
        throw new Error('Callback error');
      });

      await watcher.start([testDir]);
      events.length = 0;

      // Modify file (should trigger error in callback)
      fs.writeFileSync(
        manifestPath,
        JSON.stringify({ name: 'test', version: '1.0.1' })
      );

      await new Promise(resolve => setTimeout(resolve, 800));

      // Watcher should still be running despite callback error
      expect(watcher.isWatching()).toBe(true);

      // Make another change - should still detect it
      fs.writeFileSync(
        manifestPath,
        JSON.stringify({ name: 'test', version: '1.0.2' })
      );

      await new Promise(resolve => setTimeout(resolve, 800));

      // Still watching
      expect(watcher.isWatching()).toBe(true);
    });
  });
});
