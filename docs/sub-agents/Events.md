# Sub-Agent System Events

Event types and payloads published by the sub-agent system via the Phase 0 Event Bus.

## Overview

All sub-agent components publish domain events through `IEventBus`. Events enable:
- Real-time monitoring
- Audit logging
- Metrics collection
- Cross-component coordination
- External integrations

## Event Bus Integration

```typescript
import { Container, Tokens } from './composition/Container.js';
import { IEventBus } from './core/events/IEventBus.js';
import { SubAgentSpawnedEvent } from './agent/sub-agents/events.js';

const eventBus = Container.resolve<IEventBus>(Tokens.EventBus);

// Subscribe to events
eventBus.subscribe(SubAgentSpawnedEvent, async (event) => {
  console.log('Agent spawned:', event.agentId);
});
```

---

## Sub-Agent Lifecycle Events

### SubAgentSpawnedEvent

Published when a sub-agent is spawned.

**Class:** `SubAgentSpawnedEvent`  
**Location:** `src/agent/sub-agents/events.ts`

**Payload:**
```typescript
{
  agentId: string;           // Unique agent identifier
  task: string;              // Task description
  model: string;             // Selected model
  label?: string;            // Optional agent label
  parentSessionId?: string;  // Parent session if forked
  context?: Message[];       // Initial context
  timestamp: Date;           // Event timestamp
}
```

**Example:**
```typescript
eventBus.subscribe(SubAgentSpawnedEvent, async (event) => {
  console.log(`[SPAWN] Agent ${event.agentId} spawned`);
  console.log(`  Task: ${event.task}`);
  console.log(`  Model: ${event.model}`);
  console.log(`  Context messages: ${event.context?.length || 0}`);
});
```

---

### SubAgentCompletedEvent

Published when a sub-agent completes successfully.

**Class:** `SubAgentCompletedEvent`  
**Location:** `src/agent/sub-agents/events.ts`

**Payload:**
```typescript
{
  agentId: string;          // Agent identifier
  response: string;         // Agent response
  tokensUsed: number;       // Total tokens consumed
  duration: number;         // Execution time (ms)
  success: boolean;         // Always true for this event
  model: string;            // Model used
  timestamp: Date;          // Completion timestamp
}
```

**Example:**
```typescript
eventBus.subscribe(SubAgentCompletedEvent, async (event) => {
  console.log(`[COMPLETE] Agent ${event.agentId}`);
  console.log(`  Duration: ${event.duration}ms`);
  console.log(`  Tokens: ${event.tokensUsed}`);
  console.log(`  Response length: ${event.response.length}`);
});
```

---

### SubAgentFailedEvent

Published when a sub-agent fails.

**Class:** `SubAgentFailedEvent`  
**Location:** `src/agent/sub-agents/events.ts`

**Payload:**
```typescript
{
  agentId: string;          // Agent identifier
  task: string;             // Failed task
  error: string;            // Error message
  errorType: string;        // Error type (timeout, validation, etc.)
  model: string;            // Model used
  duration: number;         // Time before failure (ms)
  timestamp: Date;          // Failure timestamp
}
```

**Example:**
```typescript
eventBus.subscribe(SubAgentFailedEvent, async (event) => {
  console.error(`[FAILED] Agent ${event.agentId}`);
  console.error(`  Error: ${event.error}`);
  console.error(`  Type: ${event.errorType}`);
});
```

---

### SubAgentForkedEvent

Published when a session is forked.

**Class:** `SubAgentForkedEvent`  
**Location:** `src/agent/sub-agents/events.ts`

**Payload:**
```typescript
{
  agentId: string;               // New forked agent ID
  parentSessionId: string;       // Parent session ID
  task: string;                  // Fork task
  strategy: ContextDepth;        // 'full' | 'recent' | 'summary'
  contextMessageCount: number;   // Messages cloned
  model: string;                 // Model for forked agent
  timestamp: Date;               // Fork timestamp
}
```

**Example:**
```typescript
eventBus.subscribe(SubAgentForkedEvent, async (event) => {
  console.log(`[FORK] Agent ${event.agentId} forked from ${event.parentSessionId}`);
  console.log(`  Strategy: ${event.strategy}`);
  console.log(`  Context: ${event.contextMessageCount} messages`);
});
```

---

## Context Management Events

### ContextCompactedEvent

Published when context is compacted.

**Class:** `ContextCompactedEvent`  
**Location:** `src/agent/context/events.ts`

**Payload:**
```typescript
{
  sessionId: string;              // Session identifier
  messagesBefore: number;         // Messages before compaction
  messagesAfter: number;          // Messages after compaction
  tokensBefore: number;           // Tokens before compaction
  tokensAfter: number;            // Tokens after compaction
  tokensSaved: number;            // Tokens saved
  compressionRatio: number;       // Compression ratio (0-1)
  duration: number;               // Compaction duration (ms)
  timestamp: Date;                // Compaction timestamp
}
```

**Example:**
```typescript
eventBus.subscribe(ContextCompactedEvent, async (event) => {
  const savings = ((event.tokensSaved / event.tokensBefore) * 100).toFixed(1);
  console.log(`[COMPACT] Session ${event.sessionId}`);
  console.log(`  ${event.messagesBefore} → ${event.messagesAfter} messages`);
  console.log(`  Saved ${event.tokensSaved} tokens (${savings}%)`);
});
```

---

### MemoryExtractedEvent

Published when memories are extracted from context.

**Class:** `MemoryExtractedEvent`  
**Location:** `src/agent/context/events.ts`

**Payload:**
```typescript
{
  sessionId: string;              // Session identifier
  memoriesCount: number;          // Number of memories extracted
  memories: ExtractedMemory[];    // Extracted memories
  sourceMessageCount: number;     // Source messages analyzed
  filePath?: string;              // File written (if saved)
  timestamp: Date;                // Extraction timestamp
}
```

**ExtractedMemory:**
```typescript
{
  type: 'fact' | 'preference' | 'decision' | 'context';
  content: string;
  importance: number;             // 0-1 scale
  sourceMessages: number[];       // Source message indices
}
```

**Example:**
```typescript
eventBus.subscribe(MemoryExtractedEvent, async (event) => {
  console.log(`[MEMORY] Extracted ${event.memoriesCount} memories`);
  event.memories.forEach(mem => {
    console.log(`  [${mem.type}] ${mem.content} (${mem.importance})`);
  });
  if (event.filePath) {
    console.log(`  Saved to: ${event.filePath}`);
  }
});
```

---

### CheckpointCreatedEvent

Published when a session checkpoint is created.

**Class:** `CheckpointCreatedEvent`  
**Location:** `src/agent/context/events.ts`

**Payload:**
```typescript
{
  checkpointId: string;          // Checkpoint identifier
  sessionId: string;             // Session identifier
  messageCount: number;          // Messages in checkpoint
  tokenCount: number;            // Tokens in checkpoint
  timestamp: Date;               // Checkpoint timestamp
}
```

**Example:**
```typescript
eventBus.subscribe(CheckpointCreatedEvent, async (event) => {
  console.log(`[CHECKPOINT] Created ${event.checkpointId}`);
  console.log(`  Session: ${event.sessionId}`);
  console.log(`  Messages: ${event.messageCount}`);
  console.log(`  Tokens: ${event.tokenCount}`);
});
```

---

### CheckpointRestoredEvent

Published when a checkpoint is restored.

**Class:** `CheckpointRestoredEvent`  
**Location:** `src/agent/context/events.ts`

**Payload:**
```typescript
{
  checkpointId: string;          // Restored checkpoint ID
  sessionId: string;             // Target session ID
  messageCount: number;          // Messages restored
  timestamp: Date;               // Restoration timestamp
}
```

**Example:**
```typescript
eventBus.subscribe(CheckpointRestoredEvent, async (event) => {
  console.log(`[RESTORE] Checkpoint ${event.checkpointId} restored`);
  console.log(`  ${event.messageCount} messages restored to ${event.sessionId}`);
});
```

---

## Model Selection Events

### ModelSelectedEvent

Published when a model is selected for a task.

**Class:** `ModelSelectedEvent`  
**Location:** `src/agent/model-selection/events.ts`

**Payload:**
```typescript
{
  taskType: TaskType;            // 'code' | 'analysis' | 'creative' | 'general'
  complexity: number;            // Complexity score (0-10)
  selectedModel: string;         // Selected model name
  alternatives: string[];        // Alternative models considered
  reason: string;                // Selection reason
  timestamp: Date;               // Selection timestamp
}
```

**Example:**
```typescript
eventBus.subscribe(ModelSelectedEvent, async (event) => {
  console.log(`[MODEL] Selected ${event.selectedModel}`);
  console.log(`  Task: ${event.taskType}, Complexity: ${event.complexity}`);
  console.log(`  Reason: ${event.reason}`);
});
```

---

## Monitoring & Metrics

### Collecting Metrics

```typescript
// Track spawn rate
let spawnCount = 0;
let failCount = 0;

eventBus.subscribe(SubAgentSpawnedEvent, async () => {
  spawnCount++;
});

eventBus.subscribe(SubAgentFailedEvent, async () => {
  failCount++;
});

setInterval(() => {
  console.log(`Metrics: ${spawnCount} spawns, ${failCount} failures`);
  spawnCount = 0;
  failCount = 0;
}, 60000); // Every minute
```

### Performance Tracking

```typescript
const durations: number[] = [];

eventBus.subscribe(SubAgentCompletedEvent, async (event) => {
  durations.push(event.duration);
  
  if (durations.length >= 100) {
    const avg = durations.reduce((a, b) => a + b) / durations.length;
    console.log(`Avg duration: ${avg}ms`);
    durations.length = 0;
  }
});
```

### Cost Tracking

```typescript
let totalTokens = 0;

eventBus.subscribe(SubAgentCompletedEvent, async (event) => {
  totalTokens += event.tokensUsed;
  const estimatedCost = (totalTokens / 1000) * 0.003; // Example rate
  console.log(`Total tokens: ${totalTokens}, Est. cost: $${estimatedCost.toFixed(4)}`);
});
```

---

## Audit Logging

```typescript
import * as fs from 'fs/promises';

const auditLog = async (eventType: string, payload: any) => {
  const logEntry = {
    timestamp: new Date().toISOString(),
    eventType,
    payload,
  };
  
  await fs.appendFile(
    'audit.log',
    JSON.stringify(logEntry) + '\n'
  );
};

// Log all events
eventBus.subscribe(SubAgentSpawnedEvent, (e) => auditLog('spawn', e));
eventBus.subscribe(SubAgentCompletedEvent, (e) => auditLog('complete', e));
eventBus.subscribe(SubAgentFailedEvent, (e) => auditLog('failed', e));
eventBus.subscribe(ContextCompactedEvent, (e) => auditLog('compact', e));
```

---

## Alerting

```typescript
// Alert on failures
eventBus.subscribe(SubAgentFailedEvent, async (event) => {
  if (event.errorType === 'timeout') {
    // Send alert
    console.error(`ALERT: Agent ${event.agentId} timed out`);
    // await sendSlackAlert(...);
  }
});

// Alert on high token usage
eventBus.subscribe(SubAgentCompletedEvent, async (event) => {
  if (event.tokensUsed > 50000) {
    console.warn(`WARNING: High token usage: ${event.tokensUsed}`);
  }
});
```

---

## Event Sequencing

Events are published in this typical order:

**Spawn Flow:**
1. `ModelSelectedEvent` (if auto-selecting)
2. `SubAgentSpawnedEvent`
3. `SubAgentCompletedEvent` or `SubAgentFailedEvent`

**Fork Flow:**
1. `ModelSelectedEvent` (if auto-selecting)
2. `SubAgentForkedEvent`
3. `SubAgentCompletedEvent` or `SubAgentFailedEvent`

**Compaction Flow:**
1. `MemoryExtractedEvent` (if extraction enabled)
2. `ContextCompactedEvent`
3. `CheckpointCreatedEvent` (if checkpointing enabled)

---

## Custom Event Handlers

```typescript
class SubAgentMonitor {
  private activeAgents = new Map<string, SubAgentSpawnedEvent>();

  constructor(private eventBus: IEventBus) {
    this.subscribe();
  }

  private subscribe() {
    this.eventBus.subscribe(SubAgentSpawnedEvent, (event) => {
      this.activeAgents.set(event.agentId, event);
      console.log(`Active agents: ${this.activeAgents.size}`);
    });

    this.eventBus.subscribe(SubAgentCompletedEvent, (event) => {
      this.activeAgents.delete(event.agentId);
      console.log(`Active agents: ${this.activeAgents.size}`);
    });

    this.eventBus.subscribe(SubAgentFailedEvent, (event) => {
      this.activeAgents.delete(event.agentId);
      console.log(`Active agents: ${this.activeAgents.size}`);
    });
  }

  getActiveCount(): number {
    return this.activeAgents.size;
  }

  getActiveAgents(): SubAgentSpawnedEvent[] {
    return Array.from(this.activeAgents.values());
  }
}

// Usage
const monitor = new SubAgentMonitor(eventBus);
setInterval(() => {
  console.log(`Currently active: ${monitor.getActiveCount()} agents`);
}, 10000);
```

---

## Event Persistence

```typescript
// Persist events to database
class EventPersistence {
  constructor(private eventBus: IEventBus) {
    this.subscribeAll();
  }

  private subscribeAll() {
    const eventTypes = [
      SubAgentSpawnedEvent,
      SubAgentCompletedEvent,
      SubAgentFailedEvent,
      SubAgentForkedEvent,
      ContextCompactedEvent,
      MemoryExtractedEvent,
      CheckpointCreatedEvent,
    ];

    eventTypes.forEach(EventType => {
      this.eventBus.subscribe(EventType, async (event) => {
        await this.persistEvent(EventType.name, event);
      });
    });
  }

  private async persistEvent(eventType: string, payload: any) {
    // Store in database
    // await db.events.insert({ eventType, payload, timestamp: new Date() });
  }
}
```

---

## Best Practices

1. **Subscribe Early**: Subscribe to events during application bootstrap
2. **Async Handlers**: Use async handlers for I/O operations
3. **Error Handling**: Wrap handlers in try-catch to prevent crashes
4. **Performance**: Keep handlers fast; delegate heavy work to background jobs
5. **Testing**: Mock event bus in tests for predictable behavior

---

## See Also

- [API.md](./API.md) - API reference
- [Configuration.md](./Configuration.md) - Configuration options
- [Examples.md](./Examples.md) - Usage examples
