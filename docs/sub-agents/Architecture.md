# Sub-Agent System Architecture

Comprehensive architecture documentation for OpenClaw Phase 2 Sub-Agent System.

## Table of Contents

1. [Overview](#overview)
2. [System Architecture](#system-architecture)
3. [Component Hierarchy](#component-hierarchy)
4. [Data Flow](#data-flow)
5. [Design Principles](#design-principles)
6. [Technology Stack](#technology-stack)

---

## Overview

The Sub-Agent System enables OpenClaw to spawn independent sub-agents for task delegation, parallel execution, and context management. Built on Phase 0 infrastructure, it provides:

- **Intelligent Model Selection**: Automatic model choice based on task complexity
- **Context Management**: Infinite sessions with smart compaction
- **Parallel Execution**: Concurrent sub-agent spawning
- **Session Forking**: Context inheritance with multiple strategies
- **Observability**: Full event and tracing integration

---

## System Architecture

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      Main Agent                             │
│  ┌────────────────────────────────────────────────────────┐ │
│  │         OpenClawStyleOrchestrator                      │ │
│  │  (High-level API matching OpenClaw patterns)          │ │
│  └────────────────────────────────────────────────────────┘ │
└──────────────────────┬──────────────────────────────────────┘
                       │
       ┌───────────────┴───────────────┐
       │                               │
┌──────▼──────┐              ┌────────▼────────┐
│ SubAgent    │              │  Forkable       │
│ Manager     │              │  Session        │
│             │              │                 │
│ - spawn     │              │ - fork          │
│ - spawnMult │              │ - strategies    │
│ - list      │              │                 │
│ - destroy   │              │                 │
└──────┬──────┘              └────────┬────────┘
       │                               │
       │         ┌─────────────────────┘
       │         │
       ▼         ▼
┌─────────────────────────┐
│   ModelSelector         │
│                         │
│ - selectForTask         │
│ - selectBestAvailable   │
│ - selectWithinBudget    │
└────────┬────────────────┘
         │
         ▼
┌─────────────────────────┐
│  ComplexityAnalyzer     │
│                         │
│ - analyzeTask           │
│ - inferTaskType         │
└─────────────────────────┘

       ┌─────────────────────────────────┐
       │    SmartCompactionSession       │
       │                                 │
       │ - createSession                 │
       │ - compactManually               │
       │ - addMessage                    │
       └────────┬────────────────────────┘
                │
    ┌───────────┼───────────┐
    │           │           │
    ▼           ▼           ▼
┌────────┐  ┌──────┐  ┌─────────────┐
│Memory  │  │Contxt│  │ Checkpoint  │
│Extract │  │Monitr│  │ Manager     │
│        │  │      │  │             │
└────────┘  └──────┘  └─────────────┘
```

### Phase 0 Integration

```
┌─────────────────────────────────────────────────────┐
│              Phase 0 Infrastructure                 │
│  ┌──────────┐  ┌──────────┐  ┌──────────────────┐ │
│  │ Event    │  │ Tracer   │  │ Config           │ │
│  │ Bus      │  │          │  │ Loader           │ │
│  └──────────┘  └──────────┘  └──────────────────┘ │
│                                                     │
│  ┌──────────┐  ┌──────────┐  ┌──────────────────┐ │
│  │ DI       │  │ Tool     │  │ LLM              │ │
│  │Container │  │ System   │  │ Client           │ │
│  └──────────┘  └──────────┘  └──────────────────┘ │
└──────────────────────┬──────────────────────────────┘
                       │
                       │ Uses
                       ▼
        ┌──────────────────────────────┐
        │   Phase 2: Sub-Agent System  │
        │                              │
        │  All components depend on    │
        │  Phase 0 infrastructure      │
        └──────────────────────────────┘
```

---

## Component Hierarchy

### Layer 1: Orchestration

- **OpenClawStyleOrchestrator**: High-level facade
  - Simplifies common patterns
  - Provides OpenClaw-compatible API
  - Delegates to managers

### Layer 2: Management

- **SubAgentManager**: Sub-agent lifecycle
  - Spawn/destroy agents
  - Track active agents
  - Parallel execution
  
- **ForkableSession**: Session forking
  - Context inheritance
  - Strategy selection
  - Parent-child relationships

### Layer 3: Intelligence

- **ModelSelector**: Model selection logic
  - Task-based selection
  - Complexity-based selection
  - Cost-aware selection
  
- **ComplexityAnalyzer**: Task analysis
  - Complexity scoring
  - Task type inference
  - Confidence scoring

### Layer 4: Context Management

- **SmartCompactionSession**: Session management
  - Infinite sessions
  - Auto-compaction
  - Memory persistence
  
- **MemoryExtractor**: Memory extraction
  - AI-based extraction
  - Importance scoring
  - Summary generation
  
- **ContextMonitor**: Context monitoring
  - Size tracking
  - Trigger detection
  - Token estimation
  
- **CheckpointManager**: Checkpointing
  - State snapshots
  - Restoration
  - History management

---

## Data Flow

### Spawn Flow

```
User Request
    │
    ▼
┌─────────────────────┐
│ SubAgentManager     │
│ .spawn(options)     │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ ComplexityAnalyzer  │  ─── analyzes task
│ .analyzeTask()      │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ ModelSelector       │  ─── selects model
│ .selectForTask()    │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ EventBus            │  ─── publishes SubAgentSpawnedEvent
│ .publish()          │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Tracer              │  ─── creates span
│ .createSpan()       │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ LLMClient           │  ─── executes task
│ .chat()             │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ EventBus            │  ─── publishes SubAgentCompletedEvent
│ .publish()          │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Cleanup             │  ─── removes agent
└──────────┬──────────┘
           │
           ▼
      Return Result
```

### Fork Flow

```
Fork Request
    │
    ▼
┌─────────────────────┐
│ ForkableSession     │
│ .fork(options)      │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ SmartCompaction     │  ─── retrieves parent context
│ .getSessionHistory()│
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Context Strategy    │  ─── applies strategy
│ (full/recent/sum)   │      (full/recent/summary)
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ SubAgentManager     │  ─── spawns with context
│ .spawn()            │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ EventBus            │  ─── publishes SubAgentForkedEvent
│ .publish()          │
└──────────┬──────────┘
           │
           ▼
      Return Result
```

### Compaction Flow

```
Compaction Trigger
    │
    ▼
┌─────────────────────┐
│ SmartCompaction     │
│ .compactManually()  │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ MemoryExtractor     │  ─── extracts memories
│ .extractFromHistory()│
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ EventBus            │  ─── publishes MemoryExtractedEvent
│ .publish()          │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ File System         │  ─── writes to daily file
│ (./memory/YYYY...)  │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ CheckpointManager   │  ─── creates checkpoint
│ .createCheckpoint() │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ EventBus            │  ─── publishes events
│ .publish()          │
└──────────┬──────────┘
           │
           ▼
      Return Result
```

---

## Design Principles

### 1. Dependency Inversion

All components depend on abstractions (interfaces) from Phase 0:
- `IEventBus` for events
- `ITracer` for tracing
- `IConfigLoader` for configuration
- `ILLMClient` for LLM access

### 2. Single Responsibility

Each component has one clear responsibility:
- **ModelSelector**: Only model selection
- **MemoryExtractor**: Only memory extraction
- **SubAgentManager**: Only agent lifecycle

### 3. Open/Closed Principle

Components are open for extension, closed for modification:
- New fork strategies can be added
- New model selection algorithms can be plugged in
- New compaction strategies can be implemented

### 4. Event-Driven Architecture

All significant operations publish events:
- Enables monitoring without coupling
- Allows multiple subscribers
- Supports audit logging

### 5. Observability First

Every operation is traced:
- Spans created for all async operations
- Attributes capture important data
- Hierarchical span structure

---

## Technology Stack

### Core
- **TypeScript**: Type-safe development
- **Node.js**: Runtime environment
- **ES Modules**: Modern module system

### Phase 0 Dependencies
- **DI Container**: Dependency injection
- **Event Bus**: Event publishing/subscription
- **Tracer**: Distributed tracing
- **Config Loader**: Configuration management
- **LLM Client**: AI model access

### Testing
- **Jest**: Unit and integration testing
- **Mock implementations**: Phase 0 mocks

### File System
- **fs/promises**: Async file operations
- **Memory files**: Markdown format

---

## Scalability Considerations

### Horizontal Scaling

Components designed for horizontal scaling:
- Stateless operations
- No shared mutable state
- Event-based coordination

### Performance Optimization

- **Parallel execution**: spawnMultiple for concurrency
- **Context strategies**: Choose appropriate strategy
- **Compaction**: Reduce token usage
- **Checkpointing**: Fast state restoration

### Resource Management

- **Auto-cleanup**: Agents cleaned after completion
- **Memory limits**: Configurable per spawn
- **Token limits**: Max tokens per spawn
- **Timeout handling**: Prevent runaway agents

---

## Security Considerations

### Isolation

- Each sub-agent has isolated context
- No cross-agent communication by default
- Parent-child relationships explicit (fork)

### Access Control

- Tool system controls agent capabilities
- Configuration controls resource limits
- Event bus provides audit trail

### Data Privacy

- Context not shared between agents
- Memory files written to configured directory
- Checkpoints stored securely

---

## Extension Points

### Adding New Components

1. Implement Phase 0 interfaces
2. Register in DI container
3. Publish appropriate events
4. Add tracing spans
5. Document in API.md

### Custom Strategies

- **Fork strategies**: Implement `ContextStrategy` interface
- **Model selection**: Extend `ModelSelector`
- **Compaction**: Implement `CompactionStrategy`

### Integration

- **External systems**: Subscribe to events
- **Monitoring**: Consume tracing spans
- **Metrics**: Aggregate event data

---

## See Also

- [Phase-0-Integration.md](./Phase-0-Integration.md) - Phase 0 integration details
- [Component-Responsibilities.md](./Component-Responsibilities.md) - Component docs
- [Decision-Trees.md](./Decision-Trees.md) - Decision logic
- [Sequence-Diagrams.md](./Sequence-Diagrams.md) - Detailed sequences
- [API.md](./API.md) - API reference
