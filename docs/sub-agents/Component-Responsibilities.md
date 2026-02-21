# Component Responsibilities

Clear responsibility boundaries for all Sub-Agent System components.

## Overview

Each component has a single, well-defined responsibility following the Single Responsibility Principle (SRP).

---

## Model Selection Layer

### ModelSelector (PBI-2.1)

**Primary Responsibility:** Select the most appropriate LLM model for a given task.

**Responsibilities:**
- ✅ Analyze task requirements (delegates to ComplexityAnalyzer)
- ✅ Select model based on task type and complexity
- ✅ Provide fallback model chains
- ✅ Support cost-aware selection
- ✅ Support explicit model overrides

**NOT Responsible For:**
- ❌ Task execution
- ❌ Context management
- ❌ Agent lifecycle
- ❌ Event publishing (handled by consumers)

**Dependencies:**
- `ComplexityAnalyzer`: Task analysis
- `IConfigLoader`: Model configuration

**Consumers:**
- `SubAgentManager`: For spawn decisions
- `ForkableSession`: For fork decisions
- `OpenClawStyleOrchestrator`: For orchestration

**Key Methods:**
```typescript
selectForTask(taskType: TaskType, complexity: number): string
selectBestAvailable(preferredModels: string[]): string
selectWithinBudget(taskType: TaskType, complexity: number, maxCost: number): string
analyzeTask(task: string): TaskAnalysis
```

**Example:**
```typescript
const selector = new ModelSelector(analyzer, configLoader);
const model = selector.selectForTask('code', 8);
// Returns: 'gpt-codex-5.3'
```

---

### ComplexityAnalyzer (PBI-2.1)

**Primary Responsibility:** Analyze task complexity and infer task types.

**Responsibilities:**
- ✅ Score task complexity (0-10 scale)
- ✅ Infer task type (code/analysis/creative/general)
- ✅ Identify complexity factors
- ✅ Provide confidence scores

**NOT Responsible For:**
- ❌ Model selection
- ❌ Task execution
- ❌ Configuration management

**Dependencies:**
- None (pure logic)

**Consumers:**
- `ModelSelector`: For model selection decisions

**Key Methods:**
```typescript
analyzeTask(task: string): ComplexityResult
inferTaskType(task: string): TaskType
```

**Algorithm:**
- Keyword analysis (e.g., "implement", "algorithm" → code)
- Length analysis (longer → more complex)
- Technical term detection
- Pattern matching

**Example:**
```typescript
const analyzer = new ComplexityAnalyzer();
const result = analyzer.analyzeTask('Implement a red-black tree');
// Returns: { complexity: 9, taskType: 'code', confidence: 0.95 }
```

---

## Context Management Layer

### SmartCompactionSession (PBI-2.2)

**Primary Responsibility:** Manage infinite-length conversation sessions with smart compaction.

**Responsibilities:**
- ✅ Create and manage sessions
- ✅ Trigger automatic compaction
- ✅ Coordinate memory extraction
- ✅ Write daily memory files
- ✅ Maintain session history
- ✅ Track token usage

**NOT Responsible For:**
- ❌ Memory extraction logic (delegates to MemoryExtractor)
- ❌ Compaction strategy decisions (delegates to ContextMonitor)
- ❌ Checkpoint creation (delegates to CheckpointManager)
- ❌ Model selection
- ❌ Agent spawning

**Dependencies:**
- `MemoryExtractor`: Extract memories
- `ContextMonitor`: Monitor context size
- `CheckpointManager`: Create checkpoints
- `IEventBus`: Publish events
- `ITracer`: Trace operations

**Consumers:**
- `ForkableSession`: Retrieve session history
- `SubAgentManager`: Session management
- Direct API users

**Key Methods:**
```typescript
createSession(config: SessionConfig): Result<string>
compactManually(sessionId: string): Promise<CompactionResult>
getSessionHistory(sessionId: string): Promise<Message[]>
addMessage(sessionId: string, message: Message): Promise<void>
```

**State Management:**
```typescript
sessions: Map<string, {
  id: string;
  messages: Message[];
  config: SessionConfig;
  lastCompaction: Date;
}>
```

**Example:**
```typescript
const session = new SmartCompactionSession(extractor, monitor, checkpoint, eventBus, tracer);
const result = await session.createSession({
  label: 'research',
  agentId: 'main',
  maxMessages: 100,
});
```

---

### MemoryExtractor (PBI-2.2)

**Primary Responsibility:** Extract important memories from conversation history.

**Responsibilities:**
- ✅ Identify important information
- ✅ Extract facts, preferences, decisions, context
- ✅ Score memory importance
- ✅ Generate conversation summaries
- ✅ Format memories for persistence

**NOT Responsible For:**
- ❌ File writing (consumer's job)
- ❌ Session management
- ❌ Compaction triggering
- ❌ Event publishing (consumer's job)

**Dependencies:**
- `ILLMClient`: AI-powered extraction

**Consumers:**
- `SmartCompactionSession`: During compaction

**Key Methods:**
```typescript
extractFromHistory(messages: Message[]): ExtractedMemory[]
extractSummary(messages: Message[]): Promise<string>
```

**Memory Types:**
```typescript
type MemoryType = 'fact' | 'preference' | 'decision' | 'context';
```

**Example:**
```typescript
const extractor = new MemoryExtractor(llmClient);
const memories = extractor.extractFromHistory(messages);
// Returns: [{ type: 'fact', content: 'User prefers TypeScript', importance: 0.8 }]
```

---

### ContextMonitor (PBI-2.2)

**Primary Responsibility:** Monitor context window usage and trigger compaction.

**Responsibilities:**
- ✅ Track message count
- ✅ Estimate token count
- ✅ Determine when to compact
- ✅ Calculate thresholds

**NOT Responsible For:**
- ❌ Compaction execution
- ❌ Memory extraction
- ❌ Session management

**Dependencies:**
- None (pure logic)

**Consumers:**
- `SmartCompactionSession`: Compaction decisions

**Key Methods:**
```typescript
shouldCompact(currentMessages: number, maxMessages: number): boolean
estimateTokens(messages: Message[]): number
```

**Logic:**
```typescript
shouldCompact(current, max) {
  return current >= max * threshold; // threshold from config
}
```

**Example:**
```typescript
const monitor = new ContextMonitor();
if (monitor.shouldCompact(85, 100)) {
  // Trigger compaction
}
```

---

### CheckpointManager (PBI-2.2)

**Primary Responsibility:** Manage session checkpoints and restoration.

**Responsibilities:**
- ✅ Create session snapshots
- ✅ Store checkpoints
- ✅ Restore from checkpoints
- ✅ Manage checkpoint lifecycle
- ✅ Prune old checkpoints

**NOT Responsible For:**
- ❌ Session management
- ❌ Compaction logic
- ❌ Memory extraction

**Dependencies:**
- `IEventBus`: Publish checkpoint events
- File system: Persist checkpoints

**Consumers:**
- `SmartCompactionSession`: Checkpoint creation

**Key Methods:**
```typescript
createCheckpoint(sessionId: string, context: Message[]): Promise<Checkpoint>
restoreCheckpoint(checkpointId: string): Promise<Message[]>
listCheckpoints(sessionId: string): Promise<Checkpoint[]>
```

**Storage:**
```typescript
// .checkpoints/session-abc-checkpoint-123.json
{
  "id": "checkpoint-123",
  "sessionId": "session-abc",
  "timestamp": "2026-02-21T10:00:00Z",
  "messageCount": 50,
  "messages": [...]
}
```

**Example:**
```typescript
const manager = new CheckpointManager(eventBus);
const checkpoint = await manager.createCheckpoint(sessionId, messages);
```

---

## Sub-Agent Management Layer

### SubAgentManager (PBI-2.3)

**Primary Responsibility:** Manage sub-agent lifecycle and execution.

**Responsibilities:**
- ✅ Spawn sub-agents
- ✅ Spawn multiple agents in parallel
- ✅ Track active agents
- ✅ Cleanup completed agents
- ✅ Handle timeouts
- ✅ Publish lifecycle events
- ✅ Create trace spans

**NOT Responsible For:**
- ❌ Model selection logic (delegates to ModelSelector)
- ❌ Context management (delegates to SmartCompactionSession)
- ❌ Session forking (delegates to ForkableSession)
- ❌ LLM implementation (uses ILLMClient)

**Dependencies:**
- `ModelSelector`: Select model
- `IEventBus`: Publish events
- `ITracer`: Trace operations
- `ILLMClient`: Execute tasks

**Consumers:**
- `OpenClawStyleOrchestrator`: High-level API
- `ForkableSession`: Spawn forked agents
- Tool system: `sessions_spawn` tool
- Direct API users

**Key Methods:**
```typescript
spawn(options: SpawnOptions): Promise<SpawnResult>
spawnMultiple(tasks: SpawnOptions[]): Promise<SpawnResult[]>
listAgents(): Promise<AgentInfo[]>
destroyAgent(agentId: string): Promise<void>
```

**State:**
```typescript
activeAgents: Map<string, {
  id: string;
  status: 'active' | 'completed' | 'failed';
  startTime: Date;
  task: string;
}>
```

**Example:**
```typescript
const manager = new SubAgentManager(selector, eventBus, tracer, llmClient);
const result = await manager.spawn({ task: 'Analyze code', label: 'analyzer' });
```

---

### ForkableSession (PBI-2.5)

**Primary Responsibility:** Fork sessions with context inheritance.

**Responsibilities:**
- ✅ Fork from parent sessions
- ✅ Apply context strategies (full/recent/summary)
- ✅ Clone context appropriately
- ✅ Spawn forked agents
- ✅ Publish fork events

**NOT Responsible For:**
- ❌ Parent session management (queries SmartCompactionSession)
- ❌ Agent execution (delegates to SubAgentManager)
- ❌ Model selection (delegates to ModelSelector)

**Dependencies:**
- `SubAgentManager`: Spawn forked agent
- `SmartCompactionSession`: Retrieve parent context
- `MemoryExtractor`: Generate summaries (for summary strategy)
- `IEventBus`: Publish events

**Consumers:**
- Tool system: `sessions_fork` tool
- Direct API users

**Key Methods:**
```typescript
fork(options: ForkOptions): Promise<ForkResult>
```

**Strategies:**
- **Full**: Clone all messages
- **Recent**: Clone last N messages
- **Summary**: Generate AI summary

**Example:**
```typescript
const forkable = new ForkableSession(manager, compaction, extractor, eventBus);
const result = await forkable.fork({
  task: 'Summarize discussion',
  parentSessionId: 'session-123',
  contextDepth: 'recent',
  recentCount: 10,
});
```

---

### OpenClawStyleOrchestrator (PBI-2.4)

**Primary Responsibility:** Provide high-level orchestration API matching OpenClaw patterns.

**Responsibilities:**
- ✅ Simplify common spawn patterns
- ✅ Provide OpenClaw-compatible interface
- ✅ Delegate to appropriate managers
- ✅ Handle context formatting

**NOT Responsible For:**
- ❌ Low-level agent management
- ❌ Model selection
- ❌ Session management

**Dependencies:**
- `SubAgentManager`: Actual spawning
- `ForkableSession`: Forking

**Consumers:**
- High-level API users
- OpenClaw compatibility layer

**Key Methods:**
```typescript
spawn(options: OrchestratorSpawnOptions): Promise<string>
```

**Simplified Interface:**
```typescript
// SubAgentManager (detailed)
const result = await manager.spawn({
  task: 'Analyze code',
  label: 'analyzer',
  model: 'gpt-4',
  context: [{ role: 'user', content: '...' }],
});

// OpenClawStyleOrchestrator (simple)
const response = await orchestrator.spawn({
  task: 'Analyze code',
  context: 'Code here...',
});
// Returns: Just the response string
```

**Example:**
```typescript
const orchestrator = new OpenClawStyleOrchestrator(manager, forkable);
const response = await orchestrator.spawn({ task: 'Test', context: 'Context...' });
```

---

## Responsibility Matrix

| Component | Primary Job | Delegates To | Publishes Events | Creates Spans |
|-----------|------------|--------------|------------------|---------------|
| **ModelSelector** | Select model | ComplexityAnalyzer | No | No |
| **ComplexityAnalyzer** | Analyze complexity | None | No | No |
| **SmartCompactionSession** | Manage sessions | MemoryExtractor, ContextMonitor, CheckpointManager | Yes | Yes |
| **MemoryExtractor** | Extract memories | ILLMClient | No | No |
| **ContextMonitor** | Monitor size | None | No | No |
| **CheckpointManager** | Manage checkpoints | None | Yes | Yes |
| **SubAgentManager** | Agent lifecycle | ModelSelector, ILLMClient | Yes | Yes |
| **ForkableSession** | Fork sessions | SubAgentManager, SmartCompactionSession | Yes | Yes |
| **OpenClawStyleOrchestrator** | High-level API | SubAgentManager, ForkableSession | No | No |

---

## Dependency Graph

```
OpenClawStyleOrchestrator
  ├─ SubAgentManager
  │   ├─ ModelSelector
  │   │   └─ ComplexityAnalyzer
  │   ├─ IEventBus
  │   ├─ ITracer
  │   └─ ILLMClient
  └─ ForkableSession
      ├─ SubAgentManager (see above)
      ├─ SmartCompactionSession
      │   ├─ MemoryExtractor
      │   │   └─ ILLMClient
      │   ├─ ContextMonitor
      │   ├─ CheckpointManager
      │   │   └─ IEventBus
      │   ├─ IEventBus
      │   └─ ITracer
      └─ IEventBus
```

---

## Testing Responsibilities

Each component should be testable in isolation:

```typescript
// ModelSelector tests: Only model selection logic
describe('ModelSelector', () => {
  it('should select code model for code tasks', () => {
    const selector = new ModelSelector(mockAnalyzer, mockConfig);
    const model = selector.selectForTask('code', 8);
    expect(model).toBe('gpt-codex-5.3');
  });
});

// SubAgentManager tests: Only lifecycle management
describe('SubAgentManager', () => {
  it('should spawn agent and publish events', async () => {
    const manager = new SubAgentManager(mockSelector, mockEventBus, mockTracer, mockLLM);
    const result = await manager.spawn({ task: 'Test' });
    expect(mockEventBus.publish).toHaveBeenCalledWith(SubAgentSpawnedEvent);
  });
});
```

---

## See Also

- [Architecture.md](./Architecture.md) - Overall architecture
- [Phase-0-Integration.md](./Phase-0-Integration.md) - Integration details
- [Decision-Trees.md](./Decision-Trees.md) - Decision logic
- [API.md](./API.md) - API reference
