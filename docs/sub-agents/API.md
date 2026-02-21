# Sub-Agent System API Reference

Complete API reference for the OpenClaw Sub-Agent System (Phase 2).

## Table of Contents

- [ModelSelector](#modelselector)
- [ComplexityAnalyzer](#complexityanalyzer)
- [SmartCompactionSession](#smartcompactionsession)
- [MemoryExtractor](#memoryextractor)
- [ContextMonitor](#contextmonitor)
- [CheckpointManager](#checkpointmanager)
- [SubAgentManager](#subagentmanager)
- [ForkableSession](#forkablesession)
- [OpenClawStyleOrchestrator](#openclawstyleorchestrator)

---

## ModelSelector

Intelligently selects appropriate LLM models based on task type and complexity.

**Location:** `src/agent/model-selection/ModelSelector.ts`

### `selectForTask(taskType: TaskType, complexity: number): string`

Select the best model for a given task type and complexity score.

**Parameters:**
- `taskType: TaskType` - Type of task: `'code' | 'analysis' | 'creative' | 'general'`
- `complexity: number` - Complexity score (0-10 scale)

**Returns:** `string` - Model identifier (e.g., `'gpt-codex-5.3'`, `'claude-3-opus'`)

**Example:**
```typescript
const selector = Container.resolve<ModelSelector>(Tokens.ModelSelector);
const model = selector.selectForTask('code', 8);
// Returns: 'gpt-codex-5.3' (powerful model for complex code)
```

---

### `selectBestAvailable(preferredModels: string[]): string`

Select the best available model from a list of preferred models.

**Parameters:**
- `preferredModels: string[]` - Array of preferred model names in priority order

**Returns:** `string` - Best available model from the list, or fallback default

**Example:**
```typescript
const model = selector.selectBestAvailable([
  'gpt-codex-5.3',
  'claude-3-opus',
  'gpt-4'
]);
// Returns: First available model from the list
```

---

### `selectWithinBudget(taskType: TaskType, complexity: number, maxCost: number): string`

Select a model that meets requirements while staying within cost constraints.

**Parameters:**
- `taskType: TaskType` - Type of task
- `complexity: number` - Complexity score (0-10)
- `maxCost: number` - Maximum cost per token (in dollars)

**Returns:** `string` - Most capable model within budget

**Example:**
```typescript
const model = selector.selectWithinBudget('general', 5, 0.001);
// Returns: Cost-effective model for medium complexity
```

---

### `analyzeTask(task: string): TaskAnalysis`

Analyze a task string to determine type and complexity.

**Parameters:**
- `task: string` - Task description

**Returns:** `TaskAnalysis` object:
```typescript
{
  taskType: TaskType;
  complexity: number;
  estimatedTokens: number;
  suggestedModel: string;
}
```

**Example:**
```typescript
const analysis = selector.analyzeTask('Implement a binary search tree');
// Returns: { taskType: 'code', complexity: 6, ... }
```

---

## ComplexityAnalyzer

Analyzes task complexity and infers task types.

**Location:** `src/agent/model-selection/ComplexityAnalyzer.ts`

### `analyzeTask(task: string): ComplexityResult`

Analyze task complexity based on content, length, and keywords.

**Parameters:**
- `task: string` - Task description

**Returns:** `ComplexityResult`:
```typescript
{
  complexity: number;      // 0-10 scale
  taskType: TaskType;      // Inferred type
  confidence: number;      // 0-1 confidence score
  factors: string[];       // Contributing factors
}
```

**Example:**
```typescript
const analyzer = Container.resolve<ComplexityAnalyzer>(Tokens.ComplexityAnalyzer);
const result = analyzer.analyzeTask('Write a quick sort algorithm');
// Returns: { complexity: 6, taskType: 'code', confidence: 0.9, ... }
```

---

### `inferTaskType(task: string): TaskType`

Infer the task type from task description.

**Parameters:**
- `task: string` - Task description

**Returns:** `TaskType` - One of: `'code' | 'analysis' | 'creative' | 'general'`

**Example:**
```typescript
const type = analyzer.inferTaskType('Debug this function');
// Returns: 'code'
```

---

## SmartCompactionSession

Manages infinite-length conversation sessions with automatic compaction.

**Location:** `src/agent/context/SmartCompactionSession.ts`

### `createSession(config: SessionConfig): Result<string>`

Create a new compaction-enabled session.

**Parameters:**
- `config: SessionConfig`:
```typescript
{
  label: string;
  agentId: string;
  initialContext?: Message[];
  maxMessages?: number;        // Default: 100
  outputDir?: string;          // Default: './memory'
  autoCompact?: boolean;       // Default: true
}
```

**Returns:** `Result<string>` - Session ID on success

**Example:**
```typescript
const compaction = Container.resolve<SmartCompactionSession>(Tokens.SmartCompactionSession);
const result = await compaction.createSession({
  label: 'research-session',
  agentId: 'agent-123',
  maxMessages: 50,
});

if (result.success) {
  console.log('Session ID:', result.data);
}
```

---

### `compactManually(sessionId: string): Promise<CompactionResult>`

Manually trigger compaction for a session.

**Parameters:**
- `sessionId: string` - Session identifier

**Returns:** `CompactionResult`:
```typescript
{
  sessionId: string;
  messagesBefore: number;
  messagesAfter: number;
  tokensBefore: number;
  tokensAfter: number;
  tokensSaved: number;
  memoriesExtracted: number;
  filePath?: string;
}
```

**Example:**
```typescript
const result = await compaction.compactManually('session-123');
console.log(`Saved ${result.tokensSaved} tokens`);
console.log(`${result.messagesBefore} → ${result.messagesAfter} messages`);
```

---

### `getSessionHistory(sessionId: string): Promise<Message[]>`

Retrieve full message history for a session.

**Parameters:**
- `sessionId: string` - Session identifier

**Returns:** `Promise<Message[]>` - Array of messages

**Example:**
```typescript
const history = await compaction.getSessionHistory('session-123');
console.log(`Session has ${history.length} messages`);
```

---

### `addMessage(sessionId: string, message: Message): Promise<void>`

Add a message to session history (may trigger auto-compaction).

**Parameters:**
- `sessionId: string` - Session identifier
- `message: Message` - Message to add

**Example:**
```typescript
await compaction.addMessage('session-123', {
  role: 'user',
  content: 'What is the capital of France?'
});
```

---

## MemoryExtractor

Extracts important memories and facts from conversation history.

**Location:** `src/agent/context/MemoryExtractor.ts`

### `extractFromHistory(messages: Message[]): ExtractedMemory[]`

Extract memories from message history using AI analysis.

**Parameters:**
- `messages: Message[]` - Conversation history

**Returns:** `ExtractedMemory[]`:
```typescript
{
  type: 'fact' | 'preference' | 'decision' | 'context';
  content: string;
  importance: number;      // 0-1 scale
  timestamp: Date;
  sourceMessages: number[]; // Indices
}[]
```

**Example:**
```typescript
const extractor = Container.resolve<MemoryExtractor>(Tokens.MemoryExtractor);
const memories = extractor.extractFromHistory(messages);

memories.forEach(mem => {
  console.log(`[${mem.type}] ${mem.content} (importance: ${mem.importance})`);
});
```

---

### `extractSummary(messages: Message[]): Promise<string>`

Generate a concise summary of conversation history.

**Parameters:**
- `messages: Message[]` - Conversation history

**Returns:** `Promise<string>` - Natural language summary

**Example:**
```typescript
const summary = await extractor.extractSummary(messages);
console.log('Summary:', summary);
```

---

## ContextMonitor

Monitors context window usage and triggers compaction.

**Location:** `src/agent/context/ContextMonitor.ts`

### `shouldCompact(currentMessages: number, maxMessages: number): boolean`

Determine if compaction should be triggered.

**Parameters:**
- `currentMessages: number` - Current message count
- `maxMessages: number` - Maximum allowed messages

**Returns:** `boolean` - True if compaction recommended

**Example:**
```typescript
const monitor = Container.resolve<ContextMonitor>(Tokens.ContextMonitor);
if (monitor.shouldCompact(messages.length, 100)) {
  await compaction.compactManually(sessionId);
}
```

---

### `estimateTokens(messages: Message[]): number`

Estimate token count for messages.

**Parameters:**
- `messages: Message[]` - Messages to estimate

**Returns:** `number` - Estimated token count

---

## CheckpointManager

Manages session checkpoints and restoration.

**Location:** `src/agent/context/CheckpointManager.ts`

### `createCheckpoint(sessionId: string, context: Message[]): Promise<Checkpoint>`

Create a checkpoint of current session state.

**Parameters:**
- `sessionId: string` - Session identifier
- `context: Message[]` - Current conversation context

**Returns:** `Checkpoint`:
```typescript
{
  id: string;
  sessionId: string;
  timestamp: Date;
  messageCount: number;
  tokenCount: number;
}
```

**Example:**
```typescript
const manager = Container.resolve<CheckpointManager>(Tokens.CheckpointManager);
const checkpoint = await manager.createCheckpoint('session-123', messages);
console.log('Checkpoint created:', checkpoint.id);
```

---

### `restoreCheckpoint(checkpointId: string): Promise<Message[]>`

Restore session state from checkpoint.

**Parameters:**
- `checkpointId: string` - Checkpoint identifier

**Returns:** `Promise<Message[]>` - Restored context

**Example:**
```typescript
const context = await manager.restoreCheckpoint('checkpoint-456');
console.log(`Restored ${context.length} messages`);
```

---

## SubAgentManager

Core manager for spawning and controlling sub-agents.

**Location:** `src/agent/sub-agents/SubAgentManager.ts`

### `spawn(options: SpawnOptions): Promise<SpawnResult>`

Spawn a new sub-agent to handle a task.

**Parameters:**
- `options: SpawnOptions`:
```typescript
{
  task: string;              // Task description
  label?: string;            // Agent label
  model?: string;            // Override model selection
  context?: Message[];       // Initial context
  timeout?: number;          // Timeout in ms
  thinkingLevel?: string;    // Thinking level (low/medium/high)
}
```

**Returns:** `SpawnResult`:
```typescript
{
  agentId: string;
  response: string;
  model: string;
  tokensUsed: number;
  duration: number;
}
```

**Example:**
```typescript
const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
const result = await manager.spawn({
  task: 'Analyze this code for security issues',
  label: 'security-analysis',
  model: 'gpt-codex-5.3',
});

console.log('Result:', result.response);
```

---

### `spawnMultiple(tasks: SpawnOptions[]): Promise<SpawnResult[]>`

Spawn multiple sub-agents in parallel.

**Parameters:**
- `tasks: SpawnOptions[]` - Array of spawn options

**Returns:** `Promise<SpawnResult[]>` - Results in same order as tasks

**Example:**
```typescript
const results = await manager.spawnMultiple([
  { task: 'Analyze file A.ts', label: 'analysis-a' },
  { task: 'Analyze file B.ts', label: 'analysis-b' },
  { task: 'Analyze file C.ts', label: 'analysis-c' },
]);

results.forEach((result, i) => {
  console.log(`Task ${i}: ${result.response}`);
});
```

---

### `listAgents(): Promise<AgentInfo[]>`

List all active sub-agents.

**Returns:** `Promise<AgentInfo[]>`:
```typescript
{
  agentId: string;
  label: string;
  status: 'active' | 'completed' | 'failed';
  startTime: Date;
  model: string;
}[]
```

**Example:**
```typescript
const agents = await manager.listAgents();
console.log(`${agents.length} active agents`);
```

---

### `destroyAgent(agentId: string): Promise<void>`

Forcefully terminate a sub-agent.

**Parameters:**
- `agentId: string` - Agent to destroy

**Example:**
```typescript
await manager.destroyAgent('agent-123');
```

---

## ForkableSession

Enables forking sessions with context inheritance.

**Location:** `src/agent/sub-agents/ForkableSession.ts`

### `fork(options: ForkOptions): Promise<ForkResult>`

Fork a new session from an existing parent session.

**Parameters:**
- `options: ForkOptions`:
```typescript
{
  task: string;                    // Task for forked agent
  parentSessionId: string;         // Parent session ID
  contextDepth?: ContextDepth;     // 'full' | 'recent' | 'summary'
  recentCount?: number;            // For 'recent' strategy (default: 10)
  label?: string;                  // Agent label
  model?: string;                  // Override model
}
```

**Returns:** `ForkResult`:
```typescript
{
  agentId: string;
  response: string;
  forkedFrom: string;
  contextStrategy: ContextDepth;
  contextMessageCount: number;
  model: string;
}
```

**Example:**
```typescript
const forkable = Container.resolve<ForkableSession>(Tokens.ForkableSession);

// Fork with recent context
const fork = await forkable.fork({
  task: 'Summarize recent discussion',
  parentSessionId: 'session-123',
  contextDepth: 'recent',
  recentCount: 10,
  label: 'summary-agent',
});

console.log('Summary:', fork.response);
```

**Context Strategies:**

- **`full`**: Clone entire conversation history
- **`recent`**: Clone recent N messages
- **`summary`**: Clone AI-generated summary of history

---

## OpenClawStyleOrchestrator

High-level orchestrator matching OpenClaw's spawn patterns.

**Location:** `src/agent/sub-agents/OpenClawStyleOrchestrator.ts`

### `spawn(options: OrchestratorSpawnOptions): Promise<string>`

Spawn a sub-agent with automatic model selection and context management.

**Parameters:**
- `options: OrchestratorSpawnOptions`:
```typescript
{
  task: string;
  context?: string | Message[];
  label?: string;
  model?: string;
  timeout?: number;
  thinkingLevel?: string;
}
```

**Returns:** `Promise<string>` - Agent response (simplified interface)

**Example:**
```typescript
const orchestrator = Container.resolve<OpenClawStyleOrchestrator>(Tokens.OpenClawStyleOrchestrator);

const response = await orchestrator.spawn({
  task: 'Write unit tests for this function',
  context: 'function add(a, b) { return a + b; }',
  label: 'test-writer',
});

console.log(response);
```

---

## Type Definitions

### Common Types

```typescript
type TaskType = 'code' | 'analysis' | 'creative' | 'general';

type ContextDepth = 'full' | 'recent' | 'summary';

interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface Result<T> {
  success: boolean;
  data?: T;
  error?: string;
}
```

---

## Phase 0 Integration Points

All components integrate with Phase 0 infrastructure:

- **Dependency Injection**: All services registered in `Container` with typed tokens
- **Event Bus**: Publishes domain events for all operations
- **Tracing**: Creates spans for all async operations
- **Configuration**: Reads settings from `ConfigLoader`
- **Tool System**: Exposed via tool definitions for agent access

See [Phase-0-Integration.md](./Phase-0-Integration.md) for details.

---

## Error Handling

All async methods may throw:
- `ValidationError`: Invalid parameters
- `NotFoundError`: Resource not found
- `TimeoutError`: Operation timeout
- `InternalError`: Unexpected failures

Example:
```typescript
try {
  const result = await manager.spawn({ task: '', label: 'test' });
} catch (error) {
  if (error instanceof ValidationError) {
    console.error('Invalid input:', error.message);
  }
}
```

---

## See Also

- [Configuration.md](./Configuration.md) - Configuration schemas
- [Events.md](./Events.md) - Event types and payloads
- [Tools.md](./Tools.md) - Tool definitions
- [Examples.md](./Examples.md) - Usage examples
