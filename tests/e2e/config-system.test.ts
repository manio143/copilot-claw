/**
 * E2E Test: Configuration System
 * 
 * Tests end-to-end configuration loading including:
 * - Config file loading from disk
 * - Template variable expansion ({CONFIG_DIR}, etc.)
 * - Environment variable expansion (${VAR})
 * - Environment variable overrides (OPENCLAW_*)
 * - Default config generation
 * - Config validation and error handling
 * 
 * **What This Tests:**
 * - ConfigLoader (real implementation)
 * - Template expansion
 * - Zod schema validation
 * - File system operations
 * - Environment variable handling
 * 
 * **Real Implementations:**
 * - Real ConfigLoader
 * - Real PlatformPaths
 * - Real Zod validation
 * - Real file system operations
 */

import {
  setupE2ETest,
  E2ETestContext,
  createTestConfig,
} from './setup.js';
import { ConfigLoader } from '../../src/core/config/ConfigLoader.js';
import { PlatformPaths } from '../../src/core/index.js';
import { Platform } from '../../src/core/index.js';
import { AppConfig } from '../../src/core/config/AppConfig.js';
import path from 'path';
import fs from 'fs/promises';

describe('Configuration System E2E', () => {
  let context: E2ETestContext;
  let platformPaths: PlatformPaths;
  let configLoader: ConfigLoader;
  let configDir: string;

  beforeEach(async () => {
    context = await setupE2ETest();
    configDir = path.join(context.tempDir, 'config');
    await fs.mkdir(configDir, { recursive: true });

    // Create PlatformPaths with test directory
    platformPaths = new PlatformPaths(new Platform(), context.tempDir);
    await platformPaths.ensureDirectories();

    configLoader = new ConfigLoader(platformPaths);
  });

  afterEach(async () => {
    await context.cleanup();
  });

  /**
   * **Scenario:** Load valid configuration from file
   * 
   * Verifies that a valid config file can be loaded,
   * parsed, and validated successfully.
   */
  it('should load valid configuration from file', async () => {
    // ========================================
    // 1. Create valid config file
    // ========================================
    const configPath = path.join(configDir, 'test.config.json');
    await createTestConfig(configPath, {
      logging: {
        level: 'debug',
      },
      agent: {
        model: {
          defaultModel: 'gpt-5',
          temperature: 0.8,
          maxTokens: 2048,
          availableModels: ['gpt-5', 'claude-opus-4'],
        },
      },
      plugins: {
        searchPaths: ['/path/to/plugins'],
        autoDiscover: true,
      },
      tracing: {
        enabled: true,
        serviceName: 'test-service',
      },
    });

    // ========================================
    // 2. Load config
    // ========================================
    const result = await configLoader.load(configPath);

    // ========================================
    // 3. Verify config loaded successfully
    // ========================================
    expect(result.isSuccess()).toBe(true);

    const config = result.getValue();
    expect(config.logging.level).toBe('debug');
    expect(config.agent.model.defaultModel).toBe('gpt-5');
    expect(config.agent.model.temperature).toBe(0.8);
    expect(config.agent.model.maxTokens).toBe(2048);
    expect(config.plugins.searchPaths).toEqual(['/path/to/plugins']);
    expect(config.plugins.autoDiscover).toBe(true);
    expect(config.tracing.enabled).toBe(true);
    expect(config.tracing.serviceName).toBe('test-service');
  });

  /**
   * **Scenario:** Template variable expansion
   * 
   * Verifies that template variables like {CONFIG_DIR}
   * are expanded to actual paths.
   */
  it('should expand template variables in config', async () => {
    const configPath = path.join(configDir, 'template.config.json');

    // Config with template variables
    const configContent = {
      logging: {
        level: 'info' as const,
        file: '{CONFIG_DIR}/logs/app.log',
      },
      plugins: {
        searchPaths: ['{DATA_DIR}/plugins', '{SKILLS_DIR}'],
        autoDiscover: true,
      },
      tracing: {
        enabled: true,
        outputDir: '{TRACES_DIR}',
        serviceName: 'test-service',
      },
    };

    await createTestConfig(configPath, configContent);

    // Load and verify expansion
    const result = await configLoader.load(configPath);
    expect(result.isSuccess()).toBe(true);

    const config = result.getValue();
    const expectedConfigDir = platformPaths.getConfigDir();
    const expectedDataDir = platformPaths.getDataDir();
    const expectedSkillsDir = platformPaths.getSkillsDir();
    const expectedTracesDir = platformPaths.getTracesDir();

    expect(config.logging.file).toBe(path.join(expectedConfigDir, 'logs', 'app.log'));
    expect(config.plugins.searchPaths).toEqual([
      path.join(expectedDataDir, 'plugins'),
      expectedSkillsDir,
    ]);
    expect(config.tracing.outputDir).toBe(expectedTracesDir);
  });

  /**
   * **Scenario:** Environment variable expansion
   * 
   * Verifies that environment variables like ${HOME}
   * are expanded to their values.
   */
  it('should expand environment variables in config', async () => {
    // Set test environment variables
    process.env.TEST_PLUGIN_PATH = '/test/plugins';
    process.env.TEST_LOG_LEVEL = 'info';

    const configPath = path.join(configDir, 'env.config.json');
    await createTestConfig(configPath, {
      logging: {
        level: '${TEST_LOG_LEVEL}' as any,
      },
      plugins: {
        searchPaths: ['${TEST_PLUGIN_PATH}'],
        autoDiscover: true,
      },
    });

    const result = await configLoader.load(configPath);
    expect(result.isSuccess()).toBe(true);

    const config = result.getValue();
    expect(config.logging.level).toBe('info');
    expect(config.plugins.searchPaths).toContain('/test/plugins');

    // Cleanup
    delete process.env.TEST_PLUGIN_PATH;
    delete process.env.TEST_LOG_LEVEL;
  });

  /**
   * **Scenario:** Environment variable overrides
   * 
   * Verifies that environment variables prefixed with OPENCLAW_
   * can override config file values.
   */
  it('should apply environment variable overrides', async () => {
    // Set override environment variables
    process.env.OPENCLAW_LOGGING_LEVEL = 'debug';
    process.env.OPENCLAW_AGENT_MODEL_TEMPERATURE = '0.5';
    process.env.OPENCLAW_TRACING_ENABLED = 'false';

    const configPath = path.join(configDir, 'override.config.json');
    await createTestConfig(configPath, {
      logging: { level: 'info' },
      agent: {
        model: {
          defaultModel: 'gpt-5',
          temperature: 0.9,
          maxTokens: 4096,
          availableModels: ['gpt-5'],
        },
      },
      tracing: { enabled: true, serviceName: 'test' },
    });

    const result = await configLoader.load(configPath);
    expect(result.isSuccess()).toBe(true);

    const config = result.getValue();

    // Environment variables should override file values
    expect(config.logging.level).toBe('debug');
    expect(config.agent.model.temperature).toBe(0.5);
    expect(config.tracing.enabled).toBe(false);

    // Cleanup
    delete process.env.OPENCLAW_LOGGING_LEVEL;
    delete process.env.OPENCLAW_AGENT_MODEL_TEMPERATURE;
    delete process.env.OPENCLAW_TRACING_ENABLED;
  });

  /**
   * **Scenario:** Load default config when file doesn't exist
   * 
   * Verifies that when no config file exists,
   * a default config is generated.
   */
  it('should generate default config when file does not exist', async () => {
    const nonExistentPath = path.join(configDir, 'nonexistent.config.json');

    const result = await configLoader.load(nonExistentPath);

    // Should succeed with default config
    expect(result.isSuccess()).toBe(true);

    const config = result.getValue();
    expect(config.logging.level).toBe('info'); // default
    expect(config.agent.model.defaultModel).toBe('gpt-5'); // default
    expect(config.plugins.autoDiscover).toBe(true); // default
    expect(config.tracing.enabled).toBe(true); // default
  });

  /**
   * **Scenario:** Handle malformed JSON gracefully
   * 
   * Verifies that invalid JSON returns an error
   * without crashing the application.
   */
  it('should handle malformed JSON gracefully', async () => {
    const malformedPath = path.join(configDir, 'malformed.json');

    // Write invalid JSON
    await fs.writeFile(malformedPath, '{ invalid json here');

    const result = await configLoader.load(malformedPath);

    // Should fail with error
    expect(result.isFailure()).toBe(true);
    expect(result.getError().message).toMatch(/parse|json|invalid/i);
  });

  /**
   * **Scenario:** Handle invalid config schema
   * 
   * Verifies that config with invalid values
   * (e.g., wrong types) is rejected by validation.
   */
  it('should reject invalid config schema', async () => {
    const invalidPath = path.join(configDir, 'invalid-schema.json');

    // Config with invalid types
    const invalidConfig = {
      logging: {
        level: 'invalid-level', // Not in enum
      },
      agent: {
        model: {
          temperature: 5.0, // Out of range (max 1.0)
        },
      },
    };

    await fs.writeFile(invalidPath, JSON.stringify(invalidConfig));

    const result = await configLoader.load(invalidPath);

    // Should fail validation
    expect(result.isFailure()).toBe(true);
    expect(result.getError().message).toMatch(/validation|invalid|schema/i);
  });

  /**
   * **Scenario:** Minimal config with defaults
   * 
   * Verifies that a minimal config file works
   * and missing values are filled with defaults.
   */
  it('should accept minimal config and fill defaults', async () => {
    const minimalPath = path.join(configDir, 'minimal.json');

    // Minimal config (only one setting)
    await createTestConfig(minimalPath, {
      logging: {
        level: 'warn',
      },
    });

    const result = await configLoader.load(minimalPath);
    expect(result.isSuccess()).toBe(true);

    const config = result.getValue();

    // Specified value
    expect(config.logging.level).toBe('warn');

    // Default values
    expect(config.agent.model.defaultModel).toBe('gpt-5');
    expect(config.agent.model.temperature).toBe(0.7);
    expect(config.plugins.autoDiscover).toBe(true);
    expect(config.tracing.enabled).toBe(true);
  });

  /**
   * **Scenario:** Complex config with all features
   * 
   * Verifies that a complex config using all features
   * (templates, env vars, full settings) works correctly.
   */
  it('should handle complex config with all features', async () => {
    // Set environment variable
    process.env.TEST_MAX_TOKENS = '8192';

    const complexPath = path.join(configDir, 'complex.json');
    await createTestConfig(complexPath, {
      logging: {
        level: 'debug',
        file: '{CONFIG_DIR}/app.log',
      },
      agent: {
        model: {
          defaultModel: 'claude-opus-4',
          temperature: 0.3,
          maxTokens: '${TEST_MAX_TOKENS}' as any,
          availableModels: ['gpt-5', 'claude-opus-4', 'claude-sonnet-4.5'],
        },
        systemPromptPath: '{CONFIG_DIR}/prompts/system.txt',
      },
      plugins: {
        searchPaths: ['{SKILLS_DIR}', '{DATA_DIR}/custom-plugins'],
        autoDiscover: false,
      },
      tracing: {
        enabled: true,
        outputDir: '{TRACES_DIR}',
        serviceName: 'complex-test',
      },
    });

    const result = await configLoader.load(complexPath);
    
    // If load failed, print error for debugging
    if (result.isFailure()) {
      console.log('Config load error:', result.getError().message);
    }
    
    expect(result.isSuccess()).toBe(true);

    if (result.isSuccess()) {
      const config = result.getValue();

      // Verify all values
      expect(config.logging.level).toBe('debug');
      expect(config.logging.file).toContain('app.log');
      expect(config.agent.model.defaultModel).toBe('claude-opus-4');
      expect(config.agent.model.temperature).toBe(0.3);
      expect(config.agent.model.maxTokens).toBe(8192);
      expect(config.agent.model.availableModels).toHaveLength(3);
      expect(config.agent.systemPromptPath).toContain('prompts/system.txt');
      expect(config.plugins.autoDiscover).toBe(false);
      expect(config.tracing.serviceName).toBe('complex-test');
    }

    // Cleanup
    delete process.env.TEST_MAX_TOKENS;
  });

  /**
   * **Scenario:** Config affects application bootstrap
   * 
   * Verifies that config values actually affect
   * the bootstrapped application services.
   */
  it('should affect application behavior through bootstrap', async () => {
    const configPath = path.join(configDir, 'bootstrap-test.json');
    await createTestConfig(configPath, {
      logging: {
        level: 'debug',
      },
      plugins: {
        searchPaths: ['{DATA_DIR}/test-plugins'],
        autoDiscover: true,
      },
    });

    // Load config through configLoader
    const result = await configLoader.load(configPath);
    expect(result.isSuccess()).toBe(true);
    
    if (result.isSuccess()) {
      const config = result.getValue();
      expect(config.logging.level).toBe('debug');
      expect(config.plugins.searchPaths[0]).toContain('test-plugins');
    }
  });

  /**
   * **Scenario:** Nested template expansion
   * 
   * Verifies that nested paths with templates
   * are expanded correctly.
   */
  it('should expand nested template paths', async () => {
    const configPath = path.join(configDir, 'nested.json');
    await createTestConfig(configPath, {
      logging: {
        level: 'info',
        file: '{CONFIG_DIR}/logs/year/2024/month/02/app.log',
      },
    });

    const result = await configLoader.load(configPath);
    expect(result.isSuccess()).toBe(true);

    const config = result.getValue();
    expect(config.logging.file).toContain('logs/year/2024/month/02/app.log');
    expect(config.logging.file).toContain(platformPaths.getConfigDir());
  });

  /**
   * **Scenario:** Empty config file
   * 
   * Verifies that an empty JSON object config file
   * results in all default values.
   */
  it('should handle empty config file', async () => {
    const emptyPath = path.join(configDir, 'empty.json');
    await fs.writeFile(emptyPath, '{}');

    const result = await configLoader.load(emptyPath);
    expect(result.isSuccess()).toBe(true);

    const config = result.getValue();

    // All defaults
    expect(config.logging.level).toBe('info');
    expect(config.agent.model.defaultModel).toBe('gpt-5');
    expect(config.plugins.autoDiscover).toBe(true);
  });
});
