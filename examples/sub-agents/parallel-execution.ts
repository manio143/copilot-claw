/**
 * Parallel Execution Example
 * Demonstrates spawning multiple sub-agents in parallel
 * 
 * Run: npm run build && node dist/examples/sub-agents/parallel-execution.js
 */

import { Container, Tokens } from '../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../src/composition/bootstrap.js';
import { SubAgentManager } from '../../src/agent/sub-agents/SubAgentManager.js';

async function main() {
  try {
    console.log('=== Parallel Execution Example ===\n');

    // Bootstrap
    console.log('Bootstrapping system...');
    await bootstrap();
    console.log('✓ System ready\n');

    const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

    // Example 1: Code Analysis Pipeline
    console.log('Example 1: Parallel Code Analysis');
    console.log('----------------------------------');

    const codeAnalysisTasks = [
      {
        task: 'Check this code for security issues: function login(user, pass) { if (user == pass) return true; }',
        label: 'security-analyzer',
      },
      {
        task: 'Check this code for performance issues: function search(arr, target) { for (let i = 0; i < arr.length; i++) { for (let j = 0; j < arr.length; j++) { if (arr[i] === target) return i; } } }',
        label: 'performance-analyzer',
      },
      {
        task: 'Check this code for style issues: function calc(x,y){return x+y}',
        label: 'style-analyzer',
      },
    ];

    console.log('Spawning 3 analyzers in parallel...');
    const startTime1 = Date.now();

    const codeResults = await manager.spawnMultiple(codeAnalysisTasks);

    const duration1 = Date.now() - startTime1;

    codeResults.forEach((result, i) => {
      console.log(`\n${i + 1}. ${codeAnalysisTasks[i].label}`);
      console.log('   Model:', result.model);
      console.log('   Tokens:', result.tokensUsed);
      console.log('   Response:', result.response.substring(0, 100) + '...');
    });

    console.log(`\n✓ Total duration: ${duration1}ms`);
    console.log(`  Average per task: ${(duration1 / codeResults.length).toFixed(0)}ms\n`);

    // Example 2: Research Aggregation
    console.log('Example 2: Parallel Research Aggregation');
    console.log('----------------------------------------');

    const researchTasks = [
      { task: 'What are the benefits of TypeScript?', label: 'typescript-research' },
      { task: 'What are the benefits of REST APIs?', label: 'rest-research' },
      { task: 'What are the benefits of microservices?', label: 'microservices-research' },
      { task: 'What are the benefits of Docker?', label: 'docker-research' },
    ];

    console.log('Spawning 4 researchers in parallel...');
    const startTime2 = Date.now();

    const researchResults = await manager.spawnMultiple(researchTasks);

    const duration2 = Date.now() - startTime2;

    console.log('\nResearch Results:');
    researchResults.forEach((result, i) => {
      console.log(`\n${i + 1}. ${researchTasks[i].label}`);
      console.log('   ', result.response.substring(0, 80) + '...');
    });

    console.log(`\n✓ Total duration: ${duration2}ms`);
    console.log(`  Average per task: ${(duration2 / researchResults.length).toFixed(0)}ms\n`);

    // Example 3: Performance Comparison
    console.log('Example 3: Sequential vs Parallel Performance');
    console.log('---------------------------------------------');

    const simpleTasks = [
      { task: 'Calculate 5!', label: 'calc-1' },
      { task: 'Calculate 6!', label: 'calc-2' },
      { task: 'Calculate 7!', label: 'calc-3' },
    ];

    // Parallel execution
    console.log('Running 3 tasks in parallel...');
    const parallelStart = Date.now();
    await manager.spawnMultiple(simpleTasks);
    const parallelDuration = Date.now() - parallelStart;

    // Sequential execution
    console.log('Running 3 tasks sequentially...');
    const sequentialStart = Date.now();
    for (const task of simpleTasks) {
      await manager.spawn(task);
    }
    const sequentialDuration = Date.now() - sequentialStart;

    console.log('\nPerformance Comparison:');
    console.log('  Parallel:   ', parallelDuration, 'ms');
    console.log('  Sequential: ', sequentialDuration, 'ms');
    console.log('  Speedup:    ', (sequentialDuration / parallelDuration).toFixed(2) + 'x');

    console.log('\n=== All parallel execution examples completed ===');
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  } finally {
    shutdown();
  }
}

main();
