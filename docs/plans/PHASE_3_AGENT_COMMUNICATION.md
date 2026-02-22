# Phase 3: Enhanced Agent Communication & Coordination

**Project:** OpenClaw Lite - Phase 3  
**Duration:** 2-3 weeks  
**Goal:** Enable rich agent-to-agent communication, mid-execution steering, and comprehensive agent state introspection

**Status:** 📋 **DRAFT SPECIFICATION — Phase 3B**  
**Created:** 2026-02-21  
**Dependencies:** Phase 2 (Sub-Agent System) complete, Phase 3A (Memory & Search) complete  
**Sequencing:** Follows Phase 3A Memory work. PBIs renumbered as 3B.1–3B.5 to avoid conflicts.

---

## Overview

Phase 2 delivered basic sub-agent spawning with one-way communication (parent → child). Phase 3 extends this with:

1. **Bi-directional Communication** - Agents can message parent and siblings
2. **Mid-Execution Steering** - Inject messages during agent execution (after tool calls)
3. **Rich Introspection** - Real-time agent state, metrics, health monitoring
4. **Agent Coordination** - Shared state, synchronization primitives

**Key Use Cases:**
- Parent monitors sub-agent progress and provides guidance mid-task
- Sub-agents report partial results before completion
- Multiple agents coordinate on shared tasks
- Developer debugs agent reasoning in real-time
- User steers long-running agents without restart

---

## Motivation

### Current Limitations (Phase 2)

**Communication:**
- ✅ Parent can spawn sub-agents
- ✅ Parent can send messages to sub-agents (`sessions_send`)
- ❌ Sub-agents can't message parent (must wait for completion)
- ❌ Sub-agents can't message each other
- ❌ No mid-execution steering (can't interrupt reasoning)

**Introspection:**
- ✅ List active agents (`sessions_list`)
- ❌ No agent status (idle/thinking/waiting)
- ❌ No real-time progress tracking
- ❌ No token usage per agent
- ❌ No error/health monitoring

**Example Scenario (Current):**
```typescript
// Spawn agent for long-running research
const agentId = await spawn({ 
  task: 'Research quantum computing for 2 hours',
  cleanup: 'keep' 
});

// ❌ Can't check progress
// ❌ Can't see what it's doing
// ❌ Can't provide mid-task guidance
// ❌ Must wait 2 hours for result

// Only option: wait for completion
await waitForCompletion(agentId);
```

**Example Scenario (Phase 3):**
```typescript
// Spawn agent with progress reporting
const agentId = await spawn({ 
  task: 'Research quantum computing',
  reportProgress: true // New option
});

// ✅ Monitor progress
agent.on('progress', (update) => {
  console.log(`Status: ${update.status}`);
  console.log(`Finding: ${update.partialResult}`);
});

// ✅ Inject guidance mid-execution
agent.on('tool_result', async (result) => {
  if (result.tool === 'web_search') {
    // Steer after seeing search results
    await agent.inject('Focus on quantum error correction specifically');
  }
});

// ✅ Check state anytime
const state = await agent.getState();
console.log(`Tokens used: ${state.tokensUsed}`);
console.log(`Current step: ${state.currentAction}`);
```

---

## Architecture

### New Components

```
┌─────────────────────────────────────────────────────────┐
│              Agent Communication Layer (Phase 3)        │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  ┌──────────────────┐      ┌────────────────────────┐  │
│  │ MessageBroker    │◄────►│ AgentStateManager      │  │
│  │ - Routing        │      │ - Status tracking      │  │
│  │ - Queuing        │      │ - Metrics collection   │  │
│  │ - Delivery       │      │ - Health monitoring    │  │
│  └────────┬─────────┘      └───────────┬────────────┘  │
│           │                            │                │
│           ▼                            ▼                │
│  ┌──────────────────┐      ┌────────────────────────┐  │
│  │ SteeringManager  │      │ ProgressReporter       │  │
│  │ - Inject msgs    │      │ - Partial results      │  │
│  │ - Interrupt      │      │ - Event streaming      │  │
│  │ - Pause/Resume   │      │ - Real-time updates    │  │
│  └──────────────────┘      └────────────────────────┘  │
│                                                         │
└─────────────────────────────────────────────────────────┘
                         │
                         ▼
         ┌───────────────────────────────┐
         │   Phase 2: Sub-Agent System   │
         │   - SubAgentManager           │
         │   - sessions_spawn/send       │
         └───────────────────────────────┘
```

### Message Flow

**Bi-Directional Communication:**
```
Parent Agent ◄─────────► Message Broker ◄─────────► Sub-Agent
      │                       │                          │
      ├──► spawn             ├──► route                  │
      ├──► send              ├──► queue                  │
      ◄──── progress         ◄──── report                │
      ◄──── question         ◄──── ask                   │
```

**Mid-Execution Steering:**
```
Agent Execution Loop:
1. Agent sends tool call
2. Tool executes
3. ⚡ INJECT POINT: SteeringManager checks for pending messages
4. If message queued: inject before returning tool result
5. Agent processes result + injected message
6. Continue execution
```

---

## Product Backlog Items (PBIs)

### PBI-3.1: Message Broker & Routing
**Priority:** High  
**Complexity:** High  
**Estimated:** 4-5 days

**Description:**  
Implement message routing infrastructure for agent-to-agent communication.

**Components:**
1. **MessageBroker** - Central routing system
2. **MessageQueue** - Per-agent message queues
3. **DeliveryManager** - Reliable delivery with retries

**Features:**
- Parent → Child messaging (already exists via `sessions_send`)
- Child → Parent messaging (NEW)
- Child → Child messaging (sibling communication, NEW)
- Broadcast messaging (one-to-many, NEW)
- Message priority/ordering
- Dead letter queue for failed deliveries

**API:**
```typescript
interface IMessageBroker {
  // Send message to specific agent
  send(to: string, message: Message): Promise<void>;
  
  // Send message to parent (from sub-agent)
  sendToParent(message: Message): Promise<void>;
  
  // Broadcast to all children
  broadcast(message: Message, filter?: AgentFilter): Promise<void>;
  
  // Subscribe to messages for this agent
  subscribe(agentId: string, handler: MessageHandler): void;
}

interface Message {
  id: string;
  from: string;
  to: string | 'parent' | 'broadcast';
  type: 'request' | 'response' | 'notification' | 'progress';
  content: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  timestamp: number;
  metadata?: Record<string, any>;
}
```

**Acceptance Criteria:**
- [ ] Messages routed between agents
- [ ] Parent receives sub-agent messages
- [ ] Siblings can communicate
- [ ] Message ordering preserved
- [ ] Failed deliveries handled gracefully
- [ ] Event bus integration (MessageSent, MessageReceived events)
- [ ] Tracing spans for message routing

---

### PBI-3.2: Mid-Execution Steering
**Priority:** High  
**Complexity:** High  
**Estimated:** 4-5 days

**Description:**  
Enable injection of messages during agent execution, particularly after tool calls but before the agent processes results.

**The Problem:**
Currently, once an agent starts executing, you can't interrupt or guide it until completion. This is limiting for:
- Long-running tasks that need course correction
- Debugging agent reasoning
- Providing context the agent didn't know to ask for
- Reacting to intermediate results

**The Solution:**
**Inject Point** - After tool execution, before agent sees result:

```
Agent Think → Tool Call → Tool Execute → [INJECT POINT] → Agent Processes Result → Continue
                                              ↑
                                    Steering message injected here
```

**Implementation:**

```typescript
interface ISteeringManager {
  // Inject message at next opportunity
  inject(agentId: string, message: string, options?: InjectOptions): Promise<void>;
  
  // Register injection hook
  onBeforeToolResult(agentId: string, callback: InjectCallback): void;
  
  // Pause agent execution (wait at next inject point)
  pause(agentId: string): Promise<void>;
  
  // Resume paused agent
  resume(agentId: string): Promise<void>;
  
  // Get injection opportunities (tool call boundaries)
  getInjectPoints(agentId: string): InjectPoint[];
}

interface InjectOptions {
  // When to inject
  timing: 'immediate' | 'after-tool' | 'before-response';
  
  // What tools trigger injection
  toolFilter?: string[];
  
  // Priority (urgent interrupts current thought)
  priority: 'background' | 'normal' | 'interrupt';
}

interface InjectPoint {
  id: string;
  timestamp: number;
  tool: string;
  status: 'pending' | 'passed' | 'used';
}
```

**Example Usage:**

```typescript
// Example 1: Guide after web search
const agent = await spawn({ task: 'Research AI safety' });

agent.on('tool_call', async (toolCall) => {
  if (toolCall.tool === 'web_search') {
    // Wait for result, then inject guidance
    await agent.inject('Focus on alignment problem specifically', {
      timing: 'after-tool',
      priority: 'normal'
    });
  }
});

// Example 2: Interrupt on concerning finding
agent.on('tool_result', async (result) => {
  if (result.content.includes('dangerous')) {
    // Immediate interrupt
    await agent.inject('STOP: Request human review before proceeding', {
      priority: 'interrupt'
    });
  }
});

// Example 3: Pause for inspection
await agent.pause(); // Stops at next inject point
const state = await agent.getState();
console.log('Agent was about to:', state.nextAction);
await agent.inject('Try a different approach');
await agent.resume();
```

**Technical Design:**

**Inject Point Detection:**
- Wrap tool execution in `ToolExecutionWrapper`
- After tool returns, check `SteeringManager.hasPendingInjection(agentId)`
- If yes, add injected message to conversation history before returning to agent
- Agent sees: `[Tool Result] ... [User] <injected message>`

**Message Format:**
```typescript
{
  role: 'user',
  content: '<injected message>',
  metadata: {
    injected: true,
    injection_point: 'after-tool:web_search',
    injected_at: timestamp,
    priority: 'normal'
  }
}
```

**Pause/Resume:**
- Pause: Set flag `agent.state.paused = true`
- At inject point: if paused, wait on semaphore
- Resume: Release semaphore, continue execution

**Safety:**
- Max injections per execution (prevent spam)
- Injection timeout (don't wait forever)
- Audit log of all injections (security)

**Acceptance Criteria:**
- [ ] Can inject message after tool calls
- [ ] Injected messages appear in conversation history
- [ ] Agent responds to injected guidance
- [ ] Pause/resume works correctly
- [ ] No race conditions or deadlocks
- [ ] Performance overhead < 5%
- [ ] Injection events traced and logged

---

### PBI-3.3: Agent State Introspection
**Priority:** High  
**Complexity:** Medium  
**Estimated:** 3-4 days

**Description:**  
Comprehensive real-time agent state monitoring and introspection.

**Features:**

1. **Agent Status Tracking**
   ```typescript
   type AgentStatus = 
     | 'spawning'      // Being created
     | 'idle'          // Waiting for message
     | 'thinking'      // Processing user message
     | 'tool-calling'  // Executing tool
     | 'tool-waiting'  // Waiting for tool result
     | 'responding'    // Generating response
     | 'paused'        // Paused by user
     | 'error'         // Error state
     | 'completed';    // Task complete
   ```

2. **Real-Time Metrics**
   ```typescript
   interface AgentMetrics {
     tokensUsed: number;
     tokenLimit: number;
     messageCount: number;
     toolCallCount: number;
     executionTime: number; // milliseconds
     lastActivity: number;  // timestamp
     costEstimate: number;  // USD
   }
   ```

3. **Current Action Tracking**
   ```typescript
   interface AgentState {
     agentId: string;
     status: AgentStatus;
     currentAction?: string; // "Searching web for X"
     currentTool?: string;   // "web_search"
     progress?: number;      // 0-1 completion estimate
     metrics: AgentMetrics;
     history: ConversationMessage[];
     pendingInjections: number;
     health: 'healthy' | 'degraded' | 'error';
     errors?: Error[];
   }
   ```

**API:**

```typescript
interface IAgentStateManager {
  // Get current state
  getState(agentId: string): Promise<AgentState>;
  
  // Subscribe to state changes
  watchState(agentId: string, callback: StateChangeCallback): void;
  
  // Get metrics
  getMetrics(agentId: string): Promise<AgentMetrics>;
  
  // Health check
  checkHealth(agentId: string): Promise<HealthStatus>;
  
  // Get all agents and their states
  getAllStates(): Promise<Map<string, AgentState>>;
}
```

**Real-Time Updates:**

```typescript
// Example: Monitor agent progress
const agent = await spawn({ task: 'Long research task' });

agent.on('status_change', (status: AgentStatus) => {
  console.log(`Agent now: ${status}`);
});

agent.on('action_update', (action: string) => {
  console.log(`Agent doing: ${action}`);
});

agent.on('metrics_update', (metrics: AgentMetrics) => {
  console.log(`Tokens: ${metrics.tokensUsed}/${metrics.tokenLimit}`);
  console.log(`Cost: $${metrics.costEstimate.toFixed(4)}`);
});

// Get snapshot anytime
const state = await agent.getState();
console.log(JSON.stringify(state, null, 2));
```

**UI/CLI Integration:**

```bash
# Terminal UI (blessed/ink)
┌─ Agent: security-analyzer-1 ────────────────────────────┐
│ Status: thinking                                        │
│ Action: Analyzing SubAgentManager.ts for vulnerabilities│
│                                                         │
│ Progress: ████████░░░░ 65%                              │
│                                                         │
│ Metrics:                                                │
│   Tokens: 12,450 / 128,000                              │
│   Messages: 8                                           │
│   Tools: 3 (read_file x2, web_search x1)                │
│   Runtime: 45s                                          │
│   Cost: $0.0234                                         │
│                                                         │
│ Health: ✅ Healthy                                       │
└─────────────────────────────────────────────────────────┘

[i] Inject message [p] Pause [k] Kill [Enter] Continue...
```

**Acceptance Criteria:**
- [ ] All agent statuses tracked accurately
- [ ] Metrics updated in real-time
- [ ] State queries return within 100ms
- [ ] Watch subscriptions work reliably
- [ ] Health checks detect stuck agents
- [ ] CLI tool for agent monitoring
- [ ] Integration with Phase 0 tracing

---

### PBI-3.4: Progress Reporting & Partial Results
**Priority:** Medium  
**Complexity:** Medium  
**Estimated:** 2-3 days

**Description:**  
Allow sub-agents to report progress and partial results to parent before completion.

**Use Case:**
Long-running tasks where you want to see progress:
```typescript
// Current (Phase 2): Wait for full completion
const result = await spawn({ 
  task: 'Analyze 100 files for security issues' 
});
console.log(result); // All results after 100 files done

// Phase 3: Stream partial results
const agent = await spawn({ 
  task: 'Analyze 100 files',
  streamResults: true 
});

agent.on('partial_result', (result) => {
  console.log(`File ${result.index}/100: ${result.findings}`);
  // Can react to findings immediately
});

agent.on('complete', (summary) => {
  console.log('All done:', summary);
});
```

**API:**

```typescript
interface IProgressReporter {
  // Sub-agent reports progress
  reportProgress(agentId: string, progress: ProgressUpdate): Promise<void>;
  
  // Sub-agent reports partial result
  reportPartial(agentId: string, result: PartialResult): Promise<void>;
  
  // Parent subscribes to updates
  subscribeToProgress(agentId: string, callback: ProgressCallback): void;
}

interface ProgressUpdate {
  progress: number;  // 0-1
  message: string;   // "Analyzed 45/100 files"
  details?: any;
}

interface PartialResult {
  index: number;
  data: any;
  isComplete: boolean;
}
```

**Implementation:**

Sub-agents get special tool: `report_progress`

```typescript
// Sub-agent can use this tool:
await callTool('report_progress', {
  progress: 0.45,
  message: 'Analyzed 45/100 files',
  partialResult: {
    filesWithIssues: 12,
    criticalIssues: 3
  }
});
```

Parent receives via message broker:
```typescript
agent.on('progress', (update) => {
  // Update shown in real-time
});
```

**Acceptance Criteria:**
- [ ] Sub-agents can report progress
- [ ] Parents receive progress updates in real-time
- [ ] Partial results don't block execution
- [ ] Progress persisted (survives crashes)
- [ ] CLI shows progress bars
- [ ] Events traced and logged

---

### PBI-3.5: Shared State & Coordination
**Priority:** Low  
**Complexity:** High  
**Estimated:** 4-5 days

**Description:**  
Enable multiple agents to coordinate via shared state and synchronization primitives.

**Use Cases:**
- Multiple agents processing a shared work queue
- Agents avoiding duplicate work
- Parent orchestrating complex multi-agent workflows
- Agents waiting for each other (barriers)

**Components:**

1. **Shared State Store**
   ```typescript
   interface ISharedState {
     set(key: string, value: any, scope: 'global' | 'session'): Promise<void>;
     get(key: string): Promise<any>;
     delete(key: string): Promise<void>;
     
     // Atomic operations
     increment(key: string): Promise<number>;
     append(key: string, value: any): Promise<void>;
     
     // Watch for changes
     watch(key: string, callback: ChangeCallback): void;
   }
   ```

2. **Coordination Primitives**
   ```typescript
   interface ICoordination {
     // Acquire lock (exclusive access)
     lock(resource: string, timeout?: number): Promise<Lock>;
     
     // Wait for N agents to reach barrier
     barrier(name: string, count: number): Promise<void>;
     
     // Increment counter, return current value
     counter(name: string): Promise<number>;
     
     // Wait for condition
     waitFor(condition: () => boolean, timeout?: number): Promise<void>;
   }
   ```

**Example Usage:**

```typescript
// Example 1: Work queue coordination
const agents = await Promise.all([
  spawn({ task: 'Process work queue', agentId: 'worker-1' }),
  spawn({ task: 'Process work queue', agentId: 'worker-2' }),
  spawn({ task: 'Process work queue', agentId: 'worker-3' }),
]);

// Agents coordinate via shared state
// worker-1:
const lock = await coordination.lock('work-item-5');
const item = await sharedState.get('work-item-5');
await processItem(item);
await sharedState.set('work-item-5-status', 'done');
lock.release();

// Example 2: Barrier (wait for all agents)
// All agents must reach this point before continuing
await coordination.barrier('phase-1-complete', 3);
console.log('All 3 agents finished phase 1');
```

**Acceptance Criteria:**
- [ ] Shared state accessible from all agents
- [ ] Locks prevent race conditions
- [ ] Barriers synchronize multiple agents
- [ ] State persisted to disk (survives crashes)
- [ ] Performance: <10ms for state access
- [ ] Events traced for debugging

---

## Testing Strategy

### Unit Tests
- MessageBroker routing logic
- SteeringManager injection logic
- AgentStateManager state transitions
- ProgressReporter updates

### Integration Tests
- End-to-end message flow (parent → child → parent)
- Mid-execution steering scenarios
- State introspection during execution
- Progress reporting with partial results
- Shared state coordination

### E2E Tests
- Multi-agent collaboration scenario
- Long-running task with steering
- Real-time monitoring dashboard
- Crash recovery with state restoration

### Performance Tests
- Message throughput (1000 msgs/sec target)
- State query latency (<100ms)
- Injection overhead (<5%)
- Shared state contention (10 agents)

---

## Configuration

```json
{
  "agent": {
    "communication": {
      "enabled": true,
      "messageBroker": {
        "queueSize": 1000,
        "deliveryTimeout": 5000,
        "retryAttempts": 3
      },
      "steering": {
        "enabled": true,
        "maxInjectionsPerExecution": 10,
        "injectTimeout": 30000,
        "allowPause": true
      },
      "introspection": {
        "enabled": true,
        "updateInterval": 1000,
        "stateHistory": 100
      },
      "progressReporting": {
        "enabled": true,
        "minInterval": 5000
      },
      "sharedState": {
        "enabled": false,
        "backend": "memory",
        "persistPath": ".state/"
      }
    }
  }
}
```

---

## API Summary

### New Tools (Available to Agents)

```typescript
// Sub-agents can use these tools:

sessions_send_to_parent(message: string): void
  // Send message to parent agent

sessions_report_progress(progress: number, message: string, data?: any): void
  // Report progress to parent

sessions_get_state(agentId?: string): AgentState
  // Get own state or another agent's state

sessions_inject(agentId: string, message: string): void
  // Inject message to another agent (requires permission)

shared_state_set(key: string, value: any): void
shared_state_get(key: string): any
  // Access shared state store
```

### Parent-Side API

```typescript
// New methods on spawned agents:

agent.inject(message, options?)
agent.pause()
agent.resume()
agent.getState()
agent.getMetrics()
agent.on(event, callback)
  // Events: 'progress', 'status_change', 'partial_result', 'message', etc.
```

---

## Dependencies & Timeline

**Prerequisites:**
- Phase 2 complete (sub-agent spawning)
- Phase 0 event bus, tracing operational

**Estimated Timeline:**
- Week 1: PBI-3.1 (Message Broker) + PBI-3.3 (Introspection)
- Week 2: PBI-3.2 (Steering) + PBI-3.4 (Progress)
- Week 3: PBI-3.5 (Shared State) + Integration + Documentation

**Total:** 2-3 weeks

---

## Success Criteria

**Functional:**
- [ ] Agents can message parent and siblings
- [ ] Mid-execution steering works reliably
- [ ] Agent state visible in real-time
- [ ] Progress reporting for long tasks
- [ ] Shared state enables coordination

**Non-Functional:**
- [ ] Message delivery < 100ms (p95)
- [ ] State queries < 100ms
- [ ] Injection overhead < 5%
- [ ] No deadlocks or race conditions
- [ ] Crash recovery preserves state

**Quality:**
- [ ] 100+ new tests passing
- [ ] Code coverage > 80%
- [ ] Comprehensive documentation
- [ ] CLI monitoring tool
- [ ] Example workflows documented

---

## Future Enhancements (Post-Phase 3)

**Phase 4+:**
- Agent migration (move between processes)
- Agent pooling (reuse idle agents)
- Remote agents (distributed execution)
- Agent templates (save/load agent configs)
- Advanced coordination (consensus, voting)
- Agent debugging UI (step-through execution)

---

## Open Questions

1. **Message Ordering:**
   - Strict ordering or best-effort?
   - Per-agent FIFO queue or priority-based?

2. **Injection Conflicts:**
   - What if multiple sources inject at same point?
   - Priority system or FIFO?

3. **State Persistence:**
   - Disk-backed or memory-only?
   - How long to retain historical states?

4. **Security:**
   - Can sub-agents inject to siblings?
   - Permission model for cross-agent operations?

5. **Performance:**
   - Impact of real-time state tracking?
   - Shared state backend (memory vs Redis vs SQLite)?

---

## Notes

- This spec focuses on **agent-level communication**, not human-agent chat
- Steering is **opt-in** (agents can disable if they prefer uninterrupted execution)
- All communication traced for debugging and auditing
- Phase 0 event bus used for loose coupling

---

**Status:** 📋 **DRAFT - READY FOR REVIEW**  
**Next Steps:**
1. Review with stakeholders
2. Prioritize PBIs
3. Create detailed task breakdown
4. Begin implementation

**Estimated Effort:** 2-3 weeks full-time
