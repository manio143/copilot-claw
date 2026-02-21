/**
 * Fork with Context Example
 * Demonstrates forking sessions with different context strategies
 * 
 * Run: npm run build && node dist/examples/sub-agents/fork-context.js
 */

import { Container, Tokens } from '../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../src/composition/bootstrap.js';
import { ForkableSession } from '../../src/agent/sub-agents/ForkableSession.js';
import { SmartCompactionSession } from '../../src/agent/context/SmartCompactionSession.js';

async function main() {
  try {
    console.log('=== Fork with Context Example ===\n');

    // Bootstrap
    console.log('Bootstrapping system...');
    await bootstrap();
    console.log('✓ System ready\n');

    const forkable = Container.resolve<ForkableSession>(Tokens.ForkableSession);
    const compaction = Container.resolve<SmartCompactionSession>(Tokens.SmartCompactionSession);

    // Create parent session with conversation history
    console.log('Creating parent session with conversation history...');
    const sessionResult = await compaction.createSession({
      label: 'parent-session',
      agentId: 'main-agent',
      initialContext: [
        { role: 'system', content: 'You are a helpful AI assistant' },
        { role: 'user', content: 'What is machine learning?' },
        { role: 'assistant', content: 'Machine learning is a subset of AI that enables computers to learn from data without being explicitly programmed.' },
        { role: 'user', content: 'What are neural networks?' },
        { role: 'assistant', content: 'Neural networks are computing systems inspired by biological neural networks in the brain.' },
        { role: 'user', content: 'Explain backpropagation' },
        { role: 'assistant', content: 'Backpropagation is an algorithm for training neural networks by computing gradients.' },
        { role: 'user', content: 'What about deep learning?' },
        { role: 'assistant', content: 'Deep learning uses neural networks with many layers to learn complex patterns.' },
        { role: 'user', content: 'Tell me about CNNs' },
        { role: 'assistant', content: 'Convolutional Neural Networks (CNNs) are specialized for processing grid-like data such as images.' },
      ],
    });

    if (!sessionResult.success || !sessionResult.data) {
      throw new Error('Failed to create parent session');
    }

    const parentSessionId = sessionResult.data;
    console.log('✓ Parent session created:', parentSessionId);
    console.log('  Messages:', 11, '\n');

    // Strategy 1: Recent Context
    console.log('Strategy 1: Recent Context (last 4 messages)');
    console.log('---------------------------------------------');
    const recentFork = await forkable.fork({
      task: 'What did we just discuss?',
      parentSessionId,
      contextDepth: 'recent',
      recentCount: 4,
      label: 'recent-fork',
    });

    console.log('Fork ID:', recentFork.agentId);
    console.log('Strategy:', recentFork.contextStrategy);
    console.log('Context messages:', recentFork.contextMessageCount);
    console.log('Response:', recentFork.response);
    console.log();

    // Strategy 2: Full Context
    console.log('Strategy 2: Full Context (all messages)');
    console.log('----------------------------------------');
    const fullFork = await forkable.fork({
      task: 'List all the ML topics we covered',
      parentSessionId,
      contextDepth: 'full',
      label: 'full-fork',
    });

    console.log('Fork ID:', fullFork.agentId);
    console.log('Strategy:', fullFork.contextStrategy);
    console.log('Context messages:', fullFork.contextMessageCount);
    console.log('Response:', fullFork.response);
    console.log();

    // Strategy 3: Summary Context
    console.log('Strategy 3: Summary Context (AI-generated)');
    console.log('-------------------------------------------');
    const summaryFork = await forkable.fork({
      task: 'What are the main themes of our conversation?',
      parentSessionId,
      contextDepth: 'summary',
      label: 'summary-fork',
    });

    console.log('Fork ID:', summaryFork.agentId);
    console.log('Strategy:', summaryFork.contextStrategy);
    console.log('Context messages:', summaryFork.contextMessageCount);
    console.log('Response:', summaryFork.response);
    console.log();

    // Comparison
    console.log('=== Strategy Comparison ===');
    console.log('Recent:  ', recentFork.contextMessageCount, 'messages');
    console.log('Full:    ', fullFork.contextMessageCount, 'messages');
    console.log('Summary: ', summaryFork.contextMessageCount, 'messages');
    console.log('\n✓ All fork strategies demonstrated');
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  } finally {
    shutdown();
  }
}

main();
