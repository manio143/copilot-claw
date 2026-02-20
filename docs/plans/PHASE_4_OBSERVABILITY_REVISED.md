# Phase 4: Observability & Tooling - Detailed Plan (REVISED)

**Phase:** Phase 4 of 6  
**Duration:** 2-3 weeks  
**Goal:** Production-ready observability with comprehensive tracing, metrics, and CLI tools  
**Date Created:** 2026-02-20  
**Last Revised:** 2026-02-20

---

## Revision Notes

This revision adds:
1. **Phase handoff checklist** for clear completion criteria
2. **Explicit retrofitting plan** for instrumenting Phase 0-3 components
3. **Integration points** clarified with previous phases
4. **Performance checkpoints** to track overhead

Key changes based on review:
- Added explicit task list for retrofitting Phase 0-3 code with instrumentation
- Clarified that Phase 4 enhances (not reimplements) Phase 0's tracing foundation
- Added cross-phase integration testing requirements

---

## Overview

Implement full observability infrastructure for OpenClaw Lite using OpenTelemetry standards. Enable developers to trace operations across the entire system (tool calls, sub-agents, MCP interactions, memory operations) with rich CLI tools for debugging.

**Success Criteria:**
- ✅ Full distributed tracing across main agent and sub-agents
- ✅ All major operations instrumented with spans
- ✅ CLI tools can query, search, and visualize traces
- ✅ Metrics tracked and queryable
- ✅ Performance dashboard functional
- ✅ Log rotation prevents disk overflow
- ✅ Privacy-safe (sensitive data redacted)

---

## Integration with Previous Phases

**From Phase 0 (MVP):**
- **Basic OpenTelemetry tracer** - Phase 4 ENHANCES this, does not replace it
- **Tool executor** - Will be wrapped with instrumentation
- **Model client** - Will be wrapped with instrumentation
- **CLI framework** - Extended with trace commands

**From Phase 1 (Core Architecture):**
- **Plugin manager** - Will be wrapped with instrumentation
- **MCP client** - Will be wrapped with instrumentation
- **PlatformPaths** - Used for log file locations

**From Phase 2 (Sub-Agents):**
- **Sub-agent manager** - Will be wrapped with instrumentation
- **Session manager** - Trace context propagation through sub-agents

**From Phase 3 (Memory):**
- **Memory indexer** - Will be wrapped with instrumentation
- **Search operations** - Will be traced

> **Critical Note:** Phase 4 does NOT reimplement tracing from scratch. Per project review recommendations, Phase 0 should implement OpenTelemetry tracing, and Phase 4 adds instrumentation, metrics, CLI tools, and advanced features.

---

## Retrofitting Strategy

Phase 4 requires going back to modify code from Phases 0-3 to add instrumentation. This is explicitly planned:

**Components to Retrofit:**
1. **Phase 0:** Tool executor, Model client
2. **Phase 1:** Plugin manager, MCP client
3. **Phase 2:** Sub-agent manager, Session manager
4. **Phase 3:** Memory indexer, Search operations

**Retrofitting Approach:**
- Create instrumented wrapper classes (decorator pattern)
- Keep original classes unchanged
- Replace registrations in composition root
- Test each retrofitted component individually before moving to next

---

## Product Backlog Items (PBIs)

### PBI-4.1: Core OpenTelemetry Infrastructure Enhancement
**Priority:** P0 (Must Have)  
**Effort:** 2 days  
**Dependencies:** Phase 0 basic tracer

**Description:**
Enhance Phase 0's basic tracer with advanced features: console exporter for debug mode, span processors, resource attributes, and helper methods for instrumentation.

> **Note:** This PBI assumes Phase 0 implemented basic OpenTelemetry tracing with file exporter. Phase 4 ENHANCES, not replaces.

**Tasks:**

#### Task 4.1.1: Audit Phase 0 Tracer Implementation
**Effort:** 1 hour  
**File:** Review `src/observability/tracer.ts` from Phase 0

Review existing tracer to understand:
- Current span processor configuration
- File exporter implementation
- Resource attributes already set
- What needs to be added vs. what exists

**Deliverable:** Retrofitting plan document listing gaps to fill

**Acceptance Criteria:**
- Document current state of Phase 0 tracer
- List enhancements needed
- Identify breaking changes (should be none)

---

#### Task 4.1.2: Add Console Exporter for Debug Mode
**Effort:** 1 hour  
**File:** `src/observability/tracer.ts` (update)

Add console span exporter when `OPENCLAW_DEBUG=1`.

**Implementation:**
```typescript
import { SimpleSpanProcessor, BatchSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { ConsoleSpanExporter } from '@opentelemetry/sdk-trace-base';

// In tracer initialization:
if (process.env.OPENCLAW_DEBUG === '1') {
    this.provider.addSpanProcessor(
        new SimpleSpanProcessor(new ConsoleSpanExporter())
    );
}
```

**Acceptance Criteria:**
- Console exporter only active in debug mode
- Doesn't interfere with file exporter
- Properly formatted console output

---

#### Task 4.1.3: Enhance Resource Attributes
**Effort:** 1 hour  
**File:** `src/observability/tracer.ts` (update)

Add more resource attributes for better trace identification.

**Attributes to Add:**
- `service.version` (from package.json)
- `service.instance.id` (unique per run)
- `host.name` (machine hostname)
- `os.type` (Linux/Windows)
- `session.id` (current agent session)

**Acceptance Criteria:**
- All attributes appear in exported spans
- Version extracted from package.json
- Instance ID generated once per run

---

#### Task 4.1.4: Add Helper Methods for Common Patterns
**Effort:** 2 hours  
**File:** `src/observability/tracer.ts` (update)

Add convenience methods to simplify instrumentation.

**Methods to Add:**
```typescript
export class OpenClawTracer {
    // Existing methods...
    
    // NEW: Measure async function execution
    async measure<T>(
        spanName: string,
        attributes: Record<string, any>,
        fn: (span: Span) => Promise<T>
    ): Promise<T>;

    // NEW: Record error in current span
    recordError(error: Error, span?: Span): void;

    // NEW: Add event to current span
    addEvent(name: string, attributes?: Record<string, any>, span?: Span): void;

    // NEW: Set attributes on current span
    setAttributes(attributes: Record<string, any>, span?: Span): void;
}
```

**Acceptance Criteria:**
- Methods simplify common instrumentation patterns
- Error handling automatic
- Optional span parameter (defaults to current/active span)

---

#### Task 4.1.5: Update Tests for Enhanced Tracer
**Effort:** 2 hours  
**File:** `src/observability/__tests__/tracer.test.ts` (update)

Add tests for new functionality.

**Test Cases:**
- Console exporter enabled in debug mode
- Resource attributes present
- Helper methods work correctly
- No breaking changes to existing functionality

**Acceptance Criteria:**
- All new functionality tested
- Existing tests still pass
- Coverage maintained >80%

---

### PBI-4.2: Instrumented Operations (Retrofitting)
**Priority:** P0 (Must Have)  
**Effort:** 5 days  
**Dependencies:** PBI-4.1

**Description:**
Create instrumented wrapper classes for all major operations from Phases 0-3. Use decorator pattern to avoid modifying original classes.

**Critical:** This PBI involves retrofitting Phase 0-3 code. Each component must be tested individually to ensure no functionality is broken.

**Tasks:**

#### Task 4.2.0: Create Instrumentation Retrofit Plan
**Effort:** 2 hours  
**File:** `docs/phase4-retrofit-plan.md`

**CRITICAL PRE-TASK:** Document detailed retrofitting strategy before touching any Phase 0-3 code.

**Plan Contents:**
1. List of all Phase 0-3 components to instrument
2. Order of retrofitting (dependencies)
3. Testing strategy for each component
4. Rollback plan if issues discovered
5. Performance impact estimation

**Acceptance Criteria:**
- Complete list of components to retrofit
- Testing plan for each
- Risk assessment completed

---

#### Task 4.2.1: Instrument Tool Executor (Phase 0)
**Effort:** 3 hours  
**File:** `src/tools/instrumented-tool-executor.ts` (NEW)

Wrap Phase 0's tool executor with tracing.

**Implementation:**
```typescript
import { tracer } from '../observability/tracer';
import { Span } from '@opentelemetry/api';
import { ToolExecutor } from './tool-executor'; // Phase 0

export class InstrumentedToolExecutor {
    constructor(private baseExecutor: ToolExecutor) {}

    async executeTool(
        toolName: string,
        args: any,
        parentSpan?: Span
    ): Promise<any> {
        return tracer.measure(
            `tool.${toolName}`,
            {
                'tool.name': toolName,
                'tool.args': this.redactSensitive(JSON.stringify(args)),
            },
            async (span) => {
                const startTime = Date.now();

                try {
                    const result = await this.baseExecutor.executeTool(toolName, args);
                    
                    const duration = Date.now() - startTime;
                    span.setAttribute('tool.duration_ms', duration);
                    span.setAttribute('tool.success', true);
                    span.setAttribute('tool.result_size', JSON.stringify(result).length);
                    span.addEvent('tool.completed');
                    
                    return result;
                } catch (error) {
                    span.setAttribute('tool.success', false);
                    span.setAttribute('tool.error', error.message);
                    tracer.recordError(error, span);
                    throw error;
                }
            }
        );
    }

    private redactSensitive(text: string): string {
        // Redact API keys, passwords, tokens
        return text.replace(/api[_-]?key["\s:=]+([a-zA-Z0-9_-]+)/gi, 'api_key=***REDACTED***')
                   .replace(/password["\s:=]+([^\s"]+)/gi, 'password=***REDACTED***')
                   .replace(/token["\s:=]+([a-zA-Z0-9_.-]+)/gi, 'token=***REDACTED***');
    }
}
```

**Acceptance Criteria:**
- All tool calls create spans
- Tool name, args (redacted), duration tracked
- Success/failure recorded
- Errors captured with stack traces
- **All Phase 0 tool executor tests still pass**
- **New instrumentation tests pass**

---

#### Task 4.2.2: Instrument Model Client (Phase 0)
**Effort:** 3 hours  
**File:** `src/agent/instrumented-model-client.ts` (NEW)

Wrap Copilot SDK model requests with tracing.

**Attributes to Track:**
- `model.name` (e.g., "gpt-5", "claude-sonnet-4")
- `model.provider` (e.g., "openai", "anthropic")
- `model.prompt_length` (characters)
- `model.temperature`
- `model.duration_ms`
- `model.tokens.prompt`
- `model.tokens.completion`
- `model.tokens.total`
- `model.cost` (estimated)
- `model.response_length`

**Acceptance Criteria:**
- Every model request creates span
- Token usage tracked
- Cost estimated (basic pricing table)
- Streaming requests handled correctly
- Errors captured
- **All Phase 0 model client tests still pass**

---

#### Task 4.2.3: Instrument Sub-Agent Manager (Phase 2)
**Effort:** 4 hours  
**File:** `src/agent/instrumented-subagent-manager.ts` (NEW)

Trace sub-agent spawning and task execution with distributed tracing support.

**Key Features:**
- Span for entire sub-agent lifecycle
- Pass trace context to sub-agent (distributed tracing)
- Track sub-agent ID, task, model, complexity
- Record success/failure and result

**Implementation:**
```typescript
async spawn(task: string, options: SpawnOptions = {}): Promise<SubAgentResult> {
    return tracer.measure('subagent.spawn', {
        'subagent.task': task,
        'subagent.model': options.model || 'default',
        'subagent.complexity': options.complexity || 'medium',
    }, async (span) => {
        const subAgentId = this.generateSubAgentId();
        span.setAttribute('subagent.id', subAgentId);

        // Pass trace context for distributed tracing
        const traceContext = {
            traceId: span.spanContext().traceId,
            spanId: span.spanContext().spanId,
        };

        const session = await this.baseManager.spawn(task, {
            ...options,
            parentTraceId: traceContext.traceId,
            parentSpanId: traceContext.spanId,
        });

        span.addEvent('subagent.started', { session_id: session.sessionId });

        const result = await this.executeTask(session, task);

        span.setAttribute('subagent.success', true);
        span.setAttribute('subagent.result_length', result.content.length);

        return result;
    });
}
```

**Acceptance Criteria:**
- Sub-agent spawns create spans
- Trace context propagated to sub-agent
- Sub-agent operations appear in same trace tree
- Task results captured
- **All Phase 2 sub-agent tests still pass**

---

#### Task 4.2.4: Instrument Plugin Manager (Phase 1)
**Effort:** 3 hours  
**File:** `src/plugins/instrumented-plugin-manager.ts` (NEW)

Trace plugin discovery, loading, and MCP server startup.

**Operations to Trace:**
- `plugin.discover` - Scan filesystem/npm
- `plugin.load` - Load manifest and tools
- `plugin.mcp_start` - Start MCP servers
- `plugin.reload` - Hot reload
- `plugin.unload` - Cleanup

**Acceptance Criteria:**
- Plugin operations create spans
- Plugin name, version, type tracked
- Tool count and names recorded
- MCP server startup traced
- Load failures captured with reasons
- **All Phase 1 plugin tests still pass**

---

#### Task 4.2.5: Instrument Memory Indexer (Phase 3)
**Effort:** 3 hours  
**File:** `src/memory/instrumented-memory-indexer.ts` (NEW)

Trace memory file indexing, embedding generation, and search.

**Operations to Trace:**
- `memory.index_file` - Index memory file
  - Child: `memory.chunk` - Content chunking
  - Child: `memory.embeddings` - Embedding generation
  - Child: `memory.db_insert` - Database insert
- `memory.search` - Semantic search
  - Child: `memory.query_embedding` - Query embedding
  - Child: `memory.db_search` - Vector search

**Acceptance Criteria:**
- Memory operations create spans
- File path, size, chunk count tracked
- Embedding generation time tracked
- Search results and scores captured
- Database operations visible
- **All Phase 3 memory tests still pass**

---

#### Task 4.2.6: Instrument MCP Client (Phase 1)
**Effort:** 2 hours  
**File:** `src/mcp/instrumented-mcp-client.ts` (NEW)

Trace MCP tool calls and server communication.

**Attributes:**
- `mcp.server_name`
- `mcp.tool_name`
- `mcp.args`
- `mcp.duration_ms`
- `mcp.transport` (stdio/HTTP)

**Acceptance Criteria:**
- MCP tool calls create spans
- Server communication visible
- Errors from MCP servers captured
- **All Phase 1 MCP tests still pass**

---

#### Task 4.2.7: Update Composition Root to Use Instrumented Classes
**Effort:** 2 hours  
**File:** `src/main.ts`, `src/agent/agent-session.ts` (update)

Replace regular classes with instrumented versions in dependency injection setup.

**Changes:**
```typescript
// Before:
const toolExecutor = new ToolExecutor();
const modelClient = new ModelClient();
const pluginManager = new PluginManager();
const memoryIndexer = new MemoryIndexer();
const subAgentManager = new SubAgentManager();

// After:
const toolExecutor = new InstrumentedToolExecutor(new ToolExecutor());
const modelClient = new InstrumentedModelClient(new ModelClient());
const pluginManager = new InstrumentedPluginManager(new PluginManager());
const memoryIndexer = new InstrumentedMemoryIndexer(new MemoryIndexer());
const subAgentManager = new InstrumentedSubAgentManager(new SubAgentManager());
```

**Acceptance Criteria:**
- All components now use instrumented versions
- No breaking changes to functionality
- All existing tests still pass

---

#### Task 4.2.8: Test Each Retrofitted Component Individually
**Effort:** 4 hours  
**File:** `src/observability/__tests__/instrumentation.test.ts`

**CRITICAL:** Test each instrumented component in isolation before integration testing.

**Test Strategy:**
1. Run Phase 0 tests → ensure tool executor still works
2. Run Phase 1 tests → ensure plugins and MCP still work
3. Run Phase 2 tests → ensure sub-agents still work
4. Run Phase 3 tests → ensure memory still works
5. Verify spans written to test log file
6. Check span hierarchy (parent-child relationships)

**Acceptance Criteria:**
- All Phase 0-3 functionality still works
- All Phase 0-3 tests still pass
- New instrumentation tests pass
- Performance overhead < 5% (measured)

---

### PBI-4.3: Structured Logging
**Priority:** P1 (Should Have)  
**Effort:** 2 days  
**Dependencies:** PBI-4.1

**Description:**
Implement JSON structured logging with automatic redaction of sensitive data.

**Tasks:**

#### Task 4.3.1: Create Structured Logger
**Effort:** 2 hours  
**File:** `src/observability/logger.ts`

JSON logger with levels (debug, info, warn, error).

**Implementation:**
```typescript
export class StructuredLogger {
    private logStream: WriteStream;
    private logPath: string;

    constructor() {
        this.logPath = path.join(PlatformPaths.getDataDir(), 'logs', 'openclaw.jsonl');
        this.initializeLogStream();
    }

    log(
        level: 'debug' | 'info' | 'warn' | 'error',
        message: string,
        attributes: Record<string, any> = {}
    ): void {
        const entry = {
            timestamp: new Date().toISOString(),
            level,
            message,
            ...attributes,
        };

        this.logStream.write(JSON.stringify(entry) + '\n');

        if (process.env.OPENCLAW_DEBUG === '1') {
            this.consoleLog(level, message, attributes);
        }
    }

    debug(message: string, attrs?: any): void;
    info(message: string, attrs?: any): void;
    warn(message: string, attrs?: any): void;
    error(message: string, attrs?: any): void;
}

export const logger = new StructuredLogger();
```

**Acceptance Criteria:**
- Logs written as JSON lines
- Console output in debug mode
- File created automatically
- Stream properly closed on shutdown

---

#### Task 4.3.2: Implement Sensitive Data Redactor
**Effort:** 2 hours  
**File:** `src/observability/redactor.ts`

Automatically redact API keys, passwords, tokens, emails.

**Patterns to Redact:**
- `api_key=...` → `api_key=***REDACTED***`
- `password: ...` → `password: ***REDACTED***`
- `token: ...` → `token: ***REDACTED***`
- Email addresses → `***EMAIL***`
- Credit cards (if ever logged)

**Implementation:**
```typescript
export class SensitiveDataRedactor {
    private patterns: Array<{ pattern: RegExp; replacement: string }> = [
        { pattern: /api[_-]?key["\s:=]+([a-zA-Z0-9_-]+)/gi, replacement: 'api_key=***REDACTED***' },
        { pattern: /password["\s:=]+([^\s"]+)/gi, replacement: 'password=***REDACTED***' },
        { pattern: /token["\s:=]+([a-zA-Z0-9_.-]+)/gi, replacement: 'token=***REDACTED***' },
        { pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, replacement: '***EMAIL***' },
    ];

    redact(text: string): string;
    redactObject(obj: any): any;
}

export const redactor = new SensitiveDataRedactor();
```

**Acceptance Criteria:**
- API keys redacted from logs
- Passwords never appear in logs
- Emails masked
- Works on nested objects

---

#### Task 4.3.3: Integrate Redactor with Tracer
**Effort:** 1 hour  
**File:** `src/observability/tracer.ts` (update)

Apply redaction to all span attributes.

**Acceptance Criteria:**
- All span attributes passed through redactor
- Tool args sanitized
- Model prompts sanitized (optional, configurable)

---

#### Task 4.3.4: Add Logger Tests
**Effort:** 1 hour  
**File:** `src/observability/__tests__/logger.test.ts`

Test logging and redaction.

**Acceptance Criteria:**
- Logs written to file
- Redaction works correctly
- Console output only in debug mode

---

### PBI-4.4: Metrics Collection
**Priority:** P1 (Should Have)  
**Effort:** 2 days  
**Dependencies:** PBI-4.1

**Description:**
Collect performance metrics (counters, histograms) for analysis.

**Tasks:**

#### Task 4.4.1: Create Metrics Collector
**Effort:** 3 hours  
**File:** `src/observability/metrics.ts`

OpenTelemetry metrics with counters and histograms.

**Metrics to Track:**
- **Counters:**
  - `tool.calls` (by tool name, success/failure)
  - `model.requests` (by model name)
  - `subagent.spawns` (by complexity)
  - `plugin.loads` (by plugin name)
  - `memory.searches` (success/failure)

- **Histograms:**
  - `tool.duration_ms` (by tool name)
  - `model.duration_ms` (by model name)
  - `model.tokens` (by model name)
  - `model.cost` (by model name)
  - `memory.search_duration_ms`

**Implementation:**
```typescript
import { MeterProvider } from '@opentelemetry/sdk-metrics';

export class MetricsCollector {
    private meterProvider: MeterProvider;
    private meter: any;

    private toolCallsCounter: any;
    private modelRequestsCounter: any;
    private toolDurationHistogram: any;
    private tokenUsageHistogram: any;

    constructor() {
        this.meterProvider = new MeterProvider({
            resource: new Resource({
                'service.name': 'openclaw-lite',
            }),
        });

        this.meter = this.meterProvider.getMeter('openclaw-lite');
        this.initializeMetrics();
    }

    recordToolCall(toolName: string, durationMs: number, success: boolean): void;
    recordModelRequest(model: string, durationMs: number, tokens: number, cost: number): void;
    recordSubAgentSpawn(complexity: string, success: boolean): void;
    getMetrics(): Promise<MetricsSnapshot>;
}

export const metrics = new MetricsCollector();
```

**Acceptance Criteria:**
- Metrics collected during operations
- Can query current metrics
- Metrics persisted periodically

---

#### Task 4.4.2: Integrate Metrics with Instrumentation
**Effort:** 2 hours  
**Files:** All instrumented classes (update)

Call metrics recorder in each instrumented operation.

**Example:**
```typescript
// In InstrumentedToolExecutor
const result = await this.baseExecutor.executeTool(toolName, args);
metrics.recordToolCall(toolName, duration, true);
```

**Acceptance Criteria:**
- All instrumented operations record metrics
- Metrics attributes match span attributes

---

#### Task 4.4.3: Create Metrics Exporter
**Effort:** 2 hours  
**File:** `src/observability/metrics-exporter.ts`

Export metrics to JSON file periodically.

**Format:**
```json
{
  "timestamp": "2026-02-20T15:30:00Z",
  "counters": {
    "tool.calls": { "total": 123, "by_tool": { "search_memory": 45, "web_search": 78 } },
    "model.requests": { "total": 67, "by_model": { "gpt-5": 50, "claude-sonnet-4": 17 } }
  },
  "histograms": {
    "tool.duration_ms": { "min": 10, "max": 5000, "avg": 234, "p95": 1200 },
    "model.tokens": { "min": 50, "max": 4000, "avg": 856, "p95": 2500 }
  }
}
```

**Acceptance Criteria:**
- Metrics exported every 60 seconds
- File format is valid JSON
- Historical metrics retained

---

#### Task 4.4.4: Add Metrics Tests
**Effort:** 2 hours  
**File:** `src/observability/__tests__/metrics.test.ts`

**Acceptance Criteria:**
- Metrics recorded correctly
- Counters increment
- Histograms track distribution
- Export works

---

### PBI-4.5: CLI Trace Tools
**Priority:** P0 (Must Have)  
**Effort:** 4 days  
**Dependencies:** PBI-4.1, PBI-4.2

**Description:**
Build CLI commands to query, search, and visualize traces.

**Integration Point:** Extends Phase 0's CLI framework.

**Tasks:**

#### Task 4.5.1: Create Trace Query Engine
**Effort:** 4 hours  
**File:** `src/cli/trace-query.ts`

Read traces from JSONL file and provide query API.

**Methods:**
```typescript
export class TraceQuery {
    private logPath: string;

    async listTraces(limit: number): Promise<Span[]>;
    async findTraceById(traceId: string): Promise<Span[]>;
    async findSpanById(spanId: string): Promise<Span | null>;
    async searchTraces(query: string): Promise<Span[]>;
    async findErrors(limit: number): Promise<Span[]>;
    async getTraceStats(): Promise<TraceStats>;
}
```

**Acceptance Criteria:**
- Can read large JSONL files efficiently
- Supports filtering by trace ID
- Supports text search in span names and attributes
- Returns errors only

---

#### Task 4.5.2: Implement `trace list` Command
**Effort:** 2 hours  
**File:** `src/cli/commands/trace-list.ts`

List recent traces with summary.

**Usage:**
```bash
openclaw-lite trace list [--limit <n>]
```

**Output:**
```
📊 Recent Traces:

✅ [abc123de] tool.search_memory (234ms)
   Started: 2026-02-20T15:30:45.123Z
   tool.name: search_memory
   tool.success: true

❌ [def456ab] model.request (5432ms)
   Started: 2026-02-20T15:31:12.456Z
   model.name: gpt-5
   model.error: Rate limit exceeded
```

**Acceptance Criteria:**
- Shows last N traces (default 20)
- Displays status (✅/❌)
- Shows duration
- Shows key attributes
- Supports `--limit` flag

---

#### Task 4.5.3: Implement `trace show` Command
**Effort:** 3 hours  
**File:** `src/cli/commands/trace-show.ts`

Display full trace tree with nested spans.

**Usage:**
```bash
openclaw-lite trace show <trace-id>
```

**Output:**
```
🌲 Trace Tree: abc123def456

✅ Session (45678ms)
   session.id: sess_2026...
  ✅ User Message (234ms)
     └─ ✅ tool.search_memory (200ms)
           tool.name: search_memory
           tool.args: {"query": "API auth"}
          └─ ✅ memory.db_search (150ms)
                   db.rows_found: 5
  ✅ Sub-Agent Spawn (12000ms)
     subagent.task: Analyze data
     └─ ✅ tool.web_search (8000ms)
              tool.name: web_search
```

**Acceptance Criteria:**
- Builds span tree from flat list
- Shows hierarchy with indentation
- Displays all attributes
- Shows events (if any)
- Colors for success/failure

---

#### Task 4.5.4: Implement `trace search` Command
**Effort:** 2 hours  
**File:** `src/cli/commands/trace-search.ts`

Search traces by operation name or attributes.

**Usage:**
```bash
openclaw-lite trace search "search_memory"
openclaw-lite trace search "tool.name:search_memory"
openclaw-lite trace search "model.name:gpt-5"
openclaw-lite trace search "error"
```

**Acceptance Criteria:**
- Searches span names
- Searches span attributes
- Supports key:value syntax
- Shows matching spans with context

---

#### Task 4.5.5: Implement `trace errors` Command
**Effort:** 1 hour  
**File:** `src/cli/commands/trace-errors.ts`

Show recent errors with details.

**Usage:**
```bash
openclaw-lite trace errors [--limit <n>]
```

**Acceptance Criteria:**
- Shows only failed spans
- Displays error message
- Shows stack trace (if available)
- Sorted by time (most recent first)

---

#### Task 4.5.6: Implement `trace export` Command
**Effort:** 2 hours  
**File:** `src/cli/commands/trace-export.ts`

Export traces to JSON for external analysis.

**Usage:**
```bash
openclaw-lite trace export --from 2026-02-20 --to 2026-02-21 > traces.json
openclaw-lite trace export --trace-id abc123 > trace.json
```

**Acceptance Criteria:**
- Exports as valid JSON
- Supports date range filtering
- Supports trace ID filtering
- Can pipe to file

---

#### Task 4.5.7: Implement `trace tail` Command
**Effort:** 2 hours  
**File:** `src/cli/commands/trace-tail.ts`

Live tail of traces (like `tail -f`).

**Usage:**
```bash
openclaw-lite trace tail
```

**Acceptance Criteria:**
- Shows new traces in real-time
- Updates as spans are written
- Can stop with Ctrl+C

---

#### Task 4.5.8: Register Trace Commands in CLI Framework
**Effort:** 1 hour  
**File:** `src/cli/commands/index.ts` (update from Phase 0)

**Acceptance Criteria:**
- All trace commands registered in Phase 0's CLI router
- Appear in help text
- Proper command hierarchy

---

#### Task 4.5.9: Add CLI Tests
**Effort:** 3 hours  
**File:** `src/cli/__tests__/trace-commands.test.ts`

Test all CLI commands.

**Acceptance Criteria:**
- Commands parse args correctly
- Query engine returns correct results
- Output formatting works
- Error handling works

---

### PBI-4.6: Performance Dashboard
**Priority:** P2 (Nice to Have)  
**Effort:** 2 days  
**Dependencies:** PBI-4.4

**Description:**
Real-time performance dashboard showing metrics.

**Tasks:**

#### Task 4.6.1: Create Dashboard Engine
**Effort:** 4 hours  
**File:** `src/cli/dashboard.ts`

Collect and compute stats from traces and metrics.

**Stats to Display:**
- Tool calls (total, success rate, avg duration)
- Model requests (total, tokens, cost, avg duration)
- Sub-agents (total, success rate)
- Memory (indexed chunks, conversations)
- Errors (count by type)

**Acceptance Criteria:**
- Reads recent traces efficiently
- Computes aggregate stats
- Updates every second

---

#### Task 4.6.2: Implement `trace dashboard` Command
**Effort:** 3 hours  
**File:** `src/cli/commands/trace-dashboard.ts`

Display live dashboard in terminal.

**Usage:**
```bash
openclaw-lite trace dashboard
```

**Output:**
```
📊 OpenClaw Lite Performance Dashboard
════════════════════════════════════════════════════════════

🔧 Tool Calls:
   Total: 1,234
   Success Rate: 98.5%
   Avg Duration: 234ms
   Top Tools: search_memory (45%), web_search (30%)

🤖 Model Requests:
   Total: 567
   Tokens: 1,234,567 (prompt: 890,123 | completion: 344,444)
   Cost: $12.34
   Avg Duration: 3,456ms
   Models: gpt-5 (80%), claude-sonnet-4 (20%)

Press Ctrl+C to exit
```

**Acceptance Criteria:**
- Dashboard updates every second
- Shows real-time stats
- Clears screen on each update
- Exits cleanly on Ctrl+C

---

#### Task 4.6.3: Add Dashboard Tests
**Effort:** 2 hours  
**File:** `src/cli/__tests__/dashboard.test.ts`

Test stats computation.

**Acceptance Criteria:**
- Stats computed correctly from traces
- Percentages calculated correctly
- Handles empty data

---

### PBI-4.7: Log Rotation
**Priority:** P1 (Should Have)  
**Effort:** 1 day  
**Dependencies:** PBI-4.1, PBI-4.3

**Description:**
Prevent logs from growing indefinitely with rotation and cleanup.

**Tasks:**

#### Task 4.7.1: Create Log Rotator
**Effort:** 3 hours  
**File:** `src/observability/log-rotator.ts`

Rotate logs by size and age.

**Configuration:**
```typescript
export interface LogRotationConfig {
    maxSize: number;        // bytes (default 100MB)
    maxAge: number;         // milliseconds (default 30 days)
    compress: boolean;      // gzip old logs (default true)
}

export class LogRotator {
    async rotate(logPath: string): Promise<void>;
    private rotateBySize(logPath: string): Promise<void>;
    private cleanOldLogs(logDir: string): Promise<void>;
    private compress(filePath: string): Promise<void>;
}
```

**Acceptance Criteria:**
- Rotates when size exceeds limit
- Renames to `<file>.YYYY-MM-DD-HHmmss`
- Compresses old logs (gzip)
- Deletes logs older than max age
- Handles rotation during writes

---

#### Task 4.7.2: Integrate Log Rotation with File Exporters
**Effort:** 2 hours  
**Files:** `file-span-exporter.ts`, `logger.ts` (update)

Check log size periodically and trigger rotation.

**Implementation:**
- Check size every 1000 writes
- If exceeds limit, close stream, rotate, reopen
- Continue writing to new file

**Acceptance Criteria:**
- Rotation happens automatically
- No spans lost during rotation
- File handles closed properly

---

#### Task 4.7.3: Add CLI Command for Manual Rotation
**Effort:** 1 hour  
**File:** `src/cli/commands/trace-rotate.ts`

Allow manual log rotation.

**Usage:**
```bash
openclaw-lite trace rotate
```

**Acceptance Criteria:**
- Forces rotation immediately
- Reports new file paths

---

#### Task 4.7.4: Add Log Rotation Tests
**Effort:** 2 hours  
**File:** `src/observability/__tests__/log-rotator.test.ts`

**Test Cases:**
- Rotation triggered by size
- Old logs deleted by age
- Compression works
- Multiple rotations don't conflict

**Acceptance Criteria:**
- All tests pass
- Test creates temporary log files
- Cleanup after tests

---

### PBI-4.8: Integration & Polish
**Priority:** P0 (Must Have)  
**Effort:** 2 days  
**Dependencies:** All PBIs

**Description:**
Integrate all observability components and polish.

**Tasks:**

#### Task 4.8.1: Create Observability Configuration
**Effort:** 2 hours  
**File:** `src/config/observability-config.ts`

Centralize observability settings. Extends Phase 0's configuration system.

**Schema:**
```typescript
export interface ObservabilityConfig {
    tracing: {
        enabled: boolean;
        level: 'debug' | 'info' | 'warn' | 'error';
        console: boolean;
        file: {
            enabled: boolean;
            path: string;
            maxSize: string;      // "100MB"
            maxAge: string;       // "30d"
            compress: boolean;
        };
    };
    metrics: {
        enabled: boolean;
        exportInterval: number;   // seconds
    };
    privacy: {
        redactSensitiveData: boolean;
        includeStackTraces: boolean;
    };
    telemetry: {
        enabled: boolean;
        endpoint?: string;
        sendMetrics: boolean;
        sendTraces: boolean;
        sendErrors: boolean;
    };
}
```

**Acceptance Criteria:**
- Config loaded from JSON file
- Defaults work out of box
- Can disable tracing entirely
- Telemetry disabled by default
- **Extends Phase 0's ConfigurationSchema**

---

#### Task 4.8.2: Add E2E Observability Test
**Effort:** 3 hours  
**File:** `src/__tests__/e2e-observability.test.ts`

End-to-end test of full tracing pipeline.

**Scenario:**
1. Start agent session
2. Send user message
3. Execute tool (search_memory)
4. Spawn sub-agent
5. Sub-agent calls tool
6. Return result
7. Verify trace tree

**Assertions:**
- All operations appear in trace log
- Spans correctly nested
- Trace IDs propagated to sub-agent
- Attributes captured correctly

**Acceptance Criteria:**
- E2E test passes
- Verifies distributed tracing works
- Checks all instrumentation
- **Validates Phase 0-3 retrofitting worked correctly**

---

#### Task 4.8.3: Write Observability Documentation
**Effort:** 4 hours  
**File:** `docs/observability.md`

User guide for observability features.

**Sections:**
1. Overview - What gets traced
2. Configuration - How to configure
3. CLI Tools - Usage guide for trace commands
4. Dashboard - Using the performance dashboard
5. Debugging Workflow - Step-by-step debugging guide
6. Privacy - How sensitive data is handled
7. Troubleshooting - Common issues
8. Retrofitting Guide - How Phase 4 enhanced Phase 0-3

**Acceptance Criteria:**
- Complete documentation
- Examples for each CLI command
- Screenshots of dashboard
- Clear explanations

---

#### Task 4.8.4: Performance Testing
**Effort:** 3 hours  
**File:** `src/__tests__/performance.test.ts`

Measure overhead of tracing.

**Tests:**
- Baseline: Tool execution without tracing
- With tracing: Tool execution with tracing
- Overhead: < 5% performance impact

**Acceptance Criteria:**
- Tracing overhead < 5%
- No memory leaks
- File I/O doesn't block operations

---

## Testing Strategy

### Unit Tests
- Each component has unit tests
- Coverage > 80% for observability module
- Mock file I/O in tests

### Integration Tests
- Test instrumentation with real operations
- Verify spans written correctly
- Test CLI commands end-to-end

### Retrofitting Validation Tests
- **Phase 0 test suite still passes**
- **Phase 1 test suite still passes**
- **Phase 2 test suite still passes**
- **Phase 3 test suite still passes**
- New instrumentation tests pass

### E2E Tests
- Full agent session with observability
- Distributed tracing across sub-agents
- Verify trace queries work

### Performance Tests
- Measure tracing overhead
- Ensure no memory leaks
- Test with large log files

---

## Dependencies

### External Dependencies
```json
{
  "dependencies": {
    "@opentelemetry/api": "^1.7.0",
    "@opentelemetry/sdk-trace-node": "^1.19.0",
    "@opentelemetry/sdk-trace-base": "^1.19.0",
    "@opentelemetry/resources": "^1.19.0",
    "@opentelemetry/semantic-conventions": "^1.19.0",
    "@opentelemetry/sdk-metrics": "^1.19.0",
    "@opentelemetry/core": "^1.19.0"
  }
}
```

### Internal Dependencies
- **Phase 0:** Tool executor, Model client, CLI framework, Configuration system, Basic tracer
- **Phase 1:** Plugin manager, MCP client, PlatformPaths
- **Phase 2:** Sub-agent manager, Session manager
- **Phase 3:** Memory indexer, Search operations

---

## Success Metrics

**Functional:**
- ✅ All major operations create spans
- ✅ Spans contain relevant attributes
- ✅ Distributed tracing works across sub-agents
- ✅ CLI commands functional
- ✅ Dashboard shows real-time metrics
- ✅ Log rotation prevents disk overflow
- ✅ Sensitive data automatically redacted

**Non-Functional:**
- ✅ Tracing overhead < 5%
- ✅ No memory leaks from logging
- ✅ Large log files handled efficiently
- ✅ File I/O doesn't block operations
- ✅ Graceful shutdown closes streams

**Quality:**
- ✅ Unit test coverage > 80%
- ✅ All Phase 0-3 tests still pass (no regressions)
- ✅ Integration tests pass
- ✅ E2E observability test passes
- ✅ Performance tests pass
- ✅ Documentation complete

---

## Phase 4 Completion Checklist

Before starting Phase 5, verify:

### Core Deliverables
- [ ] All Phase 4 PBIs marked complete (PBI-4.1 through PBI-4.8)
- [ ] Phase 0's basic tracer enhanced (not replaced)
- [ ] All Phase 0-3 components instrumented:
  - [ ] Tool executor (Phase 0)
  - [ ] Model client (Phase 0)
  - [ ] Plugin manager (Phase 1)
  - [ ] MCP client (Phase 1)
  - [ ] Sub-agent manager (Phase 2)
  - [ ] Memory indexer (Phase 3)
- [ ] CLI trace tools implemented and functional
- [ ] Performance dashboard working
- [ ] Structured logging with redaction
- [ ] Metrics collection operational
- [ ] Log rotation configured and tested

### Testing & Quality
- [ ] All tests passing (unit, integration, e2e)
- [ ] **All Phase 0 tests still passing (tool executor not broken)**
- [ ] **All Phase 1 tests still passing (plugins/MCP not broken)**
- [ ] **All Phase 2 tests still passing (sub-agents not broken)**
- [ ] **All Phase 3 tests still passing (memory not broken)**
- [ ] Code coverage meets target (>80% for observability module)
- [ ] Cross-platform validation complete (Windows + Linux tested)
- [ ] Performance tests passed:
  - [ ] Tracing overhead < 5%
  - [ ] No memory leaks detected
  - [ ] File I/O non-blocking
- [ ] No P0/P1 bugs remaining

### Integration Points
- [ ] Phase 0 tracer enhanced successfully
- [ ] Phase 0 CLI framework extended with trace commands
- [ ] Phase 0 configuration extended with observability config
- [ ] Phase 1 PlatformPaths used for log file locations
- [ ] Phase 2 sub-agents propagate trace context
- [ ] Phase 3 memory operations traced
- [ ] All retrofitted components tested individually

### Retrofitting Validation
- [ ] Instrumentation retrofit plan completed (Task 4.2.0)
- [ ] Each Phase 0-3 component tested after instrumentation
- [ ] No breaking changes introduced to existing functionality
- [ ] Performance impact measured and acceptable
- [ ] Composition root updated with instrumented classes

### Distributed Tracing
- [ ] Trace context propagates to sub-agents
- [ ] Sub-agent operations appear in same trace tree
- [ ] Trace IDs consistent across agent boundaries
- [ ] Full trace tree visualization works

### CLI Tools
- [ ] `trace list` command functional
- [ ] `trace show` command displays trace trees
- [ ] `trace search` command finds spans
- [ ] `trace errors` command shows failures
- [ ] `trace export` command exports JSON
- [ ] `trace tail` command live-tails traces
- [ ] `trace dashboard` command shows real-time metrics
- [ ] `trace rotate` command manually rotates logs
- [ ] All CLI commands have help text

### Privacy & Security
- [ ] Sensitive data redaction working:
  - [ ] API keys redacted
  - [ ] Passwords redacted
  - [ ] Tokens redacted
  - [ ] Emails masked
- [ ] Redaction tested with real sensitive data
- [ ] Stack traces included but sanitized

### Documentation
- [ ] User documentation complete (docs/observability.md)
- [ ] CLI command reference with examples
- [ ] Configuration options documented
- [ ] Debugging workflow guide complete
- [ ] Privacy policy documented
- [ ] Troubleshooting guide complete
- [ ] Retrofitting strategy documented

### Operational Readiness
- [ ] Examples working on fresh installations
- [ ] Default configuration works out-of-box
- [ ] Error messages clear and actionable
- [ ] Performance acceptable:
  - [ ] Tracing overhead < 5%
  - [ ] Log files rotate at 100MB
  - [ ] Old logs cleaned after 30 days
- [ ] Log rotation tested under load
- [ ] Dashboard updates in real-time

### Known Issues & Handoff
- [ ] Known issues documented in KNOWN_ISSUES.md
- [ ] Performance baseline data recorded
- [ ] Phase 5 team briefed on observability capabilities
- [ ] Phase 5 team knows how to access traces and metrics

### Phase 4 Handoff Artifacts

**Required Deliverables:**
1. **Phase 4 Summary Document** (`docs/phase4-summary.md`)
   - Features delivered
   - Retrofitting completed
   - Performance impact measured
   - Lessons learned

2. **Known Issues List** (`docs/phase4-known-issues.md`)
   - Non-critical bugs
   - Limitations
   - Future improvements

3. **Performance Impact Report** (`docs/phase4-performance.md`)
   - Tracing overhead measured
   - Memory usage impact
   - Log file growth rates
   - Before/after comparisons

4. **Instrumentation Retrofit Report** (`docs/phase4-retrofit-report.md`)
   - Components instrumented
   - Changes made to Phase 0-3 code
   - Test results showing no regressions
   - Performance impact per component

5. **Observability Operations Guide** (`docs/phase4-ops-guide.md`)
   - How to use CLI tools
   - How to debug with traces
   - How to read dashboard
   - Common debugging scenarios

**Optional:**
- Demo video showing trace visualization
- Example traces from real usage
- Dashboard screenshots

---

## Risk Management

### Technical Risks

1. **Tracing Overhead Too High**
   - **Impact:** Slows down agent operations  
   - **Likelihood:** Medium  
   - **Mitigation:**
     - Use batch span processor (async writes)
     - Make file I/O non-blocking
     - Add performance tests to catch regressions
     - Allow disabling tracing in config

2. **Breaking Changes During Retrofitting**
   - **Impact:** Phase 0-3 functionality broken  
   - **Likelihood:** Medium  
   - **Mitigation:**
     - Use decorator pattern (no modification to original classes)
     - Test each component individually
     - Run full Phase 0-3 test suites after each change
     - Rollback plan ready

3. **Large Log Files**
   - **Impact:** Disk space exhaustion  
   - **Likelihood:** High  
   - **Mitigation:**
     - Implement log rotation (PBI-4.7)
     - Compress old logs with gzip
     - Set reasonable defaults (100MB, 30 days)

4. **Sensitive Data Leaks**
   - **Impact:** Privacy violation  
   - **Likelihood:** Medium  
   - **Mitigation:**
     - Implement automatic redaction (PBI-4.3)
     - Test redaction thoroughly
     - Make redaction on by default

5. **Complex CLI Tool Implementation**
   - **Impact:** Delays delivery  
   - **Likelihood:** Low  
   - **Mitigation:**
     - Start with simple implementations
     - Iterate based on real usage

---

## Timeline

### Week 1 (Days 1-5)
- **Mon:** PBI-4.1 Core OpenTelemetry Enhancement
- **Tue:** PBI-4.2 Retrofitting Plan (Task 4.2.0)
- **Wed:** PBI-4.2 Instrument Tool Executor + Model Client (Phase 0)
- **Thu:** PBI-4.2 Instrument Plugin Manager + MCP Client (Phase 1)
- **Fri:** PBI-4.2 Instrument Sub-Agent Manager (Phase 2) + Memory (Phase 3)

### Week 2 (Days 6-10)
- **Mon:** PBI-4.2 Update Composition Root + Test Retrofits
- **Tue:** PBI-4.3 Structured Logging
- **Wed:** PBI-4.4 Metrics Collection
- **Thu:** PBI-4.5 CLI Trace Tools (list, show, search)
- **Fri:** PBI-4.5 CLI Trace Tools (errors, export, tail)

### Week 3 (Days 11-15)
- **Mon-Tue:** PBI-4.6 Performance Dashboard
- **Wed:** PBI-4.7 Log Rotation
- **Thu:** PBI-4.8 Integration & Polish (Part 1)
- **Fri:** PBI-4.8 Integration & Polish (Part 2), Final Testing

**Buffer:** 2-3 days for polish, bug fixes, documentation

---

## Definition of Done

A PBI is considered complete when:
- ✅ All tasks implemented and working
- ✅ Unit tests written and passing (>80% coverage)
- ✅ Integration tests passing
- ✅ **Retrofitted components don't break Phase 0-3 tests**
- ✅ Code reviewed
- ✅ Documentation updated
- ✅ No critical bugs
- ✅ Merged to main branch

Phase 4 is complete when:
- ✅ All PBIs complete
- ✅ E2E observability test passes
- ✅ Performance tests show <5% overhead
- ✅ **All Phase 0-3 test suites still pass**
- ✅ CLI tools functional and documented
- ✅ Dashboard working
- ✅ Logs rotating correctly
- ✅ Retrofit report completed
- ✅ Documentation complete
- ✅ Ready for Phase 5

---

## Notes & Considerations

### Why Decorator Pattern for Instrumentation?
- Avoids modifying Phase 0-3 code directly
- Easy to enable/disable instrumentation
- Clear separation of concerns
- Easier to test in isolation
- Reduces risk of breaking changes

### Performance Budget
- Total overhead target: < 5%
- Per-operation overhead: < 2%
- File I/O should be async and batched
- Metrics collection should be lightweight

### Privacy-First Approach
- Redaction on by default
- Opt-out, not opt-in
- Clear documentation of what's logged
- User control over telemetry

---

## Future Enhancements (Post-Phase 4)

- **Remote tracing backend:** Send traces to Jaeger/Zipkin
- **Alerting:** Alert on error patterns
- **Trace analysis:** ML-based anomaly detection
- **Flamegraphs:** Visualize performance bottlenecks
- **Custom metrics:** User-defined metrics
- **Real-time alerting:** Slack/email notifications

---

**Status:** ✅ Ready for implementation  
**Next Step:** Begin PBI-4.1 (Audit Phase 0 Tracer, then enhance)  
**Estimated Completion:** March 20-27, 2026 (2-3 weeks from Feb 20)  
**Phase 5 Readiness:** Phase 5 can begin when completion checklist is satisfied  
**Critical Dependency:** Phase 0 must have implemented basic OpenTelemetry tracer
