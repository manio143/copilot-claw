# Sequence Diagrams

Detailed sequence diagrams for key sub-agent system workflows.

## Overview

This document provides detailed sequence diagrams using Mermaid syntax for all major workflows.

---

## 1. Spawn Workflow Sequence

### Basic Spawn

```mermaid
sequenceDiagram
    participant User
    participant Manager as SubAgentManager
    participant Selector as ModelSelector
    participant Analyzer as ComplexityAnalyzer
    participant EventBus
    participant Tracer
    participant LLM as LLMClient
    
    User->>Manager: spawn({ task, label })
    activate Manager
    
    Manager->>Tracer: createSpan("spawn")
    Manager->>Analyzer: analyzeTask(task)
    activate Analyzer
    Analyzer-->>Manager: { taskType, complexity }
    deactivate Analyzer
    
    Manager->>Selector: selectForTask(type, complexity)
    activate Selector
    Selector-->>Manager: model
    deactivate Selector
    
    Manager->>EventBus: publish(SubAgentSpawnedEvent)
    
    Manager->>LLM: chat({ model, messages })
    activate LLM
    LLM-->>Manager: response
    deactivate LLM
    
    Manager->>EventBus: publish(SubAgentCompletedEvent)
    Manager->>Tracer: endSpan({ status: success })
    
    Manager-->>User: SpawnResult
    deactivate Manager
```

### With Error Handling

```mermaid
sequenceDiagram
    participant User
    participant Manager as SubAgentManager
    participant Selector as ModelSelector
    participant EventBus
    participant LLM as LLMClient
    
    User->>Manager: spawn({ task })
    activate Manager
    
    Manager->>Selector: selectForTask(type, complexity)
    Selector-->>Manager: model
    
    Manager->>EventBus: publish(SubAgentSpawnedEvent)
    
    Manager->>LLM: chat({ model, messages })
    activate LLM
    LLM-->>Manager: Error (timeout)
    deactivate LLM
    
    Manager->>EventBus: publish(SubAgentFailedEvent)
    
    Manager-->>User: Error
    deactivate Manager
```

---

## 2. Fork Workflow Sequence

### Fork with Recent Context

```mermaid
sequenceDiagram
    participant User
    participant Forkable as ForkableSession
    participant Compaction as SmartCompactionSession
    participant Manager as SubAgentManager
    participant EventBus
    
    User->>Forkable: fork({ task, parentId, recent })
    activate Forkable
    
    Forkable->>Compaction: getSessionHistory(parentId)
    activate Compaction
    Compaction-->>Forkable: messages[]
    deactivate Compaction
    
    Note over Forkable: Apply "recent" strategy<br/>Keep last N messages
    
    Forkable->>Manager: spawn({ task, context })
    activate Manager
    Manager-->>Forkable: SpawnResult
    deactivate Manager
    
    Forkable->>EventBus: publish(SubAgentForkedEvent)
    
    Forkable-->>User: ForkResult
    deactivate Forkable
```

### Fork with Summary

```mermaid
sequenceDiagram
    participant User
    participant Forkable as ForkableSession
    participant Compaction as SmartCompactionSession
    participant Extractor as MemoryExtractor
    participant Manager as SubAgentManager
    participant LLM as LLMClient
    
    User->>Forkable: fork({ task, parentId, summary })
    activate Forkable
    
    Forkable->>Compaction: getSessionHistory(parentId)
    Compaction-->>Forkable: messages[]
    
    Forkable->>Extractor: extractSummary(messages)
    activate Extractor
    Extractor->>LLM: generate_summary(messages)
    LLM-->>Extractor: summary_text
    Extractor-->>Forkable: summary
    deactivate Extractor
    
    Note over Forkable: Create context with<br/>system messages + summary
    
    Forkable->>Manager: spawn({ task, context })
    Manager-->>Forkable: SpawnResult
    
    Forkable-->>User: ForkResult
    deactivate Forkable
```

---

## 3. Compaction Workflow Sequence

### Manual Compaction

```mermaid
sequenceDiagram
    participant User
    participant Compaction as SmartCompactionSession
    participant Monitor as ContextMonitor
    participant Extractor as MemoryExtractor
    participant Checkpoint as CheckpointManager
    participant EventBus
    participant FileSystem
    
    User->>Compaction: compactManually(sessionId)
    activate Compaction
    
    Compaction->>Compaction: getSession(sessionId)
    
    Note over Compaction: Current: 100 messages
    
    Compaction->>Monitor: shouldCompact(100, 100)
    Monitor-->>Compaction: true
    
    Compaction->>Extractor: extractFromHistory(messages)
    activate Extractor
    Extractor-->>Compaction: memories[]
    deactivate Extractor
    
    Compaction->>EventBus: publish(MemoryExtractedEvent)
    
    Compaction->>FileSystem: write(memories, dailyFile)
    
    Note over Compaction: Compact context:<br/>100 → 25 messages
    
    Compaction->>Checkpoint: createCheckpoint(sessionId, context)
    activate Checkpoint
    Checkpoint-->>Compaction: checkpoint
    deactivate Checkpoint
    
    Compaction->>EventBus: publish(ContextCompactedEvent)
    Compaction->>EventBus: publish(CheckpointCreatedEvent)
    
    Compaction-->>User: CompactionResult
    deactivate Compaction
```

### Auto-Compaction Trigger

```mermaid
sequenceDiagram
    participant User
    participant Compaction as SmartCompactionSession
    participant Monitor as ContextMonitor
    
    User->>Compaction: addMessage(sessionId, message)
    activate Compaction
    
    Compaction->>Compaction: session.messages.push(message)
    
    Note over Compaction: Check if compaction needed
    
    Compaction->>Monitor: shouldCompact(85, 100)
    Monitor-->>Compaction: true (>80%)
    
    Note over Compaction: Auto-trigger compaction
    
    Compaction->>Compaction: compactManually(sessionId)
    
    Compaction-->>User: success
    deactivate Compaction
```

---

## 4. Parallel Execution Sequence

### Spawn Multiple

```mermaid
sequenceDiagram
    participant User
    participant Manager as SubAgentManager
    participant Selector as ModelSelector
    participant EventBus
    participant LLM1 as LLMClient (Agent 1)
    participant LLM2 as LLMClient (Agent 2)
    participant LLM3 as LLMClient (Agent 3)
    
    User->>Manager: spawnMultiple([task1, task2, task3])
    activate Manager
    
    par Spawn Agent 1
        Manager->>Selector: selectForTask(...)
        Selector-->>Manager: model1
        Manager->>EventBus: publish(Spawned #1)
        Manager->>LLM1: chat(task1)
        LLM1-->>Manager: response1
        Manager->>EventBus: publish(Completed #1)
    and Spawn Agent 2
        Manager->>Selector: selectForTask(...)
        Selector-->>Manager: model2
        Manager->>EventBus: publish(Spawned #2)
        Manager->>LLM2: chat(task2)
        LLM2-->>Manager: response2
        Manager->>EventBus: publish(Completed #2)
    and Spawn Agent 3
        Manager->>Selector: selectForTask(...)
        Selector-->>Manager: model3
        Manager->>EventBus: publish(Spawned #3)
        Manager->>LLM3: chat(task3)
        LLM3-->>Manager: response3
        Manager->>EventBus: publish(Completed #3)
    end
    
    Manager-->>User: [result1, result2, result3]
    deactivate Manager
```

---

## 5. Model Selection Sequence

### Complexity-Based Selection

```mermaid
sequenceDiagram
    participant Manager as SubAgentManager
    participant Selector as ModelSelector
    participant Analyzer as ComplexityAnalyzer
    participant Config as ConfigLoader
    
    Manager->>Selector: selectForTask(task)
    activate Selector
    
    Selector->>Analyzer: analyzeTask(task)
    activate Analyzer
    
    Note over Analyzer: Keyword analysis<br/>Length analysis<br/>Pattern matching
    
    Analyzer-->>Selector: { taskType: 'code', complexity: 8 }
    deactivate Analyzer
    
    Selector->>Config: load()
    activate Config
    Config-->>Selector: config
    deactivate Config
    
    Note over Selector: complexity >= 8<br/>taskType == 'code'<br/>→ Use powerful code model
    
    Selector-->>Manager: 'gpt-codex-5.3'
    deactivate Selector
```

### Fallback Chain

```mermaid
sequenceDiagram
    participant Manager as SubAgentManager
    participant Selector as ModelSelector
    participant LLM as LLMClient
    
    Manager->>Selector: selectBestAvailable(['gpt-5', 'gpt-4'])
    activate Selector
    
    Selector->>LLM: isAvailable('gpt-5')
    LLM-->>Selector: false
    
    Selector->>LLM: isAvailable('gpt-4')
    LLM-->>Selector: true
    
    Selector-->>Manager: 'gpt-4'
    deactivate Selector
```

---

## 6. Event Publishing Sequence

### Complete Event Flow

```mermaid
sequenceDiagram
    participant Manager as SubAgentManager
    participant EventBus
    participant Monitor1 as Logger
    participant Monitor2 as Metrics
    participant Monitor3 as Auditor
    
    Manager->>EventBus: publish(SubAgentSpawnedEvent)
    activate EventBus
    
    par Notify Subscribers
        EventBus->>Monitor1: onEvent(event)
        activate Monitor1
        Monitor1-->>Monitor1: log('Agent spawned')
        deactivate Monitor1
    and
        EventBus->>Monitor2: onEvent(event)
        activate Monitor2
        Monitor2-->>Monitor2: metrics.increment('spawns')
        deactivate Monitor2
    and
        EventBus->>Monitor3: onEvent(event)
        activate Monitor3
        Monitor3-->>Monitor3: audit.record(event)
        deactivate Monitor3
    end
    
    EventBus-->>Manager: published
    deactivate EventBus
```

---

## 7. Checkpoint Workflow Sequence

### Create and Restore

```mermaid
sequenceDiagram
    participant User
    participant Checkpoint as CheckpointManager
    participant EventBus
    participant FileSystem
    
    rect rgb(200, 220, 250)
    note right of User: Create Checkpoint
    User->>Checkpoint: createCheckpoint(sessionId, messages)
    activate Checkpoint
    
    Checkpoint->>FileSystem: write(.checkpoints/session-123.json)
    Checkpoint->>EventBus: publish(CheckpointCreatedEvent)
    
    Checkpoint-->>User: { id, messageCount, timestamp }
    deactivate Checkpoint
    end
    
    rect rgb(250, 220, 200)
    note right of User: Restore Checkpoint
    User->>Checkpoint: restoreCheckpoint(checkpointId)
    activate Checkpoint
    
    Checkpoint->>FileSystem: read(.checkpoints/session-123.json)
    FileSystem-->>Checkpoint: checkpoint_data
    
    Checkpoint->>EventBus: publish(CheckpointRestoredEvent)
    
    Checkpoint-->>User: messages[]
    deactivate Checkpoint
    end
```

---

## 8. Complete End-to-End Workflow

### Research → Analysis → Summary

```mermaid
sequenceDiagram
    participant User
    participant Manager as SubAgentManager
    participant Forkable as ForkableSession
    participant Compaction as SmartCompactionSession
    
    rect rgb(240, 240, 255)
    note right of User: Phase 1: Parallel Research
    User->>Manager: spawnMultiple([task1, task2, task3])
    activate Manager
    Manager-->>User: [result1, result2, result3]
    deactivate Manager
    end
    
    rect rgb(255, 240, 240)
    note right of User: Phase 2: Create Session
    User->>Compaction: createSession({ context: results })
    activate Compaction
    Compaction-->>User: sessionId
    deactivate Compaction
    end
    
    rect rgb(240, 255, 240)
    note right of User: Phase 3: Analysis Fork
    User->>Forkable: fork({ task: 'analyze', parentId, full })
    activate Forkable
    Forkable-->>User: analysis_result
    deactivate Forkable
    end
    
    rect rgb(255, 255, 240)
    note right of User: Phase 4: Summary Fork
    User->>Forkable: fork({ task: 'summarize', parentId, summary })
    activate Forkable
    Forkable-->>User: summary_result
    deactivate Forkable
    end
    
    rect rgb(240, 255, 255)
    note right of User: Phase 5: Compact
    User->>Compaction: compactManually(sessionId)
    activate Compaction
    Compaction-->>User: compaction_result
    deactivate Compaction
    end
```

---

## 9. Error Recovery Sequence

### Spawn with Retry

```mermaid
sequenceDiagram
    participant User
    participant Manager as SubAgentManager
    participant LLM as LLMClient
    participant EventBus
    
    User->>Manager: spawn({ task })
    activate Manager
    
    loop Retry up to 3 times
        Manager->>LLM: chat(task)
        activate LLM
        
        alt Success
            LLM-->>Manager: response
            Manager->>EventBus: publish(CompletedEvent)
            Manager-->>User: result
        else Timeout
            LLM-->>Manager: TimeoutError
            deactivate LLM
            Note over Manager: Wait (backoff)<br/>Retry...
        else Final Failure
            Manager->>EventBus: publish(FailedEvent)
            Manager-->>User: Error
        end
    end
    
    deactivate Manager
```

---

## 10. Tool Invocation Sequence

### Via Tool System

```mermaid
sequenceDiagram
    participant Agent
    participant ToolSystem
    participant ToolHandler
    participant Manager as SubAgentManager
    participant LLM as LLMClient
    
    Agent->>ToolSystem: invoke('sessions_spawn', params)
    activate ToolSystem
    
    ToolSystem->>ToolHandler: handle(params)
    activate ToolHandler
    
    ToolHandler->>Manager: spawn(params)
    activate Manager
    
    Manager->>LLM: chat(task)
    LLM-->>Manager: response
    
    Manager-->>ToolHandler: result
    deactivate Manager
    
    ToolHandler-->>ToolSystem: formatted_result
    deactivate ToolHandler
    
    ToolSystem-->>Agent: result
    deactivate ToolSystem
```

---

## Summary

### Key Patterns

1. **Event Publishing**: All significant operations publish events
2. **Tracing**: Spans created for all async operations
3. **Delegation**: Components delegate to specialists
4. **Error Handling**: Try-catch with failure events
5. **Parallel Execution**: Promise.all for concurrent work

### Timing Examples

| Operation | Typical Duration | Notes |
|-----------|-----------------|-------|
| analyzeTask | 5-20ms | Pure logic |
| selectForTask | 10-30ms | Includes config load |
| spawn | 2-10s | Depends on LLM |
| fork (recent) | 2-10s | Similar to spawn |
| fork (summary) | 5-15s | Extra LLM call |
| compactManually | 500ms-2s | Depends on history size |
| spawnMultiple (3) | 2-10s | Parallel execution |

---

## See Also

- [Architecture.md](./Architecture.md) - System architecture
- [Component-Responsibilities.md](./Component-Responsibilities.md) - Component details
- [Decision-Trees.md](./Decision-Trees.md) - Decision logic
- [API.md](./API.md) - API reference
