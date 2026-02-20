# Phase 2: Sub-Agent System - Revised Plan

**Project:** OpenClaw Lite - Phase 2 (REVISED)  
**Duration:** 2-3 weeks  
**Goal:** Enable sub-agent spawning, orchestration, model selection, and context management

**Revision Date:** 2026-02-20  
**Changes:** Reordered to implement context management BEFORE sub-agents, added handoff checklist, clarified Phase 0 integration points

---

## Overview

Phase 2 implements the sub-agent system that allows the main agent to delegate tasks to specialized sub-agents with appropriate model selection and context management.

**Core Components:**
1. **Model selection** based on task complexity
2. **Context management and compaction** (foundational for sessions)
3. **Sub-agent spawning** and lifecycle management (built on context system)
4. **Task analysis and routing**
5. **Result aggregation and reporting**

**Key Change from Original Plan:**
⚠️ **Context management now comes FIRST**, before sub-agent spawning. This ensures sub-agents are built on a mature, stable context system rather than requiring later refactoring.

**Key Dependencies:**
- ✅ Phase 0 complete (event bus, tracing, config system)
- ✅ Phase 1 complete (platform abstraction, MCP integration)
- ✅ Copilot SDK integration functional
- ✅ Phase 0 event bus available for context events
- ✅ Phase 0 tracing infrastructure ready for sub-agent spans

---

## Phase 0 Integration Points

**This phase builds upon Phase 0 foundations:**

### 1. Event Bus (Phase 0 PBI-0.2)
- **Used by:** Context management for compaction events
- **Events published:**
  - `CompactionStartedEvent`
  - `CompactionCompleteEvent`
  - `MemoryExtractedEvent`
  - `SubAgentSpawnedEvent`
  - `SubAgentCompletedEvent`

### 2. Tracing (Phase 0 PBI-0.2)
- **Used by:** Sub-agent lifecycle and context operations
- **Spans created:**
  - `sub-agent.spawn`
  - `sub-agent.execute`
  - `context.compaction`
  - `memory.extraction`
  - `model.selection`

### 3. Configuration System (Phase 0 PBI-0.10)
- **Used by:** Model selection, context thresholds
- **Config sections:**
  - `agent.modelSelection.*`
  - `agent.context.*`
  - `agent.subAgents.*`

### 4. Tool Integration (Phase 0 PBI-0.6)
- **Extends:** Sub-agent tools registered via Phase 0 tool system
- **New tools:**
  - `sessions_spawn`
  - `sessions_fork`
  - `sessions_list`
  - `sessions_send`

**Result:** Phase 2 seamlessly extends Phase 0 infrastructure rather than reimplementing.

---

## Architecture

```
┌─────────────────────────────────────────────────┐
│         OpenClaw Lite Agent                     │
│                                                 │
│  ┌───────────────────────────────────────────┐ │
│  │   Phase 0 Foundation (already built)      │ │
│  │   - Event Bus                             │ │
│  │   - Tracing                               │ │
│  │   - Configuration                         │ │
│  │   - Tool System                           │ │
│  └──────────────┬────────────────────────────┘ │
│                 │                               │
│  ┌──────────────▼────────────────────────────┐ │
│  │   ModelSelector (PBI-2.1)                 │ │
│  │   - selectForTask()                       │ │
│  │   - analyzeComplexity()                   │ │
│  │   - selectWithFallback()                  │ │
│  └──────────────┬────────────────────────────┘ │
│                 │                               │
│  ┌──────────────▼────────────────────────────┐ │
│  │   ContextManager (PBI-2.2)                │ │
│  │   - SmartCompactionSession                │ │
│  │   - extractMemories()                     │ │
│  │   - monitorUsage()                        │ │
│  │   [Uses Phase 0 event bus & tracing]     │ │
│  └──────────────┬────────────────────────────┘ │
│                 │                               │
│  ┌──────────────▼────────────────────────────┐ │
│  │   SubAgentOrchestrator (PBI-2.3-2.5)      │ │
│  │   - spawn() [uses ContextManager]         │ │
│  │   - fork()                                │ │
│  │   - sendToAgent()                         │ │
│  │   - listAgents()                          │ │
│  │   [Uses Phase 0 tracing for spans]       │ │
│  └──────────────┬────────────────────────────┘ │
│                 │                               │
└─────────────────┼─────────────────────────────┘
                  │
    ┌─────────────▼──────────────┐
    │   GitHub Copilot SDK       │
    │   - Multiple Sessions      │
    │   - Infinite Sessions      │
    │   - Model Selection        │
    └────────────────────────────┘
```

---

## Product Backlog Items (PBIs) - REVISED ORDER

### PBI-2.1: Model Selection System (MOVED UP)
**Priority:** High  
**Complexity:** Medium  
**Estimated:** 3-4 days

**Rationale for moving first:** Model selection is foundational for all sessions (main and sub-agents). By implementing this early, both context management and sub-agent spawning can use intelligent model selection from the start.

**Description:**  
Implement intelligent model selection based on task complexity and type.

**Acceptance Criteria:**
- [ ] Task complexity analyzer
- [ ] Model selection based on task type
- [ ] Configurable model mappings (via Phase 0 config system)
- [ ] Fallback chain support
- [ ] Cost-aware selection
- [ ] Integration with Phase 0 config system

**Tasks:**

#### Task 2.1.1: Create ModelSelector Class
**Estimated:** 4 hours

**Implementation:**
```typescript
// src/agent/model-selection/ModelSelector.ts
import { ConfigLoader } from '../../config/ConfigLoader'; // Phase 0

export class ModelSelector {
    constructor(private config: ConfigLoader);
    selectForTask(task: TaskType, complexity?: string): string;
    async selectBestAvailable(preferred: string[]): Promise<string>;
}
```

**Files to create:**
- `src/agent/model-selection/ModelSelector.ts`
- `src/agent/model-selection/types.ts`

**Phase 0 Integration:**
- Use Phase 0 ConfigLoader for model mappings

**Tests:**
- `tests/unit/model-selection/ModelSelector.test.ts`
  - Select for different task types
  - Select with complexity level
  - Best available from list
  - Fallback to Phase 0 config defaults

**Commit message:** `feat(model-selection): create ModelSelector class with Phase 0 config integration`

---

#### Task 2.1.2: Implement Task Complexity Analyzer
**Estimated:** 6 hours

**Implementation:**
- Keyword-based heuristics
- Length-based analysis
- Pattern matching (simple/complex indicators)
- Return complexity score (simple/medium/complex)

**Files to create:**
- `src/agent/model-selection/ComplexityAnalyzer.ts`

**Tests:**
- `tests/unit/model-selection/ComplexityAnalyzer.test.ts`
  - Simple task detection ("list files", "check status")
  - Complex task detection ("refactor", "analyze", "research")
  - Medium task (default)
  - Length-based scoring (>500 chars = complex)

**Commit message:** `feat(model-selection): implement task complexity analyzer`

---

#### Task 2.1.3: Add Configuration-Based Selection
**Estimated:** 3 hours

**Implementation:**
- Extend Phase 0 config schema with model selection section
- Load model mappings from config
- Support per-task-type models
- Fallback model configuration

**Files to create:**
- `config/model-selection.json` (example config)

**Files to modify:**
- `src/agent/model-selection/ModelSelector.ts`

**Phase 0 Integration:**
- Extend `config.json` with `agent.modelSelection` section
- Use Phase 0 ConfigLoader.get('agent.modelSelection')

**Tests:**
- Load config via Phase 0 ConfigLoader
- Use configured models
- Fallback on missing config
- Environment variable overrides work (Phase 0 feature)

**Commit message:** `feat(model-selection): add configuration-based selection extending Phase 0 config`

---

#### Task 2.1.4: Implement Fallback Chain
**Estimated:** 4 hours

**Implementation:**
- Build fallback chain per task type
- Check model availability (query Copilot SDK)
- Select first available in chain
- Ultimate fallback (gpt-4.1)

**Files to modify:**
- `src/agent/model-selection/ModelSelector.ts`

**Tests:**
- Preferred model available
- Fallback to second choice
- Ultimate fallback used
- No infinite loops

**Commit message:** `feat(model-selection): implement fallback chain with availability checks`

---

#### Task 2.1.5: Add Cost-Aware Selection
**Estimated:** 3 hours

**Implementation:**
- Define cost per model (config or hardcoded)
- Filter by budget
- Select best within budget
- Log cost decisions

**Files to create:**
- `src/agent/model-selection/CostOptimizer.ts`

**Tests:**
- Select within budget
- Best affordable model
- No affordable models fallback
- Cost tracking per session

**Commit message:** `feat(model-selection): add cost-aware selection`

---

#### Task 2.1.6: Add Tracing for Model Selection
**Estimated:** 2 hours

**Implementation:**
- Create span for model selection
- Tag with task type, complexity, selected model
- Log fallback decisions

**Phase 0 Integration:**
- Use Phase 0 ITracer
- Create `model.selection` span
- Add attributes: `task.type`, `task.complexity`, `model.selected`

**Files to modify:**
- `src/agent/model-selection/ModelSelector.ts`

**Tests:**
- Span created for selection
- Attributes recorded correctly
- Fallback logged to span

**Commit message:** `feat(model-selection): add tracing via Phase 0 infrastructure`

---

### PBI-2.2: Context Management & Compaction (MOVED UP)
**Priority:** High  
**Complexity:** High  
**Estimated:** 4-5 days

**Rationale for moving second:** Context management is foundational for ALL sessions (main agent and sub-agents). By implementing this before sub-agent spawning, we ensure:
1. Sub-agents are built on a stable context system from day one
2. No refactoring needed when context features are added later
3. Memory extraction works consistently across all session types

**Description:**  
Implement context management using SDK's infinite sessions with semantic memory extraction.

**Acceptance Criteria:**
- [ ] SDK infinite sessions enabled
- [ ] Memory extraction before compaction (uses Phase 0 event bus)
- [ ] Write to daily memory files
- [ ] Context usage monitoring
- [ ] Manual compaction support
- [ ] Integration with Phase 0 tracing and event bus

**Tasks:**

#### Task 2.2.1: Create SmartCompactionSession
**Estimated:** 6 hours

**Implementation:**
```typescript
// src/agent/context/SmartCompactionSession.ts
import { ITracer } from '../../observability/ITracer'; // Phase 0
import { IEventBus } from '../../events/IEventBus'; // Phase 0

export class SmartCompactionSession {
    constructor(
        private client: CopilotClient,
        private tracer: ITracer,
        private eventBus: IEventBus
    );
    
    async createSession(config: any): Promise<CopilotSession>;
    private onCompactionStart(event: any): Promise<void>;
    private onCompactionComplete(event: any): Promise<void>;
}
```

**Files to create:**
- `src/agent/context/SmartCompactionSession.ts`
- `src/agent/context/types.ts`

**Phase 0 Integration:**
- Inject Phase 0 ITracer for spans
- Inject Phase 0 IEventBus for compaction events
- Use Phase 0 ConfigLoader for thresholds

**Tests:**
- `tests/unit/context/SmartCompactionSession.test.ts`
  - Create session with infinite sessions
  - Event handlers registered
  - Tracing spans created
  - Events published to Phase 0 event bus

**Commit message:** `feat(context): create SmartCompactionSession with Phase 0 integration`

---

#### Task 2.2.2: Implement Memory Extraction
**Estimated:** 8 hours

**Implementation:**
- Analyze conversation history before compaction
- Use AI (via ModelSelector!) to extract important facts
- Identify decisions, preferences, TODOs, learnings
- Return structured memories (bullet points)

**Files to create:**
- `src/agent/context/MemoryExtractor.ts`

**Phase 0 Integration:**
- Publish `MemoryExtractedEvent` to Phase 0 event bus
- Use Phase 0 tracing for `memory.extraction` span
- Use ModelSelector (PBI-2.1) to choose extraction model

**Tests:**
- Extract from sample conversation
- Parse bullet points
- Handle empty history
- Event published correctly
- Span created with attributes

**Commit message:** `feat(context): implement memory extraction with Phase 0 event/tracing`

---

#### Task 2.2.3: Write to Daily Memory Files
**Estimated:** 3 hours

**Implementation:**
- Create `workspace/memory/YYYY-MM-DD.md` structure
- Append extracted memories
- Include timestamp and source session
- Use platform-agnostic path resolution (Phase 1)

**Files to modify:**
- `src/agent/context/SmartCompactionSession.ts`

**Phase 0 Integration:**
- Use Phase 0 ConfigLoader for workspace path
- Trace file writes with Phase 0 tracer

**Tests:**
- File created if not exists
- Memories appended correctly
- Timestamp included
- Platform path resolution works

**Commit message:** `feat(context): write memories to daily files with Phase 0 workspace config`

---

#### Task 2.2.4: Implement Context Monitoring
**Estimated:** 4 hours

**Implementation:**
```typescript
// src/agent/context/ContextMonitor.ts
export class ContextMonitor {
    constructor(private eventBus: IEventBus);
    monitorSession(session: CopilotSession): void;
    getStats(): ContextStats;
}
```

**Phase 0 Integration:**
- Publish `ContextWarningEvent` to Phase 0 event bus at 75% threshold
- Publish `ContextUrgentEvent` at 90% threshold
- Use Phase 0 tracer to log stats

**Files to create:**
- `src/agent/context/ContextMonitor.ts`

**Tests:**
- Track message count
- Track compaction count
- Estimate token usage
- Warn at threshold via event bus
- Events published correctly

**Commit message:** `feat(context): implement context monitoring with Phase 0 event warnings`

---

#### Task 2.2.5: Add Manual Compaction
**Estimated:** 4 hours

**Implementation:**
- Force compaction on demand (CLI tool or API)
- Summarize history using ModelSelector
- Create new session with summary
- Migrate to new session
- Publish CompactionTriggeredEvent

**Files to modify:**
- `src/agent/context/SmartCompactionSession.ts`

**Phase 0 Integration:**
- Use ModelSelector for summary generation
- Publish events to Phase 0 event bus
- Trace manual compaction span

**Tests:**
- Manual compaction works
- Summary generated
- New session created
- Events published
- Span recorded

**Commit message:** `feat(context): add manual compaction with full Phase 0 integration`

---

#### Task 2.2.6: Implement Checkpoint System
**Estimated:** 4 hours

**Implementation:**
- Save full state periodically (every N messages)
- Store checkpoints to disk (`workspace/.checkpoints/`)
- Restore from checkpoint on crash recovery
- Clean up old checkpoints (keep last 5)

**Files to create:**
- `src/agent/context/CheckpointManager.ts`

**Phase 0 Integration:**
- Use Phase 0 ConfigLoader for checkpoint interval
- Trace checkpoint operations
- Use workspace path from Phase 0 config

**Tests:**
- Checkpoint created
- Checkpoint restored
- Old checkpoints cleaned up
- Tracing spans recorded

**Commit message:** `feat(context): implement checkpoint system with Phase 0 workspace integration`

---

### PBI-2.3: Basic Sub-Agent Spawning (REORDERED)
**Priority:** High  
**Complexity:** Medium  
**Estimated:** 3-4 days

**Rationale for moving after context:** Now that context management (PBI-2.2) is mature, sub-agents can be built on top of it with confidence. All sub-agent sessions automatically benefit from smart compaction and memory extraction.

**Description:**  
Implement basic sub-agent spawning functionality that allows the main agent to create independent sub-agent sessions for specific tasks.

**Acceptance Criteria:**
- [ ] Can spawn sub-agent with specific task
- [ ] Sub-agent executes in isolated session (with SmartCompactionSession)
- [ ] Result returned to parent
- [ ] Sub-agent cleaned up after completion
- [ ] Basic error handling
- [ ] Uses ModelSelector for automatic model choice
- [ ] Context management active from the start

**Tasks:**

#### Task 2.3.1: Create SubAgentManager Base Class
**Estimated:** 4 hours

**Implementation:**
```typescript
// src/agent/sub-agents/SubAgentManager.ts
import { ITracer } from '../../observability/ITracer';
import { IEventBus } from '../../events/IEventBus';
import { ModelSelector } from '../model-selection/ModelSelector';
import { SmartCompactionSession } from '../context/SmartCompactionSession';

export class SubAgentManager {
    constructor(
        private client: CopilotClient,
        private tracer: ITracer,
        private eventBus: IEventBus,
        private modelSelector: ModelSelector,
        private contextManager: SmartCompactionSession
    );
    
    async spawn(options: SpawnOptions): Promise<string>;
    async listAgents(): Promise<AgentInfo[]>;
    async destroyAgent(agentId: string): Promise<void>;
}
```

**Files to create:**
- `src/agent/sub-agents/SubAgentManager.ts`
- `src/agent/sub-agents/types.ts`

**Phase 0 Integration:**
- Inject Phase 0 ITracer
- Inject Phase 0 IEventBus
- Use ModelSelector (PBI-2.1)
- Use SmartCompactionSession (PBI-2.2)

**Tests:**
- `tests/unit/sub-agents/SubAgentManager.test.ts`
  - Constructor dependencies injected
  - Manager initializes correctly

**Commit message:** `feat(sub-agents): create SubAgentManager with full Phase 0/2 integration`

---

#### Task 2.3.2: Implement Basic Spawn Function
**Estimated:** 6 hours

**Implementation:**
- Parse spawn options (task, model, agentId)
- Use ModelSelector to choose model if not specified
- Create session via SmartCompactionSession (context management automatic!)
- Send task to session
- Wait for completion
- Return result
- Publish SubAgentSpawnedEvent and SubAgentCompletedEvent

**Files to modify:**
- `src/agent/sub-agents/SubAgentManager.ts`

**Phase 0 Integration:**
- Trace with `sub-agent.spawn` span
- Publish events to Phase 0 event bus
- All context management automatic via SmartCompactionSession

**Tests:**
- Spawn with minimal options (auto-selects model)
- Spawn with custom model
- Spawn returns result correctly
- Events published
- Tracing spans recorded
- Context management active

**Commit message:** `feat(sub-agents): implement basic spawn with auto model selection and context`

---

#### Task 2.3.3: Add Agent Lifecycle Management
**Estimated:** 4 hours

**Implementation:**
- Track active agents in Map
- Implement cleanup on completion
- Support "keep alive" mode
- Handle agent destruction
- Clean up context checkpoints

**Files to modify:**
- `src/agent/sub-agents/SubAgentManager.ts`

**Tests:**
- Agent added to active list on spawn
- Agent removed after cleanup
- Keep-alive mode preserves agent
- Checkpoints cleaned up

**Commit message:** `feat(sub-agents): add lifecycle management with checkpoint cleanup`

---

#### Task 2.3.4: Implement Result Collection
**Estimated:** 3 hours

**Implementation:**
- Listen to session events
- Collect assistant messages
- Aggregate streaming output
- Return final result

**Files to modify:**
- `src/agent/sub-agents/SubAgentManager.ts`

**Tests:**
- Single message result
- Multi-part streaming result
- Empty result handling

**Commit message:** `feat(sub-agents): implement result collection`

---

#### Task 2.3.5: Add Error Handling
**Estimated:** 3 hours

**Implementation:**
- Try/catch around spawn
- Handle session creation failure
- Handle execution timeout
- Cleanup on error
- Publish SubAgentFailedEvent

**Files to modify:**
- `src/agent/sub-agents/SubAgentManager.ts`
- `src/agent/sub-agents/errors.ts` (new)

**Phase 0 Integration:**
- Trace errors in span
- Publish error events

**Tests:**
- Session creation failure
- Task execution timeout
- Cleanup after error
- Error events published

**Commit message:** `feat(sub-agents): add error handling with Phase 0 event tracing`

---

### PBI-2.4: OpenClaw-Style API Wrapper
**Priority:** High  
**Complexity:** Medium  
**Estimated:** 2-3 days

**Description:**  
Create an ergonomic API that mimics OpenClaw's `sessions_spawn()` pattern for ease of use.

**Acceptance Criteria:**
- [ ] Simple spawn API: `spawn({ task, agentId })`
- [ ] Auto-cleanup by default
- [ ] Optional result announcement back to parent
- [ ] Compatible with existing OpenClaw patterns
- [ ] Registered as Phase 0 tools

**Tasks:**

#### Task 2.4.1: Create OpenClawStyleOrchestrator Wrapper
**Estimated:** 4 hours

**Implementation:**
```typescript
// src/agent/sub-agents/OpenClawStyleOrchestrator.ts
export class OpenClawStyleOrchestrator {
    constructor(private subAgentManager: SubAgentManager);
    
    async spawn(options: {
        task: string;
        agentId?: string;
        cleanup?: 'delete' | 'keep';
        announceBack?: boolean;
    }): Promise<string>;
}
```

**Files to create:**
- `src/agent/sub-agents/OpenClawStyleOrchestrator.ts`

**Tests:**
- Simple spawn with just task
- Spawn with all options
- Auto-cleanup behavior

**Commit message:** `feat(sub-agents): create OpenClaw-style API wrapper`

---

#### Task 2.4.2: Implement Auto-Announcement
**Estimated:** 3 hours

**Implementation:**
- Inject result into parent session
- Format announcement message
- Make announcement optional

**Files to modify:**
- `src/agent/sub-agents/OpenClawStyleOrchestrator.ts`

**Tests:**
- Result announced to parent
- Announcement skipped when disabled
- Formatted correctly

**Commit message:** `feat(sub-agents): implement result auto-announcement`

---

#### Task 2.4.3: Add Agent Registry
**Estimated:** 3 hours

**Implementation:**
- Define agent types (code-review, test-writer, researcher)
- Store system prompts per agent type
- Load from Phase 0 config file

**Files to create:**
- `src/agent/sub-agents/AgentRegistry.ts`
- `config/agent-templates.json`

**Phase 0 Integration:**
- Use Phase 0 ConfigLoader for agent templates

**Tests:**
- Load agent by type
- Custom system prompt applied
- Unknown agent type fallback
- Config hot-reload works (Phase 1)

**Commit message:** `feat(sub-agents): add agent registry with Phase 0 config integration`

---

#### Task 2.4.4: Implement sendToAgent
**Estimated:** 2 hours

**Implementation:**
- Look up agent by ID
- Send message to existing session
- Return response

**Files to modify:**
- `src/agent/sub-agents/OpenClawStyleOrchestrator.ts`

**Tests:**
- Send to existing agent
- Error if agent not found

**Commit message:** `feat(sub-agents): implement sendToAgent`

---

#### Task 2.4.5: Register as Phase 0 Tools
**Estimated:** 3 hours

**Implementation:**
- Create tool wrappers for spawn, fork, listAgents, sendToAgent
- Register with Phase 0 tool system
- Add tool schemas

**Files to create:**
- `src/agent/tools/sessions.ts`

**Phase 0 Integration:**
- Use Phase 0 tool registration system (PBI-0.6)
- Tools available to main agent automatically

**Tests:**
- Tools registered
- Tools callable from agent
- Tool schemas valid

**Commit message:** `feat(sub-agents): register as Phase 0 tools`

---

### PBI-2.5: Fork Capability (Context Cloning)
**Priority:** Medium  
**Complexity:** High  
**Estimated:** 4-5 days

**Description:**  
Implement fork capability that clones parent context for context-dependent subtasks. Now benefits from mature context management (PBI-2.2).

**Acceptance Criteria:**
- [ ] Can fork with full context
- [ ] Can fork with recent context only
- [ ] Can fork with summarized context (uses ModelSelector)
- [ ] Result integrates back to parent
- [ ] Persistent forks supported
- [ ] Uses SmartCompactionSession for forked sessions
- [ ] Memory extraction works in forked sessions

**Tasks:**

#### Task 2.5.1: Create ForkableSession Wrapper
**Estimated:** 6 hours

**Implementation:**
```typescript
// src/agent/sub-agents/ForkableSession.ts
export class ForkableSession {
    constructor(
        private subAgentManager: SubAgentManager,
        private modelSelector: ModelSelector
    );
    
    async fork(options: ForkOptions): Promise<ForkResult>;
    private formatMessages(messages: SessionEvent[]): string;
    private summarizeContext(messages: SessionEvent[]): Promise<string>;
}
```

**Files to create:**
- `src/agent/sub-agents/ForkableSession.ts`

**Phase 0 Integration:**
- Use ModelSelector for context summarization
- Forked sessions use SmartCompactionSession automatically
- Trace fork operations

**Tests:**
- Fork with default options
- Fork returns result
- Session cleanup
- Context management active in fork

**Commit message:** `feat(sub-agents): create ForkableSession wrapper with context management`

---

#### Task 2.5.2: Implement Context Depth Strategies
**Estimated:** 8 hours

**Implementation:**
- Strategy 1: Full context (replay all messages)
- Strategy 2: Recent only (last N messages)
- Strategy 3: Semantic summary (AI-generated via ModelSelector)

**Files to modify:**
- `src/agent/sub-agents/ForkableSession.ts`

**Phase 0 Integration:**
- Use ModelSelector to choose summary model
- Trace each strategy with Phase 0 tracer

**Tests:**
- Full context cloning
- Recent messages cloning (configurable N)
- Summary generation and cloning
- Tracing spans recorded
- ModelSelector used for summary

**Commit message:** `feat(sub-agents): implement context cloning strategies with model selection`

---

#### Task 2.5.3: Add Auto-Integration
**Estimated:** 3 hours

**Implementation:**
- Inject fork result back to parent
- Optional auto-integration flag
- Format integration message

**Files to modify:**
- `src/agent/sub-agents/ForkableSession.ts`

**Tests:**
- Result integrated to parent
- Integration disabled when flag false

**Commit message:** `feat(sub-agents): add auto-integration for fork results`

---

#### Task 2.5.4: Support Persistent Forks
**Estimated:** 3 hours

**Implementation:**
- Keep fork session alive
- Return session reference
- Allow continued interaction
- Context management continues in persistent fork

**Files to modify:**
- `src/agent/sub-agents/ForkableSession.ts`

**Tests:**
- Persistent fork stays alive
- Can send additional messages
- Manual cleanup works
- Context checkpoints work

**Commit message:** `feat(sub-agents): support persistent forks with context management`

---

#### Task 2.5.5: Implement Fork Tree (Recursive Forks)
**Estimated:** 4 hours

**Implementation:**
- Support forking from fork
- Track fork hierarchy
- Aggregate results up tree
- Trace parent-child relationships

**Files to create:**
- `src/agent/sub-agents/ForkTree.ts`

**Phase 0 Integration:**
- Use Phase 0 tracing for fork tree hierarchy
- Publish ForkCreatedEvent with parent reference

**Tests:**
- Two-level fork tree
- Three-level fork tree
- Result aggregation
- Trace spans show hierarchy

**Commit message:** `feat(sub-agents): implement recursive fork trees with tracing`

---

### PBI-2.6: Integration & Orchestration
**Priority:** High  
**Complexity:** Medium  
**Estimated:** 2-3 days

**Description:**  
Integrate all sub-agent components into main agent system with proper orchestration.

**Acceptance Criteria:**
- [ ] Main agent can spawn sub-agents
- [ ] Main agent can fork sessions
- [ ] Model selection automatic
- [ ] Context management active
- [ ] Distributed tracing works (Phase 0 tracing)
- [ ] All Phase 0 integrations validated

**Tasks:**

#### Task 2.6.1: Integrate into Main Agent
**Estimated:** 4 hours

**Implementation:**
- Instantiate SubAgentManager in main agent composition root
- Wire up dependencies (tracer, event bus, model selector, context manager)
- Expose spawn/fork via Phase 0 tool system
- Wire up event handlers

**Files to modify:**
- `src/agent/Agent.ts`
- `src/CompositionRoot.ts` (Phase 0)

**Phase 0 Integration:**
- Use Phase 0 DI container (tsyringe)
- Register all components
- Tools already registered in PBI-2.4

**Tests:**
- Agent can spawn
- Agent can fork
- Results returned
- Dependencies wired correctly

**Commit message:** `feat(integration): integrate sub-agents into main agent via Phase 0 DI`

---

#### Task 2.6.2: Validate Distributed Tracing
**Estimated:** 4 hours

**Implementation:**
- Validate trace context propagation to sub-agents
- Validate spans tagged with agent ID
- Validate parent-child relationships
- Validate all operations traced

**Phase 0 Integration:**
- Verify Phase 0 tracing infrastructure handles sub-agents
- All spans recorded correctly
- Trace export working

**Tests:**
- Trace created for sub-agent
- Parent-child relationship recorded
- Agent ID in tags
- Full trace tree correct
- File export includes all spans

**Commit message:** `test(integration): validate distributed tracing for sub-agents`

---

#### Task 2.6.3: Implement Parallel Execution
**Estimated:** 4 hours

**Implementation:**
- Support spawning multiple agents
- Execute in parallel (Promise.all)
- Aggregate results
- Handle errors gracefully (don't fail all on one error)

**Files to modify:**
- `src/agent/sub-agents/SubAgentManager.ts`

**Tests:**
- Spawn 3 agents in parallel
- All results returned
- One failure doesn't block others
- Tracing shows parallel execution

**Commit message:** `feat(integration): implement parallel sub-agent execution`

---

#### Task 2.6.4: Add Result Aggregation
**Estimated:** 3 hours

**Implementation:**
- Collect results from multiple agents
- Format aggregated output
- Optional synthesis via AI (use ModelSelector)

**Files to create:**
- `src/agent/sub-agents/ResultAggregator.ts`

**Phase 0 Integration:**
- Use ModelSelector for synthesis
- Trace aggregation operations

**Tests:**
- Aggregate 3 results
- Formatted correctly
- AI synthesis option
- Tracing span recorded

**Commit message:** `feat(integration): add result aggregation with AI synthesis`

---

#### Task 2.6.5: Validate Event Bus Integration
**Estimated:** 2 hours

**Implementation:**
- Validate all sub-agent events published
- Validate main agent can subscribe to events
- Create sample event handler for monitoring

**Phase 0 Integration:**
- Verify Phase 0 event bus handles sub-agent events
- All events reach subscribers

**Tests:**
- SubAgentSpawnedEvent published and received
- CompactionStartedEvent published and received
- MemoryExtractedEvent published and received
- Event handler receives all events

**Commit message:** `test(integration): validate Phase 0 event bus for sub-agent events`

---

### PBI-2.7: Testing & Documentation
**Priority:** High  
**Complexity:** Low  
**Estimated:** 2 days

**Description:**  
Comprehensive testing and documentation for sub-agent system.

**Acceptance Criteria:**
- [ ] Unit tests for all components (>80% coverage)
- [ ] Integration tests for workflows
- [ ] API documentation
- [ ] Usage examples
- [ ] Architecture diagrams (showing Phase 0 integration)
- [ ] Phase handoff checklist complete

**Tasks:**

#### Task 2.7.1: Write Unit Tests
**Estimated:** 6 hours

**Coverage:**
- ModelSelector (all methods)
- ContextManager (compaction, extraction, monitoring)
- SubAgentManager (spawn, lifecycle, cleanup)
- ForkableSession (all fork modes)
- ResultAggregator

**Files to create:**
- `tests/unit/model-selection/*.test.ts`
- `tests/unit/context/*.test.ts`
- `tests/unit/sub-agents/*.test.ts`

**Target Coverage:** >80%

**Commit message:** `test(sub-agents): add comprehensive unit tests (>80% coverage)`

---

#### Task 2.7.2: Write Integration Tests
**Estimated:** 6 hours

**Scenarios:**
- End-to-end spawn workflow (with context management)
- Fork with context workflow (all strategies)
- Model selection integration (task complexity → model choice)
- Context compaction workflow (with memory extraction)
- Parallel execution workflow
- Phase 0 integration scenarios:
  - Event bus publishes all events
  - Tracing spans recorded correctly
  - Config system used for all settings
  - Tools registered and callable

**Files to create:**
- `tests/integration/sub-agents.test.ts`
- `tests/integration/context-management.test.ts`
- `tests/integration/phase-0-integration.test.ts`

**Commit message:** `test(sub-agents): add integration tests including Phase 0 validation`

---

#### Task 2.7.3: Write API Documentation
**Estimated:** 3 hours

**Content:**
- ModelSelector API
- ContextManager API
- SubAgentManager API
- ForkableSession API
- OpenClawStyleOrchestrator API
- Configuration reference (Phase 0 config sections)
- Event reference (Phase 0 event bus)
- Tool reference (Phase 0 tool system)

**Files to create:**
- `docs/sub-agents/API.md`
- `docs/sub-agents/Configuration.md`
- `docs/sub-agents/Events.md`
- `docs/sub-agents/Tools.md`

**Commit message:** `docs(sub-agents): add API documentation with Phase 0 references`

---

#### Task 2.7.4: Create Usage Examples
**Estimated:** 3 hours

**Examples:**
- Basic spawn (auto model selection)
- Fork with context (all strategies)
- Parallel execution
- Custom model selection
- Manual compaction
- Event subscription (Phase 0 event bus)
- Tracing visualization (Phase 0 tracing)

**Files to create:**
- `docs/sub-agents/Examples.md`
- `examples/sub-agents/*.ts`

**Commit message:** `docs(sub-agents): add usage examples`

---

#### Task 2.7.5: Create Architecture Documentation
**Estimated:** 2 hours

**Content:**
- Architecture diagrams (with Phase 0 integration points highlighted)
- Component interaction
- Data flow
- Decision trees
- Sequence diagrams
- Phase 0 dependency map

**Files to create:**
- `docs/sub-agents/Architecture.md`
- `docs/sub-agents/Phase-0-Integration.md`

**Commit message:** `docs(sub-agents): add architecture documentation with Phase 0 integration`

---

## Dependencies & Order (REVISED)

### Week 1: Foundation - Context Before Sub-Agents
1. **PBI-2.1:** Model Selection System (3-4 days)
   - Task 2.1.1-2.1.6
   - **Result:** Intelligent model selection for all sessions

2. **PBI-2.2:** Context Management & Compaction (4-5 days, starts mid-week 1)
   - Task 2.2.1-2.2.6
   - **Depends on:** PBI-2.1 (for memory extraction model selection)
   - **Result:** Mature context system ready for sub-agents

### Week 2: Sub-Agents Built on Mature Context
3. **PBI-2.3:** Basic Sub-Agent Spawning (3-4 days)
   - Task 2.3.1-2.3.5
   - **Depends on:** PBI-2.1 (model selection), PBI-2.2 (context management)
   - **Result:** Sub-agents with context management from day one

4. **PBI-2.4:** OpenClaw-Style API (2-3 days, parallel with late PBI-2.3)
   - Task 2.4.1-2.4.5
   - **Depends on:** PBI-2.3 (sub-agent manager)
   - **Result:** Ergonomic API for sub-agents

### Week 3: Advanced Features & Integration
5. **PBI-2.5:** Fork Capability (4-5 days)
   - Task 2.5.1-2.5.5
   - **Depends on:** PBI-2.3 (sub-agents), PBI-2.2 (context management)
   - **Result:** Context-aware forking

6. **PBI-2.6:** Integration & Orchestration (2-3 days, parallel with late PBI-2.5)
   - Task 2.6.1-2.6.5
   - **Depends on:** All above
   - **Result:** Fully integrated sub-agent system

7. **PBI-2.7:** Testing & Documentation (2 days, final phase)
   - Task 2.7.1-2.7.5
   - **Depends on:** All above
   - **Result:** Comprehensive tests and docs

**Critical Path Visualization:**
```
PBI-2.1 (Model Selection)
    ↓
PBI-2.2 (Context Management) ← Uses ModelSelector
    ↓
PBI-2.3 (Sub-Agent Spawning) ← Uses Context + ModelSelector
    ↓
PBI-2.4 (OpenClaw API) ← Wraps Sub-Agents
    ↓
PBI-2.5 (Fork Capability) ← Uses Sub-Agents + Context
    ↓
PBI-2.6 (Integration) ← Integrates Everything
    ↓
PBI-2.7 (Testing & Docs)
```

**Key Benefit of Reordering:**
✅ Sub-agents built on mature context system (no refactoring later)  
✅ Memory extraction works from first sub-agent spawn  
✅ ModelSelector used consistently across all features  
✅ Less technical debt  

---

## Success Criteria

### Functional Requirements
- [ ] Can spawn sub-agents for independent tasks
- [ ] Can fork sessions with context cloning
- [ ] Model automatically selected based on task
- [ ] Context management prevents window exhaustion
- [ ] Memory extraction works before compaction
- [ ] Results properly aggregated and returned
- [ ] Distributed tracing spans all agents
- [ ] All Phase 0 integrations working (event bus, tracing, config, tools)

### Non-Functional Requirements
- [ ] Sub-agent spawn < 1 second overhead
- [ ] Fork with full context < 3 seconds
- [ ] Memory extraction < 10 seconds
- [ ] No memory leaks over long sessions
- [ ] All components testable in isolation
- [ ] Phase 0 event bus handles high volume (100+ events/minute)
- [ ] Tracing overhead < 5% (Phase 0 requirement)

### Quality Gates
- [ ] Unit test coverage > 80%
- [ ] Integration tests pass (including Phase 0 validation)
- [ ] Documentation complete
- [ ] Code review approved
- [ ] Performance benchmarks met
- [ ] Phase handoff checklist complete (see below)

---

## Phase Handoff Checklist

**Before starting Phase 3, verify:**

### Completeness
- [ ] All Phase 2 PBIs marked complete
- [ ] All tasks committed and merged to main
- [ ] No P0/P1 bugs remaining
- [ ] Known issues documented in `docs/sub-agents/Known-Issues.md`

### Testing
- [ ] All tests passing (unit, integration)
- [ ] Code coverage > 80% (verified via coverage report)
- [ ] Cross-platform validation (Linux + Windows tested)
- [ ] Performance benchmarks recorded:
  - [ ] Sub-agent spawn time
  - [ ] Fork with context time
  - [ ] Memory extraction time
  - [ ] Context compaction time
  - [ ] Model selection time
- [ ] No test flakiness (all tests run 5 times, 100% pass rate)

### Phase 0 Integration Validation
- [ ] Event bus integration validated (all events published/received)
- [ ] Tracing integration validated (all spans recorded, hierarchy correct)
- [ ] Config system integration validated (all settings loaded)
- [ ] Tool system integration validated (tools callable from agent)
- [ ] DI container integration validated (all components wired)

### Documentation
- [ ] API documentation complete and accurate
- [ ] Usage examples working on fresh installations
- [ ] Architecture documentation reflects actual implementation
- [ ] Phase 0 integration points documented
- [ ] Configuration reference complete

### Quality
- [ ] Code review completed (all PBIs)
- [ ] Linting clean (no ESLint warnings)
- [ ] Type-safe (no `any` types, strict mode enabled)
- [ ] No console.log() in production code (use logger)
- [ ] Error handling comprehensive (no uncaught exceptions)

### Handoff Artifacts
- [ ] Phase 2 summary document created (`docs/phase-2/Summary.md`)
  - What was built
  - What changed from plan
  - Known issues
  - Lessons learned
- [ ] Performance baseline data recorded (`docs/phase-2/Performance-Baseline.json`)
- [ ] Demo video recorded (optional but recommended)
  - Spawn sub-agent
  - Fork with context
  - Model selection in action
  - Memory extraction
  - Tracing visualization

### Phase 3 Readiness
- [ ] Phase 3 team briefed on Phase 2 deliverables
- [ ] Phase 2 stakeholder demo completed
- [ ] Phase 3 can build on Phase 2 without blockers
- [ ] All Phase 2 → Phase 3 integration points identified

**Handoff Meeting Agenda:**
1. Review Phase 2 accomplishments
2. Demo key features (live)
3. Review known issues
4. Review performance baselines
5. Answer Phase 3 team questions
6. Sign off on handoff

**Sign-off Required From:**
- [ ] Phase 2 Lead Developer
- [ ] Phase 3 Lead Developer (confirms readiness)
- [ ] Project Manager
- [ ] QA Lead (confirms testing complete)

---

## Testing Strategy

### Unit Tests
- Each class tested in isolation
- Mock Copilot SDK, Phase 0 services
- Focus on business logic
- Target: >80% coverage

### Integration Tests
- End-to-end workflows
- Real SDK sessions (test mode)
- Verify component interaction
- Validate Phase 0 integration (event bus, tracing, config, tools)

### Manual Testing
- Spawn sub-agent via CLI
- Fork with different context strategies
- Monitor context usage over time
- Test error scenarios
- Verify tracing in UI (if available)
- Test event subscriptions

### Performance Testing
- Spawn 10 agents in parallel
- Measure overhead (should be <5%)
- Memory usage over 1000 messages
- Compaction performance (should complete <10s)
- Model selection time (should be <100ms)

---

## Configuration

### Phase 0 Config Extensions

**config.json (extended):**
```json
{
  "agent": {
    "modelSelection": {
      "enabled": true,
      "autoSelect": true,
      "models": {
        "main": "gpt-5",
        "subAgents": {
          "simple": "claude-sonnet-4.5",
          "medium": "gpt-4.1",
          "complex": "gpt-5"
        },
        "memory": {
          "extraction": "claude-sonnet-4.5",
          "summarization": "gpt-4.1"
        },
        "reasoning": "o1"
      },
      "fallback": "gpt-4.1",
      "costOptimization": {
        "enabled": false,
        "budgetPerTask": 0.10
      }
    },
    "context": {
      "infiniteSessions": {
        "enabled": true,
        "backgroundThreshold": 0.75,
        "urgentThreshold": 0.90
      },
      "memoryExtraction": {
        "enabled": true,
        "extractOnCompaction": true,
        "minImportanceScore": 0.6,
        "outputDir": "memory/"
      },
      "checkpoints": {
        "enabled": true,
        "intervalMessages": 50,
        "keepLast": 5,
        "outputDir": ".checkpoints/"
      }
    },
    "subAgents": {
      "defaultCleanup": "delete",
      "announceBack": true,
      "parallelLimit": 10,
      "templates": {
        "codeReview": {
          "systemPrompt": "You are a code review expert...",
          "model": "gpt-5"
        },
        "testWriter": {
          "systemPrompt": "You are a test writing expert...",
          "model": "claude-sonnet-4.5"
        },
        "researcher": {
          "systemPrompt": "You are a research assistant...",
          "model": "gpt-5"
        }
      }
    }
  }
}
```

**Environment Variable Overrides (Phase 0 feature):**
```bash
OPENCLAW_AGENT_MODELSELECTION_AUTOSELECT=false
OPENCLAW_AGENT_CONTEXT_INFINITESESSIONS_ENABLED=true
OPENCLAW_AGENT_SUBAGENTS_PARALLELLIMIT=20
```

---

## Risk Mitigation

### Risk: SDK Infinite Sessions Not Stable
**Mitigation:** Build manual compaction fallback (already in PBI-2.2)
**Status:** Addressed in Task 2.2.5

### Risk: Memory Extraction Too Slow
**Mitigation:** Make async, don't block main session
**Status:** Addressed in Task 2.2.2 (async implementation)

### Risk: Model Selection Wrong
**Mitigation:** Track performance metrics, iterate based on data
**Status:** Add telemetry in PBI-2.6 (Task 2.6.2)

### Risk: Context Window Still Exceeded
**Mitigation:** Fork to new session as last resort
**Status:** Addressed in PBI-2.5

### Risk: Phase 0 Integration Breaks
**Mitigation:** Comprehensive integration tests (PBI-2.7, Task 2.7.2)
**Status:** Addressed with dedicated Phase 0 integration tests

### Risk: Performance Overhead Too High
**Mitigation:** Performance testing in PBI-2.7, optimize hot paths
**Status:** Addressed with performance benchmarks and optimization tasks

---

## Deliverables

### Code
- [ ] `src/agent/model-selection/` - Model selection system
- [ ] `src/agent/context/` - Context management
- [ ] `src/agent/sub-agents/` - Sub-agent orchestration
- [ ] `src/agent/tools/sessions.ts` - Phase 0 tool integration
- [ ] `config/` - Configuration extensions
- [ ] `tests/` - Comprehensive tests (>80% coverage)

### Documentation
- [ ] `docs/sub-agents/API.md` - API reference
- [ ] `docs/sub-agents/Architecture.md` - Architecture overview
- [ ] `docs/sub-agents/Phase-0-Integration.md` - Integration guide
- [ ] `docs/sub-agents/Configuration.md` - Config reference
- [ ] `docs/sub-agents/Events.md` - Event reference
- [ ] `docs/sub-agents/Examples.md` - Usage examples
- [ ] `docs/phase-2/Summary.md` - Phase handoff summary
- [ ] `docs/phase-2/Performance-Baseline.json` - Benchmarks

### Quality
- [ ] All tests passing (unit, integration, e2e)
- [ ] Code coverage > 80% (verified)
- [ ] Linting clean (no warnings)
- [ ] Type-safe (strict TypeScript, no `any`)
- [ ] Performance benchmarks met
- [ ] Phase handoff checklist complete

---

## Key Changes from Original Plan

### ✅ Major Improvements

1. **Reordered PBIs** (addresses Sequencing Issue #1):
   - **Original:** Sub-agents first, context management last
   - **Revised:** Model selection → Context management → Sub-agents
   - **Benefit:** Sub-agents built on mature context system, no refactoring needed

2. **Added Phase 0 Integration** (addresses Gap #1):
   - All tasks now explicitly integrate with Phase 0 infrastructure
   - Event bus, tracing, config, DI container, tool system
   - Reduces implementation time and ensures consistency

3. **Added Phase Handoff Checklist** (addresses Gap #1):
   - Comprehensive checklist before starting Phase 3
   - Includes testing, documentation, performance, and Phase 0 validation
   - Reduces risk of incomplete handoffs

4. **Clarified Dependencies** (addresses Review Recommendation):
   - Each PBI now clearly states Phase 0 dependencies
   - Integration points documented in tasks
   - Architecture diagram shows Phase 0 components

5. **Enhanced Testing** (addresses Gap #4):
   - Added Phase 0 integration test scenarios
   - Cross-phase validation (event bus, tracing, config, tools)
   - Performance benchmarks for Phase 3 baseline

### 📊 Timeline Impact

**Original Plan:** 2-3 weeks  
**Revised Plan:** 2-3 weeks (unchanged)

**Why no time increase despite more work?**
- Reordering reduces refactoring (saves time)
- Phase 0 integration already built (reuse vs rebuild)
- Better sequencing prevents rework (saves time)
- More front-loaded work (Week 1), but less debugging later

**Week-by-Week Breakdown:**
- **Week 1:** Model selection + Context management (foundation)
- **Week 2:** Sub-agent spawning + OpenClaw API (core features)
- **Week 3:** Fork capability + Integration + Testing (advanced + polish)

### 🎯 Quality Improvements

**Original Plan:**
- Basic testing
- Basic documentation
- No handoff checklist

**Revised Plan:**
- >80% test coverage
- Phase 0 integration tests
- Comprehensive API documentation
- Architecture documentation with Phase 0 integration
- Complete handoff checklist
- Performance baselines for Phase 3

---

## Next Steps

1. **Review this revised plan** with team and stakeholders
2. **Validate Phase 0 completion** before starting Phase 2
3. **Set up project board** with revised PBIs and tasks
4. **Assign developers** to PBI-2.1 (Model Selection)
5. **Daily standups** to track progress
6. **Mid-phase review** after Week 1 (validate foundation before sub-agents)
7. **Phase handoff meeting** after Week 3 (use checklist)

**Ready to begin:** Once Phase 1 is complete and Phase 0 integrations validated.

---

## Notes

- This plan assumes Phase 0 (MVP) and Phase 1 (Core Architecture) are complete
- All Phase 0 integrations (event bus, tracing, config, tools) are functional
- Copilot SDK behavior may change; monitor for updates
- Memory extraction quality depends on model choice (use ModelSelector)
- Performance benchmarks are initial targets, may adjust based on testing
- Budget 20% buffer for unexpected issues
- **Reordering reduces risk** compared to original plan

**Total estimated effort:** 2-3 weeks (15 working days)

**Risk Level:** LOW (reduced from original plan)  
**Confidence:** HIGH (better sequencing, clear dependencies, comprehensive testing)

---

**Status:** ✅ Revised plan complete, addresses all review findings, ready for execution.

**Revision History:**
- **2026-02-20:** Revised based on PROJECT_PLAN_REVIEW.md feedback
  - Reordered PBIs (context before sub-agents)
  - Added Phase 0 integration points
  - Added phase handoff checklist
  - Clarified dependencies
  - Enhanced testing strategy
