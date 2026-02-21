#!/usr/bin/env node

/**
 * Performance test script
 * Tests memory usage and response time
 */

import { bootstrap } from '../dist/composition/index.js';
import { Container, Tokens } from '../dist/composition/Container.js';
import { ICopilotClient } from '../dist/agent/domain/interfaces/ICopilotClient.js';
import { BasicAgentSession } from '../dist/agent/infrastructure/BasicAgentSession.js';

async function main() {
  console.log('=== OpenClaw-Lite Performance Test ===\n');
  
  // Bootstrap
  await bootstrap();
  
  const copilotClient = Container.resolve(Tokens.ICopilotClient);
  const logger = Container.resolve(Tokens.ILogger);
  const tracer = Container.resolve(Tokens.ITracer);
  const eventBus = Container.resolve(Tokens.IEventBus);
  
  // Create session
  const session = new BasicAgentSession(
    copilotClient,
    logger,
    tracer,
    eventBus,
    { model: 'gpt-5', temperature: 0.7, maxTokens: 4096 }
  );
  
  // Measure initial memory
  const memBefore = process.memoryUsage();
  console.log(`Memory before: RSS=${(memBefore.rss / 1024 / 1024).toFixed(2)} MB\n`);
  
  // Start session
  await session.start();
  
  // Send messages
  const messages = [
    'What is 2 + 2?',
    'What is 10 * 5?',
    'What is 100 / 4?',
    'What is the capital of France?',
    'Write a haiku about TypeScript',
  ];
  
  console.log(`Sending ${messages.length} messages...\n`);
  const startTime = Date.now();
  
  for (let i = 0; i < messages.length; i++) {
    const msgStart = Date.now();
    const result = await session.sendMessage(messages[i]);
    const msgDuration = Date.now() - msgStart;
    
    if (result.isSuccess()) {
      const response = result.getValue();
      console.log(`[${i+1}] Query: ${messages[i]}`);
      console.log(`    Response: ${response.substring(0, 50)}...`);
      console.log(`    Duration: ${msgDuration}ms\n`);
    } else {
      console.error(`[${i+1}] ERROR: ${result.getError().message}\n`);
    }
  }
  
  const totalDuration = Date.now() - startTime;
  
  // Measure final memory
  const memAfter = process.memoryUsage();
  console.log(`\n=== Results ===`);
  console.log(`Total duration: ${totalDuration}ms`);
  console.log(`Average per message: ${(totalDuration / messages.length).toFixed(0)}ms`);
  console.log(`Memory after: RSS=${(memAfter.rss / 1024 / 1024).toFixed(2)} MB`);
  console.log(`Memory delta: ${((memAfter.rss - memBefore.rss) / 1024 / 1024).toFixed(2)} MB`);
  
  // End session
  await session.end();
  
  console.log('\n✅ Performance test complete');
}

main().catch(console.error);
