/**
 * Unit tests for ConfigLoader
 * 
 * Tests template expansion, environment variables, and config loading
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { ConfigLoader } from '../../../../src/core/config/ConfigLoader.js';
import { MockPlatformPaths } from '../../../helpers/MockPlatformPaths.js';
import os from 'os';
import path from 'path';
import fs from 'fs/promises';

describe('ConfigLoader', () => {
  let loader: ConfigLoader;
  let mockPaths: MockPlatformPaths;
  let originalEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    // Save original environment
    originalEnv = { ...process.env };

    // Create mock platform paths
    mockPaths = new MockPlatformPaths('/test/base');
    loader = new ConfigLoader(mockPaths);
  });

  afterEach(() => {
    // Restore original environment
    process.env = originalEnv;
  });

  describe('Template Expansion', () => {
    it('should expand {CONFIG_DIR} template variable', async () => {
      const testData = { path: '{CONFIG_DIR}/custom.json' };
      const expanded = (loader as any).expandTemplates(testData);
      
      expect(expanded.path).toBe('/test/base/config/custom.json');
    });

    it('should expand {DATA_DIR} template variable', async () => {
      const testData = { path: '{DATA_DIR}/storage' };
      const expanded = (loader as any).expandTemplates(testData);
      
      expect(expanded.path).toBe('/test/base/data/storage');
    });

    it('should expand {SKILLS_DIR} template variable', async () => {
      const testData = { plugins: { searchPaths: ['{SKILLS_DIR}'] } };
      const expanded = (loader as any).expandTemplates(testData);
      
      expect(expanded.plugins.searchPaths[0]).toBe('/test/base/skills');
    });

    it('should expand {TRACES_DIR} template variable', async () => {
      const testData = { tracing: { outputDir: '{TRACES_DIR}' } };
      const expanded = (loader as any).expandTemplates(testData);
      
      expect(expanded.tracing.outputDir).toBe('/test/base/traces');
    });

    it('should expand {HOME} template variable', async () => {
      const homeDir = os.homedir();
      const testData = { path: '{HOME}/.config/custom' };
      const expanded = (loader as any).expandTemplates(testData);
      
      expect(expanded.path).toBe(`${homeDir}/.config/custom`);
    });

    it('should expand multiple template variables in same value', async () => {
      const testData = { path: '{CONFIG_DIR}/data/{HOME}' };
      const expanded = (loader as any).expandTemplates(testData);
      
      expect(expanded.path).toContain('/test/base/config/data/');
      expect(expanded.path).toContain(os.homedir());
    });

    it('should expand templates in nested objects', async () => {
      const testData = { 
        a: { 
          b: { 
            c: '{CONFIG_DIR}' 
          } 
        } 
      };
      const expanded = (loader as any).expandTemplates(testData);
      
      expect(expanded.a.b.c).toBe('/test/base/config');
    });

    it('should expand templates in arrays', async () => {
      const testData = { 
        paths: ['{CONFIG_DIR}', '{DATA_DIR}'] 
      };
      const expanded = (loader as any).expandTemplates(testData);
      
      expect(expanded.paths[0]).toBe('/test/base/config');
      expect(expanded.paths[1]).toBe('/test/base/data');
    });

    it('should leave non-template strings unchanged', async () => {
      const testData = { name: 'openclaw-lite' };
      const expanded = (loader as any).expandTemplates(testData);
      
      expect(expanded.name).toBe('openclaw-lite');
    });

    it('should handle non-string values', async () => {
      const testData = { 
        count: 42,
        enabled: true,
        data: null
      };
      const expanded = (loader as any).expandTemplates(testData);
      
      expect(expanded.count).toBe(42);
      expect(expanded.enabled).toBe(true);
      expect(expanded.data).toBeNull();
    });
  });

  describe('Environment Variable Expansion', () => {
    it('should expand ${ENV_VAR} syntax', async () => {
      process.env.TEST_VAR = 'test-value';
      
      const testData = { value: '${TEST_VAR}' };
      const expanded = (loader as any).expandEnvironmentVariables(testData);
      
      expect(expanded.value).toBe('test-value');
    });

    it('should handle missing environment variable with empty string', async () => {
      const testData = { value: '${NONEXISTENT_VAR}' };
      const expanded = (loader as any).expandEnvironmentVariables(testData);
      
      expect(expanded.value).toBe('');
    });

    it('should expand multiple env vars in same value', async () => {
      process.env.VAR1 = 'foo';
      process.env.VAR2 = 'bar';
      
      const testData = { value: '${VAR1}-${VAR2}' };
      const expanded = (loader as any).expandEnvironmentVariables(testData);
      
      expect(expanded.value).toBe('foo-bar');
    });

    it('should expand env vars in nested objects', async () => {
      process.env.NESTED_VAR = 'nested-value';
      
      const testData = { a: { b: '${NESTED_VAR}' } };
      const expanded = (loader as any).expandEnvironmentVariables(testData);
      
      expect(expanded.a.b).toBe('nested-value');
    });

    it('should expand env vars in arrays', async () => {
      process.env.ARR_VAR1 = 'item1';
      process.env.ARR_VAR2 = 'item2';
      
      const testData = { items: ['${ARR_VAR1}', '${ARR_VAR2}'] };
      const expanded = (loader as any).expandEnvironmentVariables(testData);
      
      expect(expanded.items[0]).toBe('item1');
      expect(expanded.items[1]).toBe('item2');
    });

    it('should leave non-string values unchanged', async () => {
      const testData = { 
        count: 42,
        enabled: true
      };
      const expanded = (loader as any).expandEnvironmentVariables(testData);
      
      expect(expanded.count).toBe(42);
      expect(expanded.enabled).toBe(true);
    });
  });

  describe('Environment Variable Overrides', () => {
    it('should override agent.model.defaultModel from OPENCLAW_AGENT_MODEL_DEFAULT_MODEL', async () => {
      process.env.OPENCLAW_AGENT_MODEL_DEFAULT_MODEL = 'claude-opus-4';
      
      const config = {
        agent: {
          model: {
            defaultModel: 'gpt-5'
          }
        }
      };
      
      const overridden = (loader as any).applyEnvironmentOverrides(config);
      
      expect(overridden.agent.model.defaultModel).toBe('claude-opus-4');
    });

    it('should override agent.model.temperature from OPENCLAW_AGENT_MODEL_TEMPERATURE', async () => {
      process.env.OPENCLAW_AGENT_MODEL_TEMPERATURE = '0.9';
      
      const config = {
        agent: {
          model: {
            temperature: 0.7
          }
        }
      };
      
      const overridden = (loader as any).applyEnvironmentOverrides(config);
      
      expect(overridden.agent.model.temperature).toBe(0.9);
      expect(typeof overridden.agent.model.temperature).toBe('number');
    });

    it('should override agent.model.maxTokens from OPENCLAW_AGENT_MODEL_MAX_TOKENS', async () => {
      process.env.OPENCLAW_AGENT_MODEL_MAX_TOKENS = '8192';
      
      const config = {
        agent: {
          model: {
            maxTokens: 4096
          }
        }
      };
      
      const overridden = (loader as any).applyEnvironmentOverrides(config);
      
      expect(overridden.agent.model.maxTokens).toBe(8192);
    });

    it('should override logging.level from OPENCLAW_LOGGING_LEVEL', async () => {
      // Create temp config file
      const tempConfigPath = path.join(os.tmpdir(), 'test-config-logging.json');
      await fs.writeFile(tempConfigPath, JSON.stringify({
        logging: {
          level: 'info'
        }
      }));

      // Set environment variable
      process.env.OPENCLAW_LOGGING_LEVEL = 'debug';
      
      try {
        // Load config (should apply env override)
        const result = await loader.load(tempConfigPath);
        
        expect(result.isSuccess()).toBe(true);
        const config = result.getValue();
        expect(config.logging.level).toBe('debug');
      } finally {
        // Cleanup
        await fs.unlink(tempConfigPath).catch(() => {});
      }
    });

    it('should override tracing.enabled from OPENCLAW_TRACING_ENABLED', async () => {
      // Create temp config file
      const tempConfigPath = path.join(os.tmpdir(), 'test-config-tracing.json');
      await fs.writeFile(tempConfigPath, JSON.stringify({
        tracing: {
          enabled: true
        }
      }));

      // Set environment variable
      process.env.OPENCLAW_TRACING_ENABLED = 'false';
      
      try {
        // Load config (should apply env override)
        const result = await loader.load(tempConfigPath);
        
        expect(result.isSuccess()).toBe(true);
        const config = result.getValue();
        expect(config.tracing.enabled).toBe(false);
        expect(typeof config.tracing.enabled).toBe('boolean');
      } finally {
        // Cleanup
        await fs.unlink(tempConfigPath).catch(() => {});
      }
    });

    it('should create nested paths if they do not exist', async () => {
      // NOTE: This test now tests that env overrides work even when the config file 
      // doesn't have the field, relying on schema defaults + overrides
      const tempConfigPath = path.join(os.tmpdir(), 'test-config-nested.json');
      await fs.writeFile(tempConfigPath, JSON.stringify({
        // Empty object - will use schema defaults
      }));

      // Set environment variable for a valid schema path that might not be in file
      process.env.OPENCLAW_AGENT_MODEL_TEMPERATURE = '0.9';
      
      try {
        // Load config (schema provides defaults, then env overrides them)
        const result = await loader.load(tempConfigPath);
        
        expect(result.isSuccess()).toBe(true);
        const config: any = result.getValue();
        // Should have schema defaults for agent.model...
        expect(config.agent).toBeDefined();
        expect(config.agent.model).toBeDefined();
        // ...but temperature should be overridden by env var
        expect(config.agent.model.temperature).toBe(0.9);
      } finally {
        // Cleanup
        await fs.unlink(tempConfigPath).catch(() => {});
      }
    });

    it('should ignore non-OPENCLAW_ env vars for overrides', async () => {
      // Create temp config file
      const tempConfigPath = path.join(os.tmpdir(), 'test-config-ignore.json');
      await fs.writeFile(tempConfigPath, JSON.stringify({
        logging: {
          level: 'info'
        }
      }));

      // Set NON-OPENCLAW env variable (should be ignored)
      process.env.LOGGING_LEVEL = 'error';
      
      try {
        // Load config (should NOT apply non-OPENCLAW env var)
        const result = await loader.load(tempConfigPath);
        
        expect(result.isSuccess()).toBe(true);
        const config = result.getValue();
        expect(config.logging.level).toBe('info'); // Should remain 'info'
      } finally {
        // Cleanup
        await fs.unlink(tempConfigPath).catch(() => {});
      }
    });

    it('should handle boolean true value', async () => {
      process.env.OPENCLAW_TRACING_ENABLED = 'true';
      
      const config = {
        tracing: {
          enabled: false
        }
      };
      
      const overridden = (loader as any).applyEnvironmentOverrides(config);
      
      expect(overridden.tracing.enabled).toBe(true);
    });
  });

  describe('Configuration Loading', () => {
    const fixturesDir = path.join(__dirname, '../../../fixtures/configs');

    it('should load config from valid JSON file', async () => {
      const configPath = path.join(fixturesDir, 'valid/minimal.config.json');
      
      const result = await loader.load(configPath);
      
      expect(result.isSuccess()).toBe(true);
      const config = result.getValue();
      expect(config.logging.level).toBe('info');
    });

    it('should return default config when file doesn\'t exist', async () => {
      const nonExistentPath = '/nonexistent/config.json';
      
      const result = await loader.load(nonExistentPath);
      
      expect(result.isSuccess()).toBe(true);
      const config = result.getValue();
      expect(config).toBeDefined();
      expect(config.logging.level).toBe('info'); // Default value
    });

    it('should fail when JSON is malformed', async () => {
      const configPath = path.join(fixturesDir, 'invalid/malformed.json');
      
      const result = await loader.load(configPath);
      
      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error.code).toBe('INVALID_JSON');
      expect(error.message).toContain('Failed to parse config file');
    });

    it('should fail when config doesn\'t match schema', async () => {
      const configPath = path.join(fixturesDir, 'invalid/invalid-schema.json');
      
      const result = await loader.load(configPath);
      
      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.message).toContain('Configuration validation failed');
    });

    it('should expand templates in loaded config', async () => {
      const configPath = path.join(fixturesDir, 'valid/with-templates.config.json');
      
      const result = await loader.load(configPath);
      
      expect(result.isSuccess()).toBe(true);
      const config = result.getValue();
      expect(config.logging.file).toContain('/test/base/config/logs/app.log');
      expect(config.plugins.searchPaths[0]).toBe('/test/base/skills');
    });

    it('should expand environment variables in loaded config', async () => {
      process.env.LOG_LEVEL = 'warn';
      process.env.MODEL_NAME = 'claude-opus-4';
      
      const configPath = path.join(fixturesDir, 'valid/with-env-vars.config.json');
      
      const result = await loader.load(configPath);
      
      expect(result.isSuccess()).toBe(true);
      const config = result.getValue();
      expect(config.logging.level).toBe('warn');
      expect(config.agent.model.defaultModel).toBe('claude-opus-4');
    });

    it('should apply environment overrides to loaded config', async () => {
      process.env.OPENCLAW_LOGGING_LEVEL = 'error';
      
      const configPath = path.join(fixturesDir, 'valid/minimal.config.json');
      
      const result = await loader.load(configPath);
      
      expect(result.isSuccess()).toBe(true);
      const config = result.getValue();
      expect(config.logging.level).toBe('error');
    });
  });

  describe('Configuration Saving', () => {
    let tempDir: string;

    beforeEach(async () => {
      tempDir = path.join(os.tmpdir(), `openclaw-test-${Date.now()}`);
      await fs.mkdir(tempDir, { recursive: true });
    });

    afterEach(async () => {
      try {
        await fs.rm(tempDir, { recursive: true, force: true });
      } catch (error) {
        // Ignore cleanup errors
      }
    });

    it('should save config to file', async () => {
      const configPath = path.join(tempDir, 'test-config.json');
      const config = {
        logging: { level: 'debug' as const },
        agent: {
          model: {
            defaultModel: 'gpt-5',
            temperature: 0.7,
            maxTokens: 4096,
            availableModels: ['gpt-5']
          }
        },
        plugins: {
          searchPaths: [],
          autoDiscover: true
        },
        tracing: {
          enabled: true,
          serviceName: 'openclaw-lite'
        }
      };
      
      const result = await loader.save(config, configPath);
      
      expect(result.isSuccess()).toBe(true);
      
      // Verify file exists and is valid JSON
      const content = await fs.readFile(configPath, 'utf-8');
      const parsed = JSON.parse(content);
      expect(parsed.logging.level).toBe('debug');
    });

    it('should create parent directories if they don\'t exist', async () => {
      const configPath = path.join(tempDir, 'nested/dir/config.json');
      const config = {
        logging: { level: 'info' as const },
        agent: {
          model: {
            defaultModel: 'gpt-5',
            temperature: 0.7,
            maxTokens: 4096,
            availableModels: ['gpt-5']
          }
        },
        plugins: {
          searchPaths: [],
          autoDiscover: true
        },
        tracing: {
          enabled: true,
          serviceName: 'openclaw-lite'
        }
      };
      
      const result = await loader.save(config, configPath);
      
      expect(result.isSuccess()).toBe(true);
      
      // Verify file exists
      const exists = await fs.access(configPath).then(() => true).catch(() => false);
      expect(exists).toBe(true);
    });

    it('should format JSON with indentation', async () => {
      const configPath = path.join(tempDir, 'formatted-config.json');
      const config = {
        logging: { level: 'info' as const },
        agent: {
          model: {
            defaultModel: 'gpt-5',
            temperature: 0.7,
            maxTokens: 4096,
            availableModels: ['gpt-5']
          }
        },
        plugins: {
          searchPaths: [],
          autoDiscover: true
        },
        tracing: {
          enabled: true,
          serviceName: 'openclaw-lite'
        }
      };
      
      await loader.save(config, configPath);
      
      const content = await fs.readFile(configPath, 'utf-8');
      
      // Check for indentation (2 spaces)
      expect(content).toContain('  "logging"');
      expect(content).toContain('    "level"');
    });
  });

  describe('Precedence Rules', () => {
    it('should apply precedence: defaults < file < env vars', async () => {
      // Setup: file has warn, env has debug
      process.env.OPENCLAW_LOGGING_LEVEL = 'debug';
      
      const configPath = path.join(__dirname, '../../fixtures/configs/valid/minimal.config.json');
      
      const result = await loader.load(configPath);
      
      expect(result.isSuccess()).toBe(true);
      const config = result.getValue();
      
      // Env var should win
      expect(config.logging.level).toBe('debug');
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty config file', async () => {
      const tempDir = path.join(os.tmpdir(), `openclaw-test-${Date.now()}`);
      await fs.mkdir(tempDir, { recursive: true });
      
      const emptyConfigPath = path.join(tempDir, 'empty.json');
      await fs.writeFile(emptyConfigPath, '{}');
      
      const result = await loader.load(emptyConfigPath);
      
      expect(result.isSuccess()).toBe(true);
      const config = result.getValue();
      expect(config).toBeDefined();
      expect(config.logging.level).toBe('info'); // Default
      
      await fs.rm(tempDir, { recursive: true, force: true });
    });

    it('should ignore unknown fields in config', async () => {
      const tempDir = path.join(os.tmpdir(), `openclaw-test-${Date.now()}`);
      await fs.mkdir(tempDir, { recursive: true });
      
      const configPath = path.join(tempDir, 'extra-fields.json');
      await fs.writeFile(configPath, JSON.stringify({
        logging: { level: 'info' },
        unknownField: 'should be ignored'
      }));
      
      const result = await loader.load(configPath);
      
      expect(result.isSuccess()).toBe(true);
      
      await fs.rm(tempDir, { recursive: true, force: true });
    });

    it('should handle template variable in non-string field', async () => {
      const testData = { 
        count: 42,  // Not a string
        path: '{CONFIG_DIR}'
      };
      
      const expanded = (loader as any).expandTemplates(testData);
      
      expect(expanded.count).toBe(42); // Unchanged
      expect(expanded.path).toContain('/test/base/config'); // Expanded
    });

    it('should sanitize null bytes from expanded env vars', () => {
      process.env['OPENCLAW_TEST_NULL'] = 'safe\x00dangerous';
      
      const result = (loader as any).expandEnvironmentString('${OPENCLAW_TEST_NULL}');
      
      expect(result).toBe('safedangerous');
      expect(result).not.toContain('\x00');
      
      delete process.env['OPENCLAW_TEST_NULL'];
    });

    it('should sanitize control characters from expanded env vars', () => {
      process.env['OPENCLAW_TEST_CTRL'] = 'path\x07\x08value';
      
      const result = (loader as any).expandEnvironmentString('${OPENCLAW_TEST_CTRL}');
      
      expect(result).toBe('pathvalue');
      
      delete process.env['OPENCLAW_TEST_CTRL'];
    });

    it('should preserve tabs and newlines in expanded env vars', () => {
      process.env['OPENCLAW_TEST_WS'] = 'line1\nline2\ttab';
      
      const result = (loader as any).expandEnvironmentString('${OPENCLAW_TEST_WS}');
      
      expect(result).toBe('line1\nline2\ttab');
      
      delete process.env['OPENCLAW_TEST_WS'];
    });
  });
});
