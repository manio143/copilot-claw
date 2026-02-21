#!/usr/bin/env node
/**
 * Manual benchmark for tracing overhead
 * Run with: npm run benchmark:tracing
 */

import 'reflect-metadata';
import { Container, Tokens } from '../src/composition/Container.js';
import { bootstrap } from '../src/composition/bootstrap.js';
import { ITracer } from '../src/core/interfaces/ITracer.js';
import { PluginOrchestrator } from '../src/plugins/application/PluginOrchestrator.js';

async function benchmarkTracingOverhead() {
  console.log('🏃 Benchmarking tracing overhead...\n');
  
  const config = {
    logging: { level: 'error' as const },
    agent: {
      model: {
        defaultModel: 'gpt-5',
        temperature: 0.7,
        maxTokens: 4096,
        availableModels: ['gpt-5']
      }
    },
    plugins: { searchPaths: [], autoDiscover: false },
    tracing: { enabled: true, serviceName: 'benchmark' }
  };
  
  // Warmup
  await bootstrap(config);
  const orch = Container.resolve<PluginOrchestrator>(Tokens.IPluginOrchestrator);
  await orch.discoverAndLoadAll();
  
  // Measure with tracing
  const tracedTimes: number[] = [];
  for (let i = 0; i < 10; i++) {
    Container.reset();
    await bootstrap(config);
    const orch = Container.resolve<PluginOrchestrator>(Tokens.IPluginOrchestrator);
    
    const start = process.hrtime.bigint();
    await orch.discoverAndLoadAll();
    const end = process.hrtime.bigint();
    
    tracedTimes.push(Number(end - start) / 1_000_000);
  }
  
  const avgTraced = average(tracedTimes);
  
  console.log('✅ Benchmark complete');
  console.log(`Average plugin discovery time: ${avgTraced.toFixed(2)}ms`);
  console.log(`\nNote: This is a baseline measurement, not a pass/fail test.`);
}

function average(nums: number[]): number {
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

benchmarkTracingOverhead().catch(console.error);
