# Sub-Agent System Usage Examples

Practical, copy-paste-ready examples for the OpenClaw Sub-Agent System.

## Table of Contents

1. [Basic Spawn](#1-basic-spawn-auto-model-selection)
2. [Fork with Context](#2-fork-with-context-all-strategies)
3. [Parallel Execution](#3-parallel-execution)
4. [Custom Model Selection](#4-custom-model-selection)
5. [Manual Compaction](#5-manual-compaction)
6. [Event Subscription](#6-event-subscription-phase-0)
7. [Tracing Visualization](#7-tracing-visualization)
8. [Complete Workflow](#8-complete-workflow-end-to-end)

---

## 1. Basic Spawn (Auto Model Selection)

Spawn a sub-agent with automatic model selection based on task complexity.

```typescript
import { Container, Tokens } from './composition/Container.js';
import { bootstrap } from './composition/bootstrap.js';
import { SubAgentManager } from './agent/sub-agents/SubAgentManager.js';

// Bootstrap the system
await bootstrap();

// Resolve SubAgentManager
const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

// Spawn a sub-agent
const result = await manager.spawn({
  task: 'Analyze this code for security vulnerabilities',
  label: 'security-analyzer',
});

console.log('Agent ID:', result.agentId);
console.log('Model used:', result.model);
console.log('Response:', result.response);
console.log('Tokens used:', result.tokensUsed);
console.log('Duration:', result.duration, 'ms');
```

**Output:**
```
Agent ID: agent-abc123
Model used: gpt-codex-5.3
Response: I've analyzed the code and found 3 security issues:
1. SQL injection vulnerability in line 45...
Tokens used: 1250
Duration: 3456 ms
```

**Runnable:** See `examples/sub-agents/basic-spawn.ts`

---

## 2. Fork with Context (All Strategies)

Fork sessions with different context inheritance strategies.

### 2.1. Recent Context (Default)

Clone recent N messages from parent session.

```typescript
import { Container, Tokens } from './composition/Container.js';
import { bootstrap } from './composition/bootstrap.js';
import { ForkableSession } from './agent/sub-agents/ForkableSession.js';
import { SmartCompactionSession } from './agent/context/SmartCompactionSession.js';

await bootstrap();

const forkable = Container.resolve<ForkableSession>(Tokens.ForkableSession);
const compaction = Container.resolve<SmartCompactionSession>(Tokens.SmartCompactionSession);

// Create parent session with history
const sessionResult = await compaction.createSession({
  label: 'parent-session',
  agentId: 'main-agent',
  initialContext: [
    { role: 'system', content: 'You are helpful' },
    { role: 'user', content: 'What is machine learning?' },
    { role: 'assistant', content: 'ML is a subset of AI...' },
    { role: 'user', content: 'What are neural networks?' },
    { role: 'assistant', content: 'Neural networks are...' },
    // ... more messages ...
  ],
});

if (!sessionResult.success || !sessionResult.data) {
  throw new Error('Failed to create session');
}

// Fork with recent context (last 10 messages)
const fork1 = await forkable.fork({
  task: 'Summarize recent discussion',
  parentSessionId: sessionResult.data,
  contextDepth: 'recent',
  recentCount: 10,
  label: 'recent-summarizer',
});

console.log('Recent context fork:', fork1.response);
console.log('Context messages:', fork1.contextMessageCount);
```

### 2.2. Full Context

Clone entire conversation history.

```typescript
// Fork with full context
const fork2 = await forkable.fork({
  task: 'Analyze entire conversation for key insights',
  parentSessionId: sessionResult.data,
  contextDepth: 'full',
  label: 'full-analyzer',
});

console.log('Full context fork:', fork2.response);
console.log('Context messages:', fork2.contextMessageCount);
```

### 2.3. AI Summary

Clone AI-generated summary of history.

```typescript
// Fork with AI summary
const fork3 = await forkable.fork({
  task: 'What are the main topics we discussed?',
  parentSessionId: sessionResult.data,
  contextDepth: 'summary',
  label: 'topic-extractor',
});

console.log('Summary fork:', fork3.response);
console.log('Context messages:', fork3.contextMessageCount); // Much smaller
```

**Comparison:**
```
Recent (10 msgs):  contextMessageCount = 10, response focused on recent
Full (all msgs):   contextMessageCount = 50, response covers everything
Summary (AI):      contextMessageCount = 2,  response based on condensed summary
```

**Runnable:** See `examples/sub-agents/fork-context.ts`

---

## 3. Parallel Execution

Spawn multiple sub-agents in parallel for concurrent work.

```typescript
import { Container, Tokens } from './composition/Container.js';
import { bootstrap } from './composition/bootstrap.js';
import { SubAgentManager } from './agent/sub-agents/SubAgentManager.js';

await bootstrap();

const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

// Define multiple tasks
const tasks = [
  { task: 'Analyze file A.ts for code quality', label: 'analyzer-a' },
  { task: 'Analyze file B.ts for code quality', label: 'analyzer-b' },
  { task: 'Analyze file C.ts for code quality', label: 'analyzer-c' },
];

console.log('Spawning 3 agents in parallel...');
const startTime = Date.now();

// Execute in parallel
const results = await manager.spawnMultiple(tasks);

const duration = Date.now() - startTime;

// Process results
results.forEach((result, i) => {
  console.log(`\n=== Agent ${i + 1} (${result.agentId}) ===`);
  console.log('Model:', result.model);
  console.log('Response:', result.response);
  console.log('Tokens:', result.tokensUsed);
});

console.log(`\nTotal duration: ${duration}ms`);
console.log(`Average per agent: ${(duration / results.length).toFixed(0)}ms`);
```

**Output:**
```
Spawning 3 agents in parallel...

=== Agent 1 (agent-123) ===
Model: gpt-codex-5.3
Response: File A.ts has good structure but needs...
Tokens: 850

=== Agent 2 (agent-456) ===
Model: gpt-codex-5.3
Response: File B.ts has several issues...
Tokens: 920

=== Agent 3 (agent-789) ===
Model: gpt-codex-5.3
Response: File C.ts is well-written...
Tokens: 780

Total duration: 4567ms
Average per agent: 1522ms
```

**Runnable:** See `examples/sub-agents/parallel-execution.ts`

---

## 4. Custom Model Selection

Override automatic model selection.

```typescript
import { Container, Tokens } from './composition/Container.js';
import { bootstrap } from './composition/bootstrap.js';
import { SubAgentManager } from './agent/sub-agents/SubAgentManager.js';

await bootstrap();

const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

// Force specific model
const result = await manager.spawn({
  task: 'Implement a complex sorting algorithm with optimal time complexity',
  model: 'github-copilot/gpt-codex-5.3', // Explicit model
  label: 'algorithm-writer',
});

console.log('Used model:', result.model); // gpt-codex-5.3
console.log('Response:', result.response);
```

**Use Cases:**
- Force powerful model for critical tasks
- Use cost-effective model for simple tasks
- Test model performance differences
- Meet specific capability requirements

---

## 5. Manual Compaction

Manually trigger context compaction to save tokens.

```typescript
import { Container, Tokens } from './composition/Container.js';
import { bootstrap } from './composition/bootstrap.js';
import { SmartCompactionSession } from './agent/context/SmartCompactionSession.js';

await bootstrap();

const compaction = Container.resolve<SmartCompactionSession>(Tokens.SmartCompactionSession);

// Create session with large context
const sessionResult = await compaction.createSession({
  label: 'large-session',
  agentId: 'main-agent',
  initialContext: Array.from({ length: 50 }, (_, i) => [
    { role: 'user' as const, content: `User message ${i}` },
    { role: 'assistant' as const, content: `Assistant response ${i}` },
  ]).flat(),
});

if (!sessionResult.success || !sessionResult.data) {
  throw new Error('Failed to create session');
}

console.log('Session created with 100 messages');

// Trigger compaction
const result = await compaction.compactManually(sessionResult.data);

console.log('\nCompaction results:');
console.log('Messages before:', result.messagesBefore);
console.log('Messages after:', result.messagesAfter);
console.log('Tokens saved:', result.tokensSaved);
console.log('Memories extracted:', result.memoriesExtracted);

if (result.filePath) {
  console.log('Memories written to:', result.filePath);
}
```

**Output:**
```
Session created with 100 messages

Compaction results:
Messages before: 100
Messages after: 25
Tokens saved: 12,450
Memories extracted: 15
Memories written to: ./memory/2026-02-21.md
```

---

## 6. Event Subscription (Phase 0)

Subscribe to sub-agent events for monitoring and logging.

```typescript
import { Container, Tokens } from './composition/Container.js';
import { bootstrap } from './composition/bootstrap.js';
import { IEventBus } from './core/events/IEventBus.js';
import { SubAgentManager } from './agent/sub-agents/SubAgentManager.js';
import {
  SubAgentSpawnedEvent,
  SubAgentCompletedEvent,
  SubAgentFailedEvent,
} from './agent/sub-agents/events.js';

await bootstrap();

const eventBus = Container.resolve<IEventBus>(Tokens.EventBus);
const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

// Subscribe to spawn events
eventBus.subscribe(SubAgentSpawnedEvent, async (event) => {
  console.log(`🚀 Agent spawned: ${event.agentId}`);
  console.log(`   Task: ${event.task}`);
  console.log(`   Model: ${event.model}`);
});

// Subscribe to completion events
eventBus.subscribe(SubAgentCompletedEvent, async (event) => {
  console.log(`✅ Agent completed: ${event.agentId}`);
  console.log(`   Duration: ${event.duration}ms`);
  console.log(`   Tokens: ${event.tokensUsed}`);
});

// Subscribe to failure events
eventBus.subscribe(SubAgentFailedEvent, async (event) => {
  console.error(`❌ Agent failed: ${event.agentId}`);
  console.error(`   Error: ${event.error}`);
});

// Spawn an agent (events will fire)
console.log('Spawning agent...\n');
await manager.spawn({
  task: 'Calculate the factorial of 10',
  label: 'factorial-calculator',
});
```

**Output:**
```
Spawning agent...

🚀 Agent spawned: agent-xyz789
   Task: Calculate the factorial of 10
   Model: github-copilot/claude-sonnet-4.5
✅ Agent completed: agent-xyz789
   Duration: 1234ms
   Tokens: 145
```

**Runnable:** See `examples/sub-agents/event-subscription.ts`

---

## 7. Tracing Visualization

Tracing is automatically enabled via Phase 0. View trace files for detailed span information.

```typescript
import { Container, Tokens } from './composition/Container.js';
import { bootstrap } from './composition/bootstrap.js';
import { SubAgentManager } from './agent/sub-agents/SubAgentManager.js';

await bootstrap();

const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

// Spawn agent (tracing automatically recorded)
await manager.spawn({
  task: 'Test tracing workflow',
  label: 'traced-agent',
});

console.log('Trace spans recorded to: .traces/');
console.log('View trace files for detailed span information');
```

**Trace file example (``.traces/span-123.json`):**
```json
{
  "spanId": "span-123",
  "name": "SubAgentManager.spawn",
  "startTime": "2026-02-21T10:30:00.000Z",
  "endTime": "2026-02-21T10:30:05.234Z",
  "duration": 5234,
  "attributes": {
    "agentId": "agent-xyz",
    "task": "Test tracing workflow",
    "model": "gpt-4",
    "tokensUsed": 1250
  },
  "children": [
    {
      "spanId": "span-124",
      "name": "ModelSelector.selectForTask",
      "duration": 12
    },
    {
      "spanId": "span-125",
      "name": "LLMClient.chat",
      "duration": 4850
    }
  ]
}
```

---

## 8. Complete Workflow (End-to-End)

Comprehensive example combining multiple features.

```typescript
import { Container, Tokens } from './composition/Container.js';
import { bootstrap } from './composition/bootstrap.js';
import { SubAgentManager } from './agent/sub-agents/SubAgentManager.js';
import { ForkableSession } from './agent/sub-agents/ForkableSession.js';
import { SmartCompactionSession } from './agent/context/SmartCompactionSession.js';
import { IEventBus } from './core/events/IEventBus.js';
import { SubAgentCompletedEvent } from './agent/sub-agents/events.js';

async function main() {
  await bootstrap();

  const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
  const forkable = Container.resolve<ForkableSession>(Tokens.ForkableSession);
  const compaction = Container.resolve<SmartCompactionSession>(Tokens.SmartCompactionSession);
  const eventBus = Container.resolve<IEventBus>(Tokens.EventBus);

  // Track completed agents
  let completedCount = 0;
  eventBus.subscribe(SubAgentCompletedEvent, async () => {
    completedCount++;
  });

  console.log('=== Phase 1: Parallel Research ===\n');

  // Step 1: Spawn multiple researchers in parallel
  const researchResults = await manager.spawnMultiple([
    { task: 'Research best practices for REST API design', label: 'api-researcher' },
    { task: 'Research microservices architecture patterns', label: 'arch-researcher' },
    { task: 'Research database optimization techniques', label: 'db-researcher' },
  ]);

  console.log(`✓ Completed ${researchResults.length} research tasks\n`);

  // Step 2: Create session with research findings
  console.log('=== Phase 2: Context Building ===\n');

  const sessionResult = await compaction.createSession({
    label: 'research-session',
    agentId: 'main-agent',
    initialContext: [
      { role: 'system', content: 'You are a technical architect' },
      ...researchResults.map((r, i) => ({
        role: 'assistant' as const,
        content: `Research ${i + 1}: ${r.response}`,
      })),
    ],
  });

  if (!sessionResult.success || !sessionResult.data) {
    throw new Error('Failed to create session');
  }

  console.log(`✓ Session created: ${sessionResult.data}\n`);

  // Step 3: Fork with full context for analysis
  console.log('=== Phase 3: Analysis ===\n');

  const analysis = await forkable.fork({
    task: 'Synthesize all research findings into a comprehensive architecture recommendation',
    parentSessionId: sessionResult.data,
    contextDepth: 'full',
    label: 'synthesizer',
  });

  console.log('Analysis result:');
  console.log(analysis.response);
  console.log();

  // Step 4: Fork with summary for executive overview
  console.log('=== Phase 4: Executive Summary ===\n');

  const summary = await forkable.fork({
    task: 'Create a 3-bullet executive summary',
    parentSessionId: sessionResult.data,
    contextDepth: 'summary',
    label: 'summarizer',
  });

  console.log('Executive summary:');
  console.log(summary.response);
  console.log();

  // Step 5: Compact session
  console.log('=== Phase 5: Cleanup ===\n');

  const compactionResult = await compaction.compactManually(sessionResult.data);
  console.log(`✓ Session compacted: ${compactionResult.messagesBefore} → ${compactionResult.messagesAfter} messages`);
  console.log(`✓ Tokens saved: ${compactionResult.tokensSaved}`);
  console.log(`✓ Memories extracted: ${compactionResult.memoriesExtracted}`);

  // Summary
  console.log('\n=== Workflow Summary ===\n');
  console.log(`Total agents spawned: ${completedCount}`);
  console.log(`Research tasks: 3`);
  console.log(`Analysis forks: 2`);
  console.log(`Token savings: ${compactionResult.tokensSaved}`);
}

main().catch(console.error);
```

**Output:**
```
=== Phase 1: Parallel Research ===

✓ Completed 3 research tasks

=== Phase 2: Context Building ===

✓ Session created: session-abc123

=== Phase 3: Analysis ===

Analysis result:
Based on comprehensive research, I recommend the following architecture:
1. RESTful API design following...
[detailed analysis...]

=== Phase 4: Executive Summary ===

Executive summary:
• Microservices architecture with REST APIs
• Database optimization using indexes and caching
• Follow industry best practices for scalability

=== Phase 5: Cleanup ===

✓ Session compacted: 12 → 4 messages
✓ Tokens saved: 8,450
✓ Memories extracted: 8

=== Workflow Summary ===

Total agents spawned: 5
Research tasks: 3
Analysis forks: 2
Token savings: 8,450
```

---

## Best Practices

### 1. Choose the Right Strategy

- **Spawn**: Independent tasks, no context needed
- **Fork (recent)**: Most use cases, balanced efficiency
- **Fork (full)**: Need complete history
- **Fork (summary)**: Very long conversations
- **Parallel**: Independent tasks that can run concurrently

### 2. Model Selection

- Let auto-selection work for most cases
- Override for specific requirements:
  - Complex code → `gpt-codex-5.3`
  - Analysis → `claude-sonnet-4.5`
  - Cost-sensitive → `gpt-3.5-turbo`

### 3. Context Management

- Monitor context size with events
- Compact when approaching limits
- Checkpoint important states
- Use fork strategies wisely

### 4. Error Handling

Always wrap in try-catch:

```typescript
try {
  const result = await manager.spawn({ task, label });
  // Process result
} catch (error) {
  console.error('Spawn failed:', error.message);
  // Handle error
}
```

### 5. Resource Cleanup

Auto-cleanup is enabled by default, but you can force:

```typescript
const agents = await manager.listAgents();
for (const agent of agents) {
  await manager.destroyAgent(agent.agentId);
}
```

---

## Runnable Examples

All examples are available as runnable TypeScript files:

- `examples/sub-agents/basic-spawn.ts`
- `examples/sub-agents/fork-context.ts`
- `examples/sub-agents/parallel-execution.ts`
- `examples/sub-agents/event-subscription.ts`

**Run with:**
```bash
npm run build
node dist/examples/sub-agents/basic-spawn.js
```

---

## See Also

- [API.md](./API.md) - Complete API reference
- [Configuration.md](./Configuration.md) - Configuration options
- [Events.md](./Events.md) - Event monitoring
- [Tools.md](./Tools.md) - Tool definitions
