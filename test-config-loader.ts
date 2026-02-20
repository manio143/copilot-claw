/**
 * Manual test script for ConfigLoader
 * Run with: npx ts-node test-config-loader.ts
 */

import { ConfigLoader } from './src/core/config/ConfigLoader';
import { PlatformPaths } from './src/core/infrastructure/PlatformPaths';
import path from 'path';
import os from 'os';

async function main() {
  console.log('=== ConfigLoader Manual Test ===\n');

  // Setup
  const platformPaths = new PlatformPaths();
  const loader = new ConfigLoader(platformPaths);

  // Test 1: Template expansion
  console.log('Test 1: Template Expansion');
  const testData = {
    path: '{CONFIG_DIR}/test.json',
    skills: '{SKILLS_DIR}',
    home: '{HOME}'
  };
  const expanded = (loader as any).expandTemplates(testData);
  console.log('Input:', testData);
  console.log('Output:', expanded);
  console.log('✅ Templates expanded\n');

  // Test 2: Environment variable expansion
  console.log('Test 2: Environment Variable Expansion');
  process.env.TEST_VAR = 'test-value';
  const envData = {
    value: '${TEST_VAR}',
    missing: '${NONEXISTENT}'
  };
  const envExpanded = (loader as any).expandEnvironmentVariables(envData);
  console.log('Input:', envData);
  console.log('Output:', envExpanded);
  console.log('✅ Env vars expanded\n');

  // Test 3: Load default config
  console.log('Test 3: Load Config (defaults)');
  const result = await loader.load('/nonexistent/config.json');
  if (result.isSuccess()) {
    const config = result.getValue();
    console.log('Loaded config:', JSON.stringify(config, null, 2).substring(0, 200) + '...');
    console.log('✅ Default config loaded\n');
  } else {
    console.error('❌ Failed to load config:', result.getError().message);
  }

  // Test 4: Load fixture config with templates
  console.log('Test 4: Load Config with Templates');
  const fixtureConfigPath = path.join(__dirname, 'tests/fixtures/configs/valid/with-templates.config.json');
  const fixtureResult = await loader.load(fixtureConfigPath);
  if (fixtureResult.isSuccess()) {
    const config = fixtureResult.getValue();
    console.log('Loaded config logging.file:', config.logging.file);
    console.log('✅ Config with templates loaded\n');
  } else {
    console.error('❌ Failed to load fixture config:', fixtureResult.getError().message);
  }

  // Test 5: Environment variable overrides
  console.log('Test 5: Environment Variable Overrides');
  process.env.OPENCLAW_LOGGING_LEVEL = 'debug';
  process.env.OPENCLAW_AGENT_MODEL_TEMPERATURE = '0.9';
  
  const overrideResult = await loader.load('/nonexistent/config.json');
  if (overrideResult.isSuccess()) {
    const config = overrideResult.getValue();
    console.log('Logging level (from OPENCLAW_LOGGING_LEVEL):', config.logging.level);
    console.log('Temperature (from OPENCLAW_AGENT_MODEL_TEMPERATURE):', config.agent.model.temperature);
    console.log('✅ Environment overrides applied\n');
  } else {
    console.error('❌ Failed:', overrideResult.getError().message);
  }

  // Test 6: Save config
  console.log('Test 6: Save Config');
  const tempConfigPath = path.join(os.tmpdir(), 'test-config.json');
  const saveResult = await loader.save({
    logging: { level: 'warn' as const },
    agent: {
      model: {
        defaultModel: 'claude-sonnet-4.5',
        temperature: 0.8,
        maxTokens: 8192,
        availableModels: ['claude-sonnet-4.5']
      }
    },
    plugins: {
      searchPaths: [],
      autoDiscover: true
    },
    tracing: {
      enabled: true,
      serviceName: 'test'
    }
  }, tempConfigPath);
  
  if (saveResult.isSuccess()) {
    console.log('Config saved to:', tempConfigPath);
    console.log('✅ Config saved successfully\n');
  } else {
    console.error('❌ Failed to save:', saveResult.getError().message);
  }

  console.log('=== All Tests Completed ===');
}

main().catch(console.error);
