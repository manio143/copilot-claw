/**
 * Basic Spawn Example
 * Demonstrates spawning a sub-agent with automatic model selection
 * 
 * Run: npm run build && node dist/examples/sub-agents/basic-spawn.js
 */

import { Container, Tokens } from '../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../src/composition/bootstrap.js';
import { SubAgentManager } from '../../src/agent/sub-agents/SubAgentManager.js';

async function main() {
  try {
    console.log('=== Basic Spawn Example ===\n');

    // Bootstrap the system
    console.log('Bootstrapping system...');
    await bootstrap();
    console.log('✓ System ready\n');

    // Resolve SubAgentManager
    const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

    // Example 1: Simple calculation
    console.log('Example 1: Simple Calculation');
    console.log('------------------------------');
    const result1 = await manager.spawn({
      task: 'Calculate the factorial of 10',
      label: 'factorial-calculator',
    });

    console.log('Agent ID:', result1.agentId);
    console.log('Model used:', result1.model);
    console.log('Response:', result1.response);
    console.log('Tokens used:', result1.tokensUsed);
    console.log('Duration:', result1.duration, 'ms\n');

    // Example 2: Code analysis
    console.log('Example 2: Code Analysis');
    console.log('------------------------');
    const result2 = await manager.spawn({
      task: 'Analyze this code snippet for potential issues: function login(user, pass) { if (user == "admin" && pass == "123") return true; }',
      label: 'code-analyzer',
    });

    console.log('Agent ID:', result2.agentId);
    console.log('Model used:', result2.model);
    console.log('Response:', result2.response);
    console.log('Tokens used:', result2.tokensUsed);
    console.log('Duration:', result2.duration, 'ms\n');

    // Example 3: With context
    console.log('Example 3: With Initial Context');
    console.log('-------------------------------');
    const result3 = await manager.spawn({
      task: 'Review this implementation',
      context: [
        { role: 'system', content: 'You are a senior code reviewer' },
        { role: 'user', content: 'Here is the code: function sort(arr) { return arr.sort(); }' },
      ],
      label: 'code-reviewer',
    });

    console.log('Agent ID:', result3.agentId);
    console.log('Model used:', result3.model);
    console.log('Response:', result3.response);
    console.log('Tokens used:', result3.tokensUsed);
    console.log('Duration:', result3.duration, 'ms\n');

    console.log('=== All examples completed successfully ===');
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  } finally {
    shutdown();
  }
}

main();
