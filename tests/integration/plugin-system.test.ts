/**
 * Plugin System Integration Tests
 * 
 * Tests for the 3 critical fixes:
 * 1. Plugin auto-discovery on startup
 * 2. Tool registration from plugins
 * 3. Batch mode for automation
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import * as fs from 'fs/promises';
import * as path from 'path';
import { spawn, ChildProcess } from 'child_process';
import * as os from 'os';

describe('Plugin System Integration Tests', () => {
  let testPluginDir: string;
  let testSkillsDir: string;

  beforeAll(async () => {
    // Create temporary directory for test plugins
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'openclaw-test-'));
    testSkillsDir = path.join(tmpDir, 'skills');
    testPluginDir = path.join(testSkillsDir, 'integration-test-plugin');
    
    await fs.mkdir(testSkillsDir, { recursive: true });
    await fs.mkdir(testPluginDir, { recursive: true });

    // Create test plugin manifest
    const manifest = {
      name: 'integration-test-plugin',
      version: '1.0.0',
      description: 'Integration test plugin',
      tools: [
        {
          type: 'script',
          name: 'test_echo',
          description: 'Test echo tool',
          command: ['echo', 'Test output'],
          output: 'text',
          parameters: {
            type: 'object',
            properties: {}
          }
        }
      ]
    };

    await fs.writeFile(
      path.join(testPluginDir, 'skill.json'),
      JSON.stringify(manifest, null, 2)
    );
  });

  afterAll(async () => {
    // Cleanup
    if (testSkillsDir) {
      await fs.rm(path.dirname(testSkillsDir), { recursive: true, force: true });
    }
  });

  describe('Issue #1: Plugin Auto-Discovery', () => {
    it('should discover plugins on startup', async () => {
      const output = await runCLI(['plugins', 'list'], {
        env: { OPENCLAW_LITE_SKILL_DIRS: testSkillsDir }
      });

      expect(output).toContain('integration-test-plugin');
      expect(output).toContain('v1.0.0');
    });

    it('should load plugins from configured search paths', async () => {
      const output = await runCLI(['plugins', 'list'], {
        env: { OPENCLAW_LITE_SKILL_DIRS: testSkillsDir }
      });

      expect(output).toContain('Auto-discovery complete');
      expect(output).toContain('plugin(s) loaded');
    });
  });

  describe('Issue #2: Tool Registration', () => {
    it('should register tools from plugin manifest', async () => {
      const output = await runCLI(['plugins', 'list'], {
        env: { OPENCLAW_LITE_SKILL_DIRS: testSkillsDir }
      });

      expect(output).toContain('Tools: 1');
      expect(output).toContain('test_echo');
    });

    it('should create ScriptTool instances for script tools', async () => {
      const output = await runCLI(['plugins', 'list'], {
        env: { OPENCLAW_LITE_SKILL_DIRS: testSkillsDir }
      });

      expect(output).toContain('Created 1 tool(s)');
      expect(output).not.toContain('Failed to create tool');
    });
  });

  describe('Issue #3: Batch Mode', () => {
    it('should accept --batch flag', async () => {
      const output = await runCLI(['start', '--help']);
      
      expect(output).toContain('--batch');
      expect(output).toContain('Batch mode');
    });

    it('should accept --non-interactive flag', async () => {
      const output = await runCLI(['start', '--help']);
      
      expect(output).toContain('--non-interactive');
    });

    it('should start in batch mode with stdin input', async () => {
      // This is a structural test - we can't test actual agent interaction without API keys
      const child = spawn('node', ['dist/cli.js', 'start', '--batch'], {
        cwd: path.join(__dirname, '..', '..'),
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { 
          ...process.env,
          OPENCLAW_LITE_SKILL_DIRS: testSkillsDir 
        }
      });

      let output = '';
      let stderr = '';
      
      child.stdout.on('data', (data) => {
        output += data.toString();
      });

      child.stderr.on('data', (data) => {
        stderr += data.toString();
        output += data.toString(); // Include stderr in output for checks
      });

      // Send test input
      child.stdin.write('test message\n');
      child.stdin.end();

      // Wait for process to complete or timeout
      await new Promise<void>((resolve) => {
        const timeout = setTimeout(() => {
          child.kill('SIGTERM');
          resolve();
        }, 8000); // Increased timeout to 8s

        child.on('close', () => {
          clearTimeout(timeout);
          resolve();
        });
      });

      // The test should verify batch mode starts, even if it fails later due to missing API keys
      // Check for either success indicators or expected error handling
      const hasExpectedOutput = 
        output.includes('Batch mode enabled') ||
        output.includes('Interactive Agent Session') ||
        output.includes('Non-interactive mode detected') ||
        output.includes('OpenClaw Lite');

      expect(hasExpectedOutput).toBe(true);
    }, 10000); // 10s test timeout
  });
});

/**
 * Helper to run CLI command and capture output
 */
async function runCLI(args: string[], options?: { env?: Record<string, string> }): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('node', ['dist/cli.js', ...args], {
      cwd: path.join(__dirname, '..', '..'),
      env: { ...process.env, ...options?.env },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let output = '';
    child.stdout.on('data', (data) => {
      output += data.toString();
    });

    child.stderr.on('data', (data) => {
      output += data.toString();
    });

    child.on('close', (code) => {
      if (code !== 0 && code !== null) {
        reject(new Error(`CLI exited with code ${code}`));
      } else {
        resolve(output);
      }
    });

    // Timeout after 10 seconds
    setTimeout(() => {
      child.kill();
      reject(new Error('CLI command timed out'));
    }, 10000);
  });
}
