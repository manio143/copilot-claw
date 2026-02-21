/**
 * Integration tests for ConfigLoader
 * 
 * Tests full end-to-end config loading with filesystem and bootstrap integration
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { ConfigLoader } from '../../../../src/core/config/ConfigLoader.js';
import { PlatformPaths } from '../../../../src/core/infrastructure/PlatformPaths.js';
import { Platform } from '../../../../src/core/infrastructure/Platform.js';
import os from 'os';
import path from 'path';
import fs from 'fs/promises';

describe('ConfigLoader Integration Tests', () => {
  let tempDir: string;
  let platform: Platform;
  let platformPaths: PlatformPaths;
  let loader: ConfigLoader;
  let originalEnv: NodeJS.ProcessEnv;

  beforeEach(async () => {
    // Save original environment
    originalEnv = { ...process.env };

    // Create temp directory for test files
    tempDir = path.join(os.tmpdir(), `openclaw-integration-test-${Date.now()}`);
    await fs.mkdir(tempDir, { recursive: true });

    // Create platform detection and paths
    platform = new Platform();
    platformPaths = new PlatformPaths(platform, tempDir);
    
    loader = new ConfigLoader(platformPaths);
  });

  afterEach(async () => {
    // Restore original environment
    process.env = originalEnv;

    // Cleanup temp directory
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch (error) {
      // Ignore cleanup errors
    }
  });

  describe('End-to-End Config Loading', () => {
    it('should load config with all features (templates + env vars + overrides)', async () => {
      // Setup: Create config file with templates and env var references
      const configPath = path.join(tempDir, 'full-config.json');
      const configContent = {
        logging: {
          level: 'info',
          file: '{CONFIG_DIR}/logs/${ENV_LOG_FILE}'
        },
        agent: {
          model: {
            defaultModel: '${MODEL_NAME}',
            temperature: 0.7,
            maxTokens: 4096,
            availableModels: ['gpt-5', 'claude-sonnet-4.5']
          }
        },
        plugins: {
          searchPaths: ['{SKILLS_DIR}', '{HOME}/custom-skills'],
          autoDiscover: true
        },
        tracing: {
          enabled: true,
          outputDir: '{TRACES_DIR}',
          serviceName: 'test-service'
        }
      };

      await fs.writeFile(configPath, JSON.stringify(configContent, null, 2));

      // Set environment variables
      process.env.ENV_LOG_FILE = 'app.log';
      process.env.MODEL_NAME = 'claude-opus-4';
      process.env.OPENCLAW_LOGGING_LEVEL = 'debug'; // Override

      // Load config
      const result = await loader.load(configPath);

      // Verify success
      expect(result.isSuccess()).toBe(true);
      const config = result.getValue();

      // Verify template expansion
      // With new PlatformPaths, CONFIG_DIR on Linux is ~/.config/openclaw-lite
      expect(config.logging.file).toContain('logs/app.log');
      expect(config.logging.file).toContain('openclaw-lite');
      expect(config.plugins.searchPaths[0]).toContain('/skills');
      expect(config.plugins.searchPaths[1]).toContain(os.homedir());
      expect(config.tracing.outputDir).toContain('/traces');

      // Verify env var expansion
      expect(config.agent.model.defaultModel).toBe('claude-opus-4');

      // Verify env var override
      expect(config.logging.level).toBe('debug');
    });

    it('should handle missing config file gracefully', async () => {
      const nonExistentPath = path.join(tempDir, 'nonexistent.json');

      const result = await loader.load(nonExistentPath);

      expect(result.isSuccess()).toBe(true);
      const config = result.getValue();
      
      // Should get defaults
      expect(config.logging.level).toBe('info');
      expect(config.agent.model.defaultModel).toBe('gpt-5');
      expect(config.tracing.enabled).toBe(true);
    });

    it('should save and reload config correctly', async () => {
      const configPath = path.join(tempDir, 'save-reload.json');
      
      // Create config
      const originalConfig = {
        logging: { level: 'warn' as const },
        agent: {
          model: {
            defaultModel: 'claude-sonnet-4.5',
            temperature: 0.8,
            maxTokens: 8192,
            availableModels: ['claude-sonnet-4.5']
          },
          systemPromptPath: '/custom/prompt.md'
        },
        plugins: {
          searchPaths: ['/custom/skills'],
          autoDiscover: false
        },
        tracing: {
          enabled: false,
          outputDir: '/custom/traces',
          serviceName: 'custom-service'
        }
      };

      // Save
      const saveResult = await loader.save(originalConfig, configPath);
      expect(saveResult.isSuccess()).toBe(true);

      // Reload
      const loadResult = await loader.load(configPath);
      expect(loadResult.isSuccess()).toBe(true);
      
      const reloadedConfig = loadResult.getValue();
      
      // Verify config matches
      expect(reloadedConfig.logging.level).toBe('warn');
      expect(reloadedConfig.agent.model.defaultModel).toBe('claude-sonnet-4.5');
      expect(reloadedConfig.agent.model.temperature).toBe(0.8);
      expect(reloadedConfig.agent.systemPromptPath).toBe('/custom/prompt.md');
      expect(reloadedConfig.plugins.autoDiscover).toBe(false);
      expect(reloadedConfig.tracing.enabled).toBe(false);
    });

    it('should handle validation errors with helpful messages', async () => {
      const configPath = path.join(tempDir, 'invalid.json');
      
      // Create invalid config (wrong type for temperature)
      const invalidContent = {
        logging: {
          level: 'invalid-level' // Invalid enum value
        }
      };

      await fs.writeFile(configPath, JSON.stringify(invalidContent));

      const result = await loader.load(configPath);

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.message).toContain('Configuration validation failed');
      expect(error.message).toContain('logging.level');
    });
  });

  describe('Cross-Platform Path Handling', () => {
    it('should handle paths with forward slashes', async () => {
      const configPath = path.join(tempDir, 'paths.json');
      const configContent = {
        plugins: {
          searchPaths: ['{SKILLS_DIR}/plugin1', '{SKILLS_DIR}/plugin2']
        }
      };

      await fs.writeFile(configPath, JSON.stringify(configContent));

      const result = await loader.load(configPath);
      
      expect(result.isSuccess()).toBe(true);
      const config = result.getValue();
      
      // Paths should be expanded correctly
      expect(config.plugins.searchPaths[0]).toContain('skills');
      expect(config.plugins.searchPaths[1]).toContain('skills');
    });

    it('should expand HOME consistently across platforms', async () => {
      const configPath = path.join(tempDir, 'home-path.json');
      const configContent = {
        agent: {
          systemPromptPath: '{HOME}/.openclaw/prompt.md'
        }
      };

      await fs.writeFile(configPath, JSON.stringify(configContent));

      const result = await loader.load(configPath);
      
      expect(result.isSuccess()).toBe(true);
      const config = result.getValue();
      
      // Should contain actual home directory
      expect(config.agent.systemPromptPath).toContain(os.homedir());
      expect(config.agent.systemPromptPath).toContain('.openclaw');
    });
  });

  describe('Performance', () => {
    it('should load large config files efficiently', async () => {
      const configPath = path.join(tempDir, 'large-config.json');
      
      // Create large config with many fields
      const largeConfig = {
        logging: { level: 'info' as const },
        agent: {
          model: {
            defaultModel: 'gpt-5',
            temperature: 0.7,
            maxTokens: 4096,
            availableModels: Array.from({ length: 100 }, (_, i) => `model-${i}`)
          }
        },
        plugins: {
          searchPaths: Array.from({ length: 100 }, (_, i) => `/path/to/plugin-${i}`),
          autoDiscover: true
        },
        tracing: {
          enabled: true,
          serviceName: 'openclaw-lite'
        }
      };

      await fs.writeFile(configPath, JSON.stringify(largeConfig));

      const startTime = Date.now();
      const result = await loader.load(configPath);
      const duration = Date.now() - startTime;

      expect(result.isSuccess()).toBe(true);
      expect(duration).toBeLessThan(1000); // Should load in less than 1 second
    });
  });

  describe('generateDefault', () => {
    it('should generate default config file', async () => {
      const configPath = path.join(tempDir, 'generated-default.json');

      const result = await loader.generateDefault(configPath);

      expect(result.isSuccess()).toBe(true);

      // Verify file exists and has default values
      const content = await fs.readFile(configPath, 'utf-8');
      const parsed = JSON.parse(content);
      
      expect(parsed.logging.level).toBe('info');
      expect(parsed.agent.model.defaultModel).toBe('gpt-5');
      expect(parsed.tracing.enabled).toBe(true);
    });
  });
});
