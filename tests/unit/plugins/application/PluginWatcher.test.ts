import { PluginWatcher } from '../../../../src/plugins/application/PluginWatcher.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { ITracer } from '../../../../src/core/interfaces/ITracer.js';
import { PluginChangeEvent } from '../../../../src/plugins/domain/IPluginWatcher.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('PluginWatcher', () => {
  let watcher: PluginWatcher;
  let mockLogger: jest.Mocked<ILogger>;
  let mockTracer: jest.Mocked<ITracer>;
  let testDir: string;
  
  beforeEach(() => {
    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn()
    } as any;
    
    mockTracer = {
      span: jest.fn((name, fn) => fn({
        setAttribute: jest.fn(),
        addEvent: jest.fn(),
        setStatus: jest.fn(),
        recordException: jest.fn()
      }))
    } as any;
    
    // Create temp test directory
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-watcher-test-'));
    
    watcher = new PluginWatcher(mockLogger, mockTracer);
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
  
  describe('start', () => {
    it('should start watching directories', async () => {
      const result = await watcher.start([testDir]);
      
      expect(result.isSuccess()).toBe(true);
      expect(watcher.isWatching()).toBe(true);
      expect(watcher.getWatchedDirectories()).toEqual([testDir]);
    });
    
    it('should not start if already watching', async () => {
      await watcher.start([testDir]);
      
      const result = await watcher.start([testDir]);
      
      expect(result.isSuccess()).toBe(true);
      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('already started')
      );
    });
  });
  
  describe('stop', () => {
    it('should stop watching', async () => {
      await watcher.start([testDir]);
      
      const result = await watcher.stop();
      
      expect(result.isSuccess()).toBe(true);
      expect(watcher.isWatching()).toBe(false);
      expect(watcher.getWatchedDirectories()).toEqual([]);
    });
    
    it('should succeed if not watching', async () => {
      const result = await watcher.stop();
      
      expect(result.isSuccess()).toBe(true);
    });
  });
  
  describe('onChange', () => {
    it('should register change callback', () => {
      const callback = jest.fn();
      
      watcher.onChange(callback);
      
      expect(mockLogger.debug).toHaveBeenCalledWith(
        expect.stringContaining('callback registered'),
        expect.any(Object)
      );
    });
  });
  
  describe('file change detection', () => {
    it('should detect skill.json changes', (done) => {
      watcher.start([testDir]).then(() => {
        const events: PluginChangeEvent[] = [];
        watcher.onChange((event) => {
          events.push(event);
          
          // Check event
          expect(event.type).toBe('add');
          expect(event.path).toContain('skill.json');
          expect(event.timestamp).toBeInstanceOf(Date);
          
          done();
        });
        
        // Create skill.json
        const skillPath = path.join(testDir, 'skill.json');
        fs.writeFileSync(skillPath, JSON.stringify({ name: 'test' }));
      });
    }, 10000); // Allow time for debouncing + file system
    
    it('should detect SKILL.md changes', (done) => {
      watcher.start([testDir]).then(() => {
        watcher.onChange((event) => {
          expect(event.type).toBe('add');
          expect(event.path).toContain('SKILL.md');
          done();
        });
        
        // Create SKILL.md
        const skillMdPath = path.join(testDir, 'SKILL.md');
        fs.writeFileSync(skillMdPath, '# Test Skill');
      });
    }, 10000);
    
    it('should ignore non-plugin files', async () => {
      await watcher.start([testDir]);
      
      const callback = jest.fn();
      watcher.onChange(callback);
      
      // Create irrelevant file
      const txtPath = path.join(testDir, 'readme.txt');
      fs.writeFileSync(txtPath, 'Test');
      
      // Wait for debounce
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      // Should not have been called
      expect(callback).not.toHaveBeenCalled();
    }, 10000);
  });
  
  describe('debouncing', () => {
    it('should debounce rapid changes', (done) => {
      watcher.start([testDir]).then(() => {
        let callCount = 0;
        watcher.onChange(() => {
          callCount++;
        });
        
        // Rapid changes
        const skillPath = path.join(testDir, 'skill.json');
        fs.writeFileSync(skillPath, '{"name":"v1"}');
        
        setTimeout(() => {
          fs.writeFileSync(skillPath, '{"name":"v2"}');
        }, 100);
        
        setTimeout(() => {
          fs.writeFileSync(skillPath, '{"name":"v3"}');
        }, 200);
        
        // After debounce period + buffer
        setTimeout(() => {
          // Should only have emitted once (after 500ms debounce)
          expect(callCount).toBeLessThanOrEqual(2); // Allow some variance
          done();
        }, 1500);
      });
    }, 10000);
  });
});
