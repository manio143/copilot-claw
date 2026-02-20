/**
 * Debug test for environment overrides
 */

import { ConfigLoader } from './src/core/config/ConfigLoader';
import { PlatformPaths } from './src/core/infrastructure/PlatformPaths';

async function main() {
  console.log('=== Debug Environment Overrides ===\n');

  const platformPaths = new PlatformPaths();
  const loader = new ConfigLoader(platformPaths);

  // Set environment variables
  process.env.OPENCLAW_LOGGING_LEVEL = 'debug';
  process.env.OPENCLAW_AGENT_MODEL_TEMPERATURE = '0.9';
  process.env.OPENCLAW_AGENT_MODEL_MAX_TOKENS = '8192';
  
  console.log('Environment variables set:');
  console.log('  OPENCLAW_LOGGING_LEVEL =', process.env.OPENCLAW_LOGGING_LEVEL);
  console.log('  OPENCLAW_AGENT_MODEL_TEMPERATURE =', process.env.OPENCLAW_AGENT_MODEL_TEMPERATURE);
  console.log('  OPENCLAW_AGENT_MODEL_MAX_TOKENS =', process.env.OPENCLAW_AGENT_MODEL_MAX_TOKENS);
  console.log();

  // Test applyEnvironmentOverrides directly
  const testConfig = {
    logging: { level: 'info' },
    agent: {
      model: {
        defaultModel: 'gpt-5',
        temperature: 0.7,
        maxTokens: 4096
      }
    }
  };

  console.log('Before overrides:', JSON.stringify(testConfig, null, 2));
  
  const overridden = (loader as any).applyEnvironmentOverrides(testConfig);
  
  console.log('\nAfter overrides:', JSON.stringify(overridden, null, 2));
  
  console.log('\nChecking specific values:');
  console.log('  logging.level:', overridden.logging.level, '(expected: debug)');
  console.log('  agent.model.temperature:', overridden.agent.model.temperature, '(expected: 0.9)');
  console.log('  agent.model.maxTokens:', overridden.agent.model.maxTokens, '(expected: 8192)');
}

main().catch(console.error);
