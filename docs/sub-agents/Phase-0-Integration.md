# Phase 0 Integration

Detailed documentation of how the Sub-Agent System integrates with Phase 0 infrastructure.

## Overview

Phase 2 (Sub-Agent System) is built entirely on top of Phase 0 infrastructure. Every component uses Phase 0 services for:
- Dependency injection
- Event publishing
- Distributed tracing
- Configuration management
- Tool registration
- LLM access

---

## Dependency Injection

### Container Registration

All sub-agent components are registered in the DI container during bootstrap.

**File:** `src/composition/bootstrap.ts`

```typescript
import { Container, Tokens } from './Container.js';
import { ModelSelector } from '../agent/model-selection/ModelSelector.js';
import { ComplexityAnalyzer } from '../agent/model-selection/ComplexityAnalyzer.js';
import { SubAgentManager } from '../agent/sub-agents/SubAgentManager.js';
// ... more imports

export async function bootstrap() {
  // Phase 0 registrations first
  Container.register(Tokens.EventBus, () => new InMemoryEventBus());
  Container.register(Tokens.Tracer, () => new FileSystemTracer());
  // ...

  // Phase 2 registrations
  Container.register(Tokens.ComplexityAnalyzer, () => new ComplexityAnalyzer());
  
  Container.register(Tokens.ModelSelector, () => {
    const analyzer = Container.resolve(Tokens.ComplexityAnalyzer);
    const config = Container.resolve(Tokens.ConfigLoader);
    return new ModelSelector(analyzer, config);
  });

  Container.register(Tokens.SubAgentManager, () => {
    const selector = Container.resolve(Tokens.ModelSelector);
    const eventBus = Container.resolve(Tokens.EventBus);
    const tracer = Container.resolve(Tokens.Tracer);
    const llmClient = Container.resolve(Tokens.LLMClient);
    return new SubAgentManager(selector, eventBus, tracer, llmClient);
  });

  // ... more registrations
}
```

### Token Definitions

**File:** `src/composition/Container.ts`

```typescript
export const Tokens = {
  // Phase 0 tokens
  EventBus: Symbol('EventBus'),
  Tracer: Symbol('Tracer'),
  ConfigLoader: Symbol('ConfigLoader'),
  LLMClient: Symbol('LLMClient'),
  
  // Phase 2 tokens
  ModelSelector: Symbol('ModelSelector'),
  ComplexityAnalyzer: Symbol('ComplexityAnalyzer'),
  SubAgentManager: Symbol('SubAgentManager'),
  SmartCompactionSession: Symbol('SmartCompactionSession'),
  MemoryExtractor: Symbol('MemoryExtractor'),
  ContextMonitor: Symbol('ContextMonitor'),
  CheckpointManager: Symbol('CheckpointManager'),
  ForkableSession: Symbol('ForkableSession'),
  OpenClawStyleOrchestrator: Symbol('OpenClawStyleOrchestrator'),
};
```

### Component Resolution

```typescript
// Consumers resolve dependencies from container
import { Container, Tokens } from './composition/Container.js';

const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
const eventBus = Container.resolve<IEventBus>(Tokens.EventBus);
```

---

## Event Bus Integration

### Event Publishing

All components publish domain events via `IEventBus`.

**Example: SubAgentManager**

```typescript
export class SubAgentManager {
  constructor(
    private modelSelector: ModelSelector,
    private eventBus: IEventBus,  // ← Injected from Phase 0
    private tracer: ITracer,
    private llmClient: ILLMClient
  ) {}

  async spawn(options: SpawnOptions): Promise<SpawnResult> {
    const agentId = generateId();
    
    // Publish spawn event
    await this.eventBus.publish(new SubAgentSpawnedEvent({
      agentId,
      task: options.task,
      model: selectedModel,
      label: options.label,
      context: options.context,
      timestamp: new Date(),
    }));

    try {
      // ... execution logic ...

      // Publish completion event
      await this.eventBus.publish(new SubAgentCompletedEvent({
        agentId,
        response,
        tokensUsed,
        duration,
        success: true,
        model: selectedModel,
        timestamp: new Date(),
      }));

      return result;
    } catch (error) {
      // Publish failure event
      await this.eventBus.publish(new SubAgentFailedEvent({
        agentId,
        task: options.task,
        error: error.message,
        errorType: error.constructor.name,
        model: selectedModel,
        duration: Date.now() - startTime,
        timestamp: new Date(),
      }));
      throw error;
    }
  }
}
```

### Event Definitions

**File:** `src/agent/sub-agents/events.ts`

```typescript
export class SubAgentSpawnedEvent {
  constructor(public readonly payload: {
    agentId: string;
    task: string;
    model: string;
    label?: string;
    context?: Message[];
    timestamp: Date;
  }) {}
}

export class SubAgentCompletedEvent {
  constructor(public readonly payload: {
    agentId: string;
    response: string;
    tokensUsed: number;
    duration: number;
    success: boolean;
    model: string;
    timestamp: Date;
  }) {}
}

// ... more event classes
```

### Event Subscription

External components can subscribe to events:

```typescript
const eventBus = Container.resolve<IEventBus>(Tokens.EventBus);

eventBus.subscribe(SubAgentSpawnedEvent, async (event) => {
  console.log('Agent spawned:', event.payload.agentId);
  // Log to monitoring system, update metrics, etc.
});
```

---

## Tracing Integration

### Span Creation

All async operations create trace spans via `ITracer`.

**Example: SubAgentManager**

```typescript
async spawn(options: SpawnOptions): Promise<SpawnResult> {
  // Create parent span
  const span = this.tracer.createSpan('SubAgentManager.spawn', {
    task: options.task,
    label: options.label,
  });

  try {
    // Model selection creates child span
    const model = this.modelSelector.selectForTask(taskType, complexity);

    // LLM call creates child span
    const response = await this.llmClient.chat({
      model,
      messages: context,
    });

    // End span with success
    span.end({ status: 'success', tokensUsed });
    return result;
  } catch (error) {
    // End span with error
    span.end({ status: 'error', error: error.message });
    throw error;
  }
}
```

### Span Hierarchy

```
SubAgentManager.spawn (5234ms)
  ├─ ComplexityAnalyzer.analyzeTask (12ms)
  ├─ ModelSelector.selectForTask (8ms)
  ├─ SmartCompactionSession.getSessionHistory (45ms)
  └─ LLMClient.chat (4850ms)
      ├─ HTTP Request (4820ms)
      └─ Response Processing (30ms)
```

### Span Attributes

```typescript
span.setAttribute('agentId', agentId);
span.setAttribute('task', task);
span.setAttribute('model', model);
span.setAttribute('tokensUsed', tokensUsed);
span.setAttribute('complexity', complexity);
```

---

## Configuration Integration

### Loading Configuration

Components read configuration via `IConfigLoader`.

**Example: ModelSelector**

```typescript
export class ModelSelector {
  constructor(
    private analyzer: ComplexityAnalyzer,
    private configLoader: IConfigLoader  // ← Injected
  ) {}

  async selectForTask(taskType: TaskType, complexity: number): Promise<string> {
    const config = await this.configLoader.load();
    
    const modelConfig = config.subAgents?.models || {};
    const defaultModel = modelConfig.default || 'gpt-4';
    const preferredByType = modelConfig.preferredByTaskType || {};

    // Use config values
    if (complexity > modelConfig.complexityThresholds?.high || 8) {
      return preferredByType[taskType] || defaultModel;
    }

    return defaultModel;
  }
}
```

### Configuration Schema

**File:** `config/default.json`

```json
{
  "subAgents": {
    "models": {
      "default": "github-copilot/claude-sonnet-4.5",
      "preferredByTaskType": {
        "code": "github-copilot/gpt-codex-5.3",
        "analysis": "github-copilot/claude-sonnet-4.5",
        "creative": "github-copilot/gpt-4",
        "general": "github-copilot/claude-sonnet-4.5"
      },
      "complexityThresholds": {
        "low": 3,
        "medium": 6,
        "high": 10
      }
    },
    "compaction": {
      "enabled": true,
      "maxMessages": 100,
      "triggerThreshold": 0.8
    },
    "spawning": {
      "defaultTimeout": 300000,
      "maxConcurrentSpawns": 10,
      "autoCleanup": true
    }
  }
}
```

---

## Tool System Integration

### Tool Registration

Sub-agent tools are registered with the Phase 0 tool system.

**File:** `src/agent/sub-agents/tools.ts`

```typescript
import { ToolRegistry } from '../../core/tools/ToolRegistry.js';
import { Container, Tokens } from '../../composition/Container.js';
import { SubAgentManager } from './SubAgentManager.js';

export function registerSubAgentTools(registry: ToolRegistry) {
  // sessions_spawn tool
  registry.register({
    name: 'sessions_spawn',
    description: 'Spawn a sub-agent to handle a task',
    parameters: {
      type: 'object',
      properties: {
        task: { type: 'string', required: true },
        label: { type: 'string', required: false },
        model: { type: 'string', required: false },
        timeout: { type: 'number', required: false },
      },
    },
    handler: async (params) => {
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      return await manager.spawn(params);
    },
  });

  // sessions_fork tool
  registry.register({
    name: 'sessions_fork',
    description: 'Fork a session with context inheritance',
    parameters: {
      type: 'object',
      properties: {
        task: { type: 'string', required: true },
        parentSessionId: { type: 'string', required: true },
        contextDepth: { 
          type: 'string',
          enum: ['full', 'recent', 'summary'],
          required: false,
        },
      },
    },
    handler: async (params) => {
      const forkable = Container.resolve<ForkableSession>(Tokens.ForkableSession);
      return await forkable.fork(params);
    },
  });

  // Additional tools...
}

// Called during bootstrap
export async function bootstrap() {
  // ... Phase 0 setup ...

  const toolRegistry = Container.resolve<ToolRegistry>(Tokens.ToolRegistry);
  registerSubAgentTools(toolRegistry);
}
```

### Tool Invocation

Tools can be invoked by agents or external callers:

```typescript
const toolSystem = Container.resolve<ToolSystem>(Tokens.ToolSystem);

const result = await toolSystem.invoke('sessions_spawn', {
  task: 'Analyze this code',
  label: 'code-analyzer',
});
```

---

## LLM Client Integration

### Using ILLMClient

All LLM calls go through `ILLMClient` from Phase 0.

**Example: SubAgentManager**

```typescript
export class SubAgentManager {
  constructor(
    private modelSelector: ModelSelector,
    private eventBus: IEventBus,
    private tracer: ITracer,
    private llmClient: ILLMClient  // ← Phase 0 LLM client
  ) {}

  async spawn(options: SpawnOptions): Promise<SpawnResult> {
    const model = this.modelSelector.selectForTask(taskType, complexity);

    // Use Phase 0 LLM client
    const response = await this.llmClient.chat({
      model,
      messages: context,
      temperature: 0.7,
      maxTokens: options.maxTokens,
    });

    return {
      agentId,
      response: response.content,
      model: response.model,
      tokensUsed: response.usage.totalTokens,
      duration: Date.now() - startTime,
    };
  }
}
```

### Model Abstraction

`ILLMClient` abstracts provider differences:
- OpenAI
- Anthropic
- Azure OpenAI
- Local models

Sub-agent components don't need provider-specific code.

---

## Integration Summary

### Phase 0 Services Used

| Service | Purpose | Components Using |
|---------|---------|------------------|
| **IEventBus** | Event publishing | All components |
| **ITracer** | Distributed tracing | All async operations |
| **IConfigLoader** | Configuration | ModelSelector, SmartCompaction |
| **ILLMClient** | LLM access | SubAgentManager, MemoryExtractor |
| **Container** | Dependency injection | All components |
| **ToolRegistry** | Tool registration | Tool definitions |

### Integration Points

1. **Bootstrap**: Components registered in container
2. **Construction**: Dependencies injected via constructor
3. **Runtime**: Services called via interfaces
4. **Events**: Published to event bus
5. **Tracing**: Spans created for operations
6. **Configuration**: Loaded via config loader
7. **LLM**: Called via LLM client
8. **Tools**: Registered in tool system

---

## Benefits of Phase 0 Integration

### 1. Loose Coupling

Components depend on interfaces, not implementations:
- Easy to swap implementations
- Test with mocks
- No circular dependencies

### 2. Observability

Built-in observability via Phase 0:
- All events logged
- All operations traced
- Configuration centralized

### 3. Consistency

Consistent patterns across system:
- Same DI pattern
- Same event pattern
- Same tracing pattern

### 4. Testability

Easy to test with mocks:
```typescript
const mockEventBus = new MockEventBus();
const mockTracer = new MockTracer();
const mockLLMClient = new MockLLMClient();

const manager = new SubAgentManager(
  mockSelector,
  mockEventBus,
  mockTracer,
  mockLLMClient
);
```

### 5. Extensibility

Easy to extend:
- Add new event subscribers
- Add new trace processors
- Add new config sources
- Add new tool handlers

---

## Testing Phase 0 Integration

### Integration Tests

**File:** `tests/integration/workflows/phase-0-validation.test.ts`

```typescript
describe('Phase 0 Integration', () => {
  it('should publish events to EventBus', async () => {
    const eventBus = Container.resolve<IEventBus>(Tokens.EventBus);
    const events: SubAgentSpawnedEvent[] = [];

    eventBus.subscribe(SubAgentSpawnedEvent, async (e) => {
      events.push(e);
    });

    const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
    await manager.spawn({ task: 'Test', label: 'test' });

    expect(events.length).toBe(1);
  });

  it('should create trace spans', async () => {
    const tracer = Container.resolve<ITracer>(Tokens.Tracer);
    const spans: any[] = [];

    const originalCreateSpan = tracer.createSpan.bind(tracer);
    tracer.createSpan = (name, attrs) => {
      spans.push({ name, attrs });
      return originalCreateSpan(name, attrs);
    };

    const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
    await manager.spawn({ task: 'Test', label: 'test' });

    expect(spans.length).toBeGreaterThan(0);
  });
});
```

---

## See Also

- [Architecture.md](./Architecture.md) - Overall architecture
- [Component-Responsibilities.md](./Component-Responsibilities.md) - Component details
- [API.md](./API.md) - API reference
- [Events.md](./Events.md) - Event documentation
