# Decision Trees

Decision flow diagrams for key sub-agent system decisions.

## Overview

This document visualizes the decision-making logic for model selection, context cloning, and workflow choices.

---

## 1. Model Selection Decision Tree

### Input → Model Flow

```
Task Description
      │
      ▼
┌─────────────────────┐
│ ComplexityAnalyzer  │
│ .analyzeTask()      │
└──────────┬──────────┘
           │
           ├─── taskType: 'code' | 'analysis' | 'creative' | 'general'
           └─── complexity: 0-10
           │
           ▼
┌─────────────────────┐
│  ModelSelector      │
│  .selectForTask()   │
└──────────┬──────────┘
           │
           ▼
      [Explicit Model Override?]
           │
    ┌──────┴──────┐
    YES            NO
    │              │
    ▼              ▼
Use Override   Continue...
    │              │
    │              ▼
    │      [Complexity >= 8?]
    │              │
    │       ┌──────┴──────┐
    │       YES            NO
    │       │              │
    │       ▼              ▼
    │  High Power     [Complexity >= 4?]
    │  Model              │
    │  (gpt-codex)  ┌─────┴─────┐
    │       │       YES          NO
    │       │       │            │
    │       │       ▼            ▼
    │       │  Medium       Low Power
    │       │  Model        Model
    │       │  (claude)     (gpt-3.5)
    │       │       │            │
    └───────┴───────┴────────────┘
                    │
                    ▼
            Selected Model
```

### Detailed Decision Logic

```
IF explicit model override:
    RETURN override model

task_type = analyze_task_type(task)
complexity = analyze_complexity(task)

IF complexity >= config.high_threshold (default: 8):
    IF task_type == 'code':
        RETURN config.models.code.powerful  # gpt-codex-5.3
    ELSE:
        RETURN config.models.general.powerful  # claude-opus

ELIF complexity >= config.medium_threshold (default: 4):
    IF task_type == 'code':
        RETURN config.models.code.standard  # gpt-4
    ELSE:
        RETURN config.models.general.standard  # claude-sonnet

ELSE:  # complexity < 4
    RETURN config.models.default  # gpt-3.5-turbo

IF selected model unavailable:
    RETURN first available from fallback chain
```

### Complexity Scoring Algorithm

```
base_score = 1

# Length factor
IF task.length > 500:
    score += 2
ELIF task.length > 200:
    score += 1

# Keyword detection
IF contains(["implement", "algorithm", "optimize", "design"]):
    score += 3
IF contains(["analyze", "evaluate", "compare"]):
    score += 2
IF contains(["simple", "basic", "quick"]):
    score -= 2

# Technical terms
technical_terms = count(["class", "function", "api", "database", "architecture"])
score += min(technical_terms, 3)

# Code indicators
IF contains code blocks or syntax:
    score += 2

RETURN clamp(score, 0, 10)
```

### Task Type Inference

```
code_keywords = ["implement", "function", "class", "debug", "refactor", "code"]
analysis_keywords = ["analyze", "compare", "evaluate", "assess"]
creative_keywords = ["write", "create", "design", "story", "poem"]

code_score = count_matches(task, code_keywords)
analysis_score = count_matches(task, analysis_keywords)
creative_score = count_matches(task, creative_keywords)

IF code_score > max(analysis_score, creative_score):
    RETURN 'code'
ELIF analysis_score > creative_score:
    RETURN 'analysis'
ELIF creative_score > 0:
    RETURN 'creative'
ELSE:
    RETURN 'general'
```

---

## 2. Context Cloning Strategy Decision Tree

### Fork Strategy Selection

```
Fork Request
      │
      ▼
[Explicit strategy specified?]
      │
  ┌───┴───┐
  YES      NO
  │        │
  │        ▼
  │   Use default
  │   (from config)
  │        │
  └────────┘
      │
      ▼
[Which strategy?]
      │
  ┌───┴────────┬─────────┐
  │            │         │
FULL        RECENT    SUMMARY
  │            │         │
  ▼            ▼         ▼
Clone       Clone     Generate
all         recent    AI summary
messages    N msgs    
  │            │         │
  └────────────┴─────────┘
           │
           ▼
    Cloned Context
```

### Strategy Decision Logic

```python
def choose_fork_strategy(parent_session_id, explicit_strategy=None):
    if explicit_strategy:
        return explicit_strategy
    
    parent_history = get_session_history(parent_session_id)
    message_count = len(parent_history)
    estimated_tokens = estimate_tokens(parent_history)
    
    # Decision based on parent size
    if message_count <= 10:
        return 'full'  # Small enough for full clone
    
    elif message_count <= 50:
        return 'recent'  # Medium size, use recent
    
    else:  # message_count > 50
        return 'summary'  # Large, use summary
```

### Clone Implementation

**Full Strategy:**
```python
def clone_full(parent_messages):
    # Clone all messages
    return copy.deepcopy(parent_messages)
```

**Recent Strategy:**
```python
def clone_recent(parent_messages, recent_count=10):
    # Keep system messages
    system_messages = [m for m in parent_messages if m.role == 'system']
    
    # Get recent non-system messages
    other_messages = [m for m in parent_messages if m.role != 'system']
    recent_messages = other_messages[-recent_count:]
    
    return system_messages + recent_messages
```

**Summary Strategy:**
```python
def clone_summary(parent_messages):
    # Keep system messages
    system_messages = [m for m in parent_messages if m.role == 'system']
    
    # Generate AI summary of conversation
    summary_text = await generate_summary(parent_messages)
    summary_message = {
        'role': 'system',
        'content': f'Previous conversation summary:\n{summary_text}'
    }
    
    return system_messages + [summary_message]
```

---

## 3. Fork vs Spawn Decision Tree

### When to Fork vs Spawn

```
Need to delegate task?
      │
      ▼
[Does task need parent context?]
      │
  ┌───┴───┐
  YES      NO
  │        │
  │        ▼
  │    Use SPAWN
  │    (independent)
  │        │
  ▼        │
[How much context needed?]
  │        │
  ├─────┐  │
  │     │  │
FULL  SOME │
  │     │  │
  ▼     ▼  │
FORK  FORK │
(full)(recent)
  │     │  │
  └─────┴──┘
      │
      ▼
  Execute
```

### Decision Matrix

| Scenario | Use | Strategy | Reason |
|----------|-----|----------|--------|
| Independent research | Spawn | N/A | No context needed |
| Summarize discussion | Fork | Recent | Need recent context |
| Analyze entire chat | Fork | Full | Need all context |
| Long conversation summary | Fork | Summary | Too much context |
| Parallel analysis | Spawn Multiple | N/A | Independent tasks |
| Branch exploration | Fork | Recent | Context-aware branch |

### Code Example

```typescript
// Decision helper
function decideSpawnMethod(taskType: string, needsContext: boolean, contextSize: number) {
  if (!needsContext) {
    return { method: 'spawn', strategy: null };
  }
  
  if (contextSize <= 10) {
    return { method: 'fork', strategy: 'full' };
  } else if (contextSize <= 50) {
    return { method: 'fork', strategy: 'recent' };
  } else {
    return { method: 'fork', strategy: 'summary' };
  }
}
```

---

## 4. Compaction Trigger Decision Tree

### When to Compact

```
Add message to session
      │
      ▼
[Auto-compaction enabled?]
      │
  ┌───┴───┐
  NO       YES
  │        │
  ▼        ▼
Skip    [Message count >= threshold?]
         │
     ┌───┴───┐
     NO       YES
     │        │
     ▼        ▼
    Skip    [OR token count >= threshold?]
             │
         ┌───┴───┐
         NO       YES
         │        │
         ▼        ▼
        Skip    TRIGGER COMPACTION
                 │
                 ▼
          [Compact workflow]
```

### Threshold Calculation

```python
def should_compact(current_messages, max_messages, trigger_threshold=0.8):
    # Check message count
    if current_messages >= max_messages * trigger_threshold:
        return True
    
    # Check token count
    estimated_tokens = estimate_tokens(messages)
    max_tokens = config.max_tokens
    if estimated_tokens >= max_tokens * trigger_threshold:
        return True
    
    return False

# Example:
# max_messages = 100, threshold = 0.8
# Trigger at 80 messages
```

---

## 5. Parallel vs Sequential Decision Tree

### Execution Strategy

```
Multiple tasks to execute?
      │
      ▼
[Tasks independent?]
      │
  ┌───┴───┐
  YES      NO
  │        │
  ▼        ▼
[All same priority?]  Use SEQUENTIAL
  │        │          (dependencies)
  ┌───┴───┐           │
  YES      NO         │
  │        │          │
  ▼        ▼          │
Use      Priority     │
PARALLEL  queue       │
  │        │          │
  └────────┴──────────┘
           │
           ▼
       Execute
```

### Performance Decision

```python
def decide_execution_strategy(tasks):
    # Check for dependencies
    if has_dependencies(tasks):
        return 'sequential'
    
    # Check task count
    if len(tasks) == 1:
        return 'single'
    
    # Check resource availability
    max_concurrent = config.max_concurrent_spawns
    if len(tasks) <= max_concurrent:
        return 'parallel'
    else:
        return 'batched_parallel'  # Execute in batches

# Example:
tasks = [task1, task2, task3, task4, task5]
max_concurrent = 3

# Result: Execute in 2 batches
# Batch 1: [task1, task2, task3] (parallel)
# Batch 2: [task4, task5] (parallel)
```

---

## 6. Model Fallback Decision Tree

### When Primary Model Fails

```
Model Selection
      │
      ▼
[Primary model available?]
      │
  ┌───┴───┐
  YES      NO
  │        │
  ▼        ▼
Use it   Try fallback chain
  │        │
  │        ▼
  │   [Fallback 1 available?]
  │        │
  │    ┌───┴───┐
  │    YES      NO
  │    │        │
  │    ▼        ▼
  │  Use it   [Fallback 2 available?]
  │    │        │
  │    │    ┌───┴───┐
  │    │    YES      NO
  │    │    │        │
  │    │    ▼        ▼
  │    │  Use it    ERROR
  │    │    │        │
  └────┴────┴────────┘
           │
           ▼
    Execute task
```

### Fallback Configuration

```json
{
  "fallbackChain": [
    "github-copilot/gpt-codex-5.3",
    "github-copilot/claude-sonnet-4.5",
    "github-copilot/gpt-4",
    "github-copilot/gpt-3.5-turbo"
  ]
}
```

---

## 7. Cost-Aware Selection Decision Tree

### Budget-Constrained Selection

```
Task with budget constraint
      │
      ▼
[Analyze task requirements]
      │
      ├─ task_type
      └─ complexity
      │
      ▼
[Find models meeting requirements]
      │
      ▼
[Filter by cost <= max_cost]
      │
  ┌───┴───┐
  │       │
Found   None found
  │       │
  ▼       ▼
Select   Try with
best     relaxed
fit      requirements
  │       │
  └───────┘
      │
      ▼
Selected model
```

### Cost Calculation

```python
def select_within_budget(task_type, complexity, max_cost):
    # Get candidate models
    candidates = get_models_for_task(task_type, complexity)
    
    # Filter by cost
    affordable = [
        m for m in candidates
        if model_cost(m) <= max_cost
    ]
    
    if affordable:
        # Return best affordable model
        return max(affordable, key=lambda m: model_capability(m))
    else:
        # No affordable option, return cheapest
        return min(candidates, key=lambda m: model_cost(m))
```

---

## Decision Summary Table

| Decision | Primary Factor | Secondary Factor | Output |
|----------|---------------|------------------|--------|
| **Model Selection** | Task complexity | Task type | Model name |
| **Fork Strategy** | Parent history size | Explicit override | full/recent/summary |
| **Fork vs Spawn** | Context needed | Independence | fork/spawn |
| **Compaction** | Message count | Token count | compact/skip |
| **Parallel** | Task independence | Resource limits | parallel/sequential |
| **Fallback** | Primary availability | Fallback chain | Available model |
| **Budget** | Cost constraint | Capability | Affordable model |

---

## See Also

- [Architecture.md](./Architecture.md) - System architecture
- [Component-Responsibilities.md](./Component-Responsibilities.md) - Component details
- [Sequence-Diagrams.md](./Sequence-Diagrams.md) - Detailed sequences
- [API.md](./API.md) - API reference
