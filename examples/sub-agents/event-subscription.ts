/**
 * Event Subscription Example
 * Demonstrates subscribing to sub-agent events for monitoring
 * 
 * Run: npm run build && node dist/examples/sub-agents/event-subscription.js
 */

import { Container, Tokens } from '../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../src/composition/bootstrap.js';
import { SubAgentManager } from '../../src/agent/sub-agents/SubAgentManager.js';
import { IEventBus } from '../../src/core/events/IEventBus.js';
import {
  SubAgentSpawnedEvent,
  SubAgentCompletedEvent,
  SubAgentFailedEvent,
  SubAgentForkedEvent,
} from '../../src/agent/sub-agents/events.js';
import {
  ContextCompactedEvent,
  MemoryExtractedEvent,
} from '../../src/agent/context/events.js';

// Event statistics
const stats = {
  spawned: 0,
  completed: 0,
  failed: 0,
  forked: 0,
  compacted: 0,
  totalTokens: 0,
  totalDuration: 0,
};

async function main() {
  try {
    console.log('=== Event Subscription Example ===\n');

    // Bootstrap
    console.log('Bootstrapping system...');
    await bootstrap();
    console.log('✓ System ready\n');

    const eventBus = Container.resolve<IEventBus>(Tokens.EventBus);
    const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

    // Subscribe to spawn events
    eventBus.subscribe(SubAgentSpawnedEvent, async (event) => {
      stats.spawned++;
      console.log(`🚀 [SPAWN] Agent ${event.agentId}`);
      console.log(`   Task: ${event.task.substring(0, 50)}...`);
      console.log(`   Model: ${event.model}`);
      console.log(`   Label: ${event.label || 'none'}`);
      console.log();
    });

    // Subscribe to completion events
    eventBus.subscribe(SubAgentCompletedEvent, async (event) => {
      stats.completed++;
      stats.totalTokens += event.tokensUsed;
      stats.totalDuration += event.duration;
      console.log(`✅ [COMPLETE] Agent ${event.agentId}`);
      console.log(`   Duration: ${event.duration}ms`);
      console.log(`   Tokens: ${event.tokensUsed}`);
      console.log(`   Response length: ${event.response.length} chars`);
      console.log();
    });

    // Subscribe to failure events
    eventBus.subscribe(SubAgentFailedEvent, async (event) => {
      stats.failed++;
      console.error(`❌ [FAILED] Agent ${event.agentId}`);
      console.error(`   Error: ${event.error}`);
      console.error(`   Type: ${event.errorType}`);
      console.error();
    });

    // Subscribe to fork events
    eventBus.subscribe(SubAgentForkedEvent, async (event) => {
      stats.forked++;
      console.log(`🔱 [FORK] Agent ${event.agentId}`);
      console.log(`   From: ${event.parentSessionId}`);
      console.log(`   Strategy: ${event.strategy}`);
      console.log(`   Context: ${event.contextMessageCount} messages`);
      console.log();
    });

    // Subscribe to compaction events
    eventBus.subscribe(ContextCompactedEvent, async (event) => {
      stats.compacted++;
      console.log(`📦 [COMPACT] Session ${event.sessionId}`);
      console.log(`   ${event.messagesBefore} → ${event.messagesAfter} messages`);
      console.log(`   Tokens saved: ${event.tokensSaved}`);
      console.log(`   Compression: ${(event.compressionRatio * 100).toFixed(1)}%`);
      console.log();
    });

    // Subscribe to memory extraction events
    eventBus.subscribe(MemoryExtractedEvent, async (event) => {
      console.log(`🧠 [MEMORY] Extracted ${event.memoriesCount} memories`);
      if (event.filePath) {
        console.log(`   Saved to: ${event.filePath}`);
      }
      console.log();
    });

    console.log('=== Event listeners registered ===\n');
    console.log('Now spawning agents to trigger events...\n');

    // Trigger some events
    await manager.spawn({
      task: 'Calculate the sum of 1 to 100',
      label: 'sum-calculator',
    });

    await manager.spawn({
      task: 'What is the capital of France?',
      label: 'geography-agent',
    });

    // Spawn multiple in parallel
    await manager.spawnMultiple([
      { task: 'Calculate 10!', label: 'factorial-1' },
      { task: 'Calculate 11!', label: 'factorial-2' },
      { task: 'Calculate 12!', label: 'factorial-3' },
    ]);

    // Wait a bit for async events
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // Print statistics
    console.log('=== Event Statistics ===');
    console.log('Spawned:   ', stats.spawned);
    console.log('Completed: ', stats.completed);
    console.log('Failed:    ', stats.failed);
    console.log('Forked:    ', stats.forked);
    console.log('Compacted: ', stats.compacted);
    console.log('\nPerformance:');
    console.log('Total tokens:   ', stats.totalTokens);
    console.log('Total duration: ', stats.totalDuration, 'ms');
    if (stats.completed > 0) {
      console.log('Avg tokens/agent:', (stats.totalTokens / stats.completed).toFixed(0));
      console.log('Avg duration:    ', (stats.totalDuration / stats.completed).toFixed(0), 'ms');
    }

    console.log('\n✓ Event subscription example completed');
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  } finally {
    shutdown();
  }
}

main();
