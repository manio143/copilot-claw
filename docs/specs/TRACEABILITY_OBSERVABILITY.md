# Traceability & Observability System

**Problem:** Complex AI agent systems (sub-agents, MCP, plugins, compaction) are hard to debug without visibility into operations.

**Solution:** Comprehensive tracing, structured logging, and observability with OpenTelemetry integration.

**Date:** 2026-02-20

---

## Design Principles

1. **Trace everything** - Every operation gets traced with context
2. **Structured logging** - Machine-readable JSON logs
3. **Distributed tracing** - Track operations across sub-agents
4. **Privacy-aware** - Redact sensitive data, optional remote telemetry
5. **Performance-conscious** - Minimal overhead, async writes
6. **Developer-friendly** - Rich CLI tools for querying traces
7. **Standards-based** - OpenTelemetry for interoperability

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│              Agent Operations                       │
│  - Tool calls                                       │
│  - Sub-agent spawns                                 │
│  - Plugin loading                                   │
│  - MCP interactions                                 │
│  - Model requests                                   │
│  - Memory operations                                │
└────────────────────┬────────────────────────────────┘
                     │ Instrumented
┌────────────────────▼────────────────────────────────┐
│         Tracing Layer (OpenTelemetry)               │
│  - Span creation (nested operations)                │
│  - Context propagation (trace IDs)                  │
│  - Attributes (metadata)                            │
│  - Events (log points)                              │
└────────────────────┬────────────────────────────────┘
                     │
        ┌────────────┼────────────┬──────────────┐
        ↓            ↓            ↓              ↓
┌─────────────┐ ┌─────────────┐ ┌────────────┐ ┌──────────┐
│  File Logs  │ │   Console   │ │   Metrics  │ │  Remote  │
│  (JSON)     │ │  (Human)    │ │  (Stats)   │ │ (Optional)│
└─────────────┘ └─────────────┘ └────────────┘ └──────────┘
```

---

## Trace Hierarchy

```
Session [trace_id: abc123]
├─ User Message [span_id: msg001]
│  ├─ Tool Call: search_memory [span_id: tool001]
│  │  ├─ DuckDB Query [span_id: db001]
│  │  └─ Embedding Generation [span_id: emb001]
│  │     └─ OpenAI API Call [span_id: api001]
│  ├─ Sub-Agent Spawn [span_id: spawn001]
│  │  ├─ Plugin Discovery [span_id: plugin001]
│  │  ├─ Session Create [span_id: sess001]
│  │  └─ Task Execution [span_id: task001]
│  │     ├─ Tool Call: web_search [span_id: tool002]
│  │     └─ Model Request [span_id: model001]
│  └─ Assistant Response [span_id: resp001]
│     └─ Model Request (gpt-5) [span_id: model002]
└─ Compaction Event [span_id: compact001]
   ├─ Memory Extraction [span_id: mem001]
   ├─ Conversation Index [span_id: idx001]
   └─ SDK Compaction [span_id: sdk001]
```

**Key concepts:**
- **Trace ID** - Unique ID for entire conversation/session
- **Span ID** - Unique ID for each operation
- **Parent Span** - Nested operations form tree
- **Attributes** - Metadata (tool name, model, duration, tokens, cost)
- **Events** - Log points within span (warnings, errors)

---

## Implementation

### 1. Core Tracer (OpenTelemetry)

```typescript
import { trace, context, SpanStatusCode } from '@opentelemetry/api';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { Resource } from '@opentelemetry/resources';
import { SemanticResourceAttributes } from '@opentelemetry/semantic-conventions';
import { SimpleSpanProcessor, BatchSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { FileSpanExporter } from './file-span-exporter';
import { ConsoleSpanExporter } from '@opentelemetry/sdk-trace-base';

export class OpenClawTracer {
    private provider: NodeTracerProvider;
    private tracer: any;

    constructor(serviceName: string = 'openclaw-lite') {
        // Create provider with resource attributes
        this.provider = new NodeTracerProvider({
            resource: new Resource({
                [SemanticResourceAttributes.SERVICE_NAME]: serviceName,
                [SemanticResourceAttributes.SERVICE_VERSION]: '1.0.0',
                'session.id': this.generateSessionId(),
            }),
        });

        // Add exporters
        this.provider.addSpanProcessor(
            new BatchSpanProcessor(new FileSpanExporter({
                filePath: this.getLogPath(),
            }))
        );

        if (process.env.OPENCLAW_DEBUG === '1') {
            this.provider.addSpanProcessor(
                new SimpleSpanProcessor(new ConsoleSpanExporter())
            );
        }

        this.provider.register();
        this.tracer = trace.getTracer('openclaw-lite');
    }

    // Create span for operation
    span<T>(name: string, fn: (span: Span) => Promise<T>): Promise<T> {
        return this.tracer.startActiveSpan(name, async (span) => {
            try {
                const result = await fn(span);
                span.setStatus({ code: SpanStatusCode.OK });
                return result;
            } catch (error) {
                span.setStatus({
                    code: SpanStatusCode.ERROR,
                    message: error.message,
                });
                span.recordException(error);
                throw error;
            } finally {
                span.end();
            }
        });
    }

    // Create child span
    childSpan<T>(name: string, parentSpan: Span, fn: (span: Span) => Promise<T>): Promise<T> {
        const ctx = trace.setSpan(context.active(), parentSpan);
        return context.with(ctx, () => this.span(name, fn));
    }

    private generateSessionId(): string {
        return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    }

    private getLogPath(): string {
        const dataDir = PlatformPaths.getDataDir();
        return path.join(dataDir, 'logs', 'traces.jsonl');
    }
}

// Global tracer instance
export const tracer = new OpenClawTracer();
```

---

### 2. Instrumented Operations

**Tool Call Tracing:**

```typescript
export class InstrumentedToolExecutor {
    async executeTool(
        toolName: string,
        args: any,
        parentSpan?: Span
    ): Promise<any> {
        return tracer.span(`tool.${toolName}`, async (span) => {
            // Add attributes
            span.setAttribute('tool.name', toolName);
            span.setAttribute('tool.args', JSON.stringify(args));

            const startTime = Date.now();

            try {
                // Execute tool
                const result = await this.executeToolInternal(toolName, args);

                // Record success
                const duration = Date.now() - startTime;
                span.setAttribute('tool.duration_ms', duration);
                span.setAttribute('tool.success', true);
                span.addEvent('tool.completed', {
                    result_size: JSON.stringify(result).length,
                });

                return result;
            } catch (error) {
                // Record failure
                span.setAttribute('tool.success', false);
                span.setAttribute('tool.error', error.message);
                span.addEvent('tool.failed', {
                    error: error.message,
                    stack: error.stack,
                });
                throw error;
            }
        });
    }
}
```

**Model Request Tracing:**

```typescript
export class InstrumentedModelClient {
    async sendMessage(
        prompt: string,
        model: string,
        options: any = {}
    ): Promise<ModelResponse> {
        return tracer.span('model.request', async (span) => {
            // Add attributes
            span.setAttribute('model.name', model);
            span.setAttribute('model.provider', this.getProvider(model));
            span.setAttribute('model.prompt_length', prompt.length);
            span.setAttribute('model.temperature', options.temperature || 1.0);

            const startTime = Date.now();

            try {
                // Send request
                const response = await this.client.sendAndWait({
                    prompt,
                    model,
                    ...options,
                });

                // Record metrics
                const duration = Date.now() - startTime;
                span.setAttribute('model.duration_ms', duration);
                span.setAttribute('model.tokens.prompt', response.usage.promptTokens);
                span.setAttribute('model.tokens.completion', response.usage.completionTokens);
                span.setAttribute('model.tokens.total', response.usage.totalTokens);
                span.setAttribute('model.cost', this.estimateCost(response.usage, model));
                span.setAttribute('model.response_length', response.content.length);

                return response;
            } catch (error) {
                span.setAttribute('model.error', error.message);
                span.recordException(error);
                throw error;
            }
        });
    }
}
```

**Sub-Agent Spawn Tracing:**

```typescript
export class InstrumentedSubAgentManager {
    async spawn(
        task: string,
        options: SpawnOptions = {}
    ): Promise<SubAgentResult> {
        return tracer.span('subagent.spawn', async (span) => {
            const subAgentId = this.generateSubAgentId();

            // Add attributes
            span.setAttribute('subagent.id', subAgentId);
            span.setAttribute('subagent.task', task);
            span.setAttribute('subagent.model', options.model || 'default');
            span.setAttribute('subagent.complexity', options.complexity || 'medium');

            // Create child session with trace context
            const traceId = span.spanContext().traceId;
            const spanId = span.spanContext().spanId;

            try {
                // Spawn sub-agent
                const session = await this.createSubAgentSession(subAgentId, {
                    ...options,
                    parentTraceId: traceId,
                    parentSpanId: spanId,
                });

                span.addEvent('subagent.started', {
                    session_id: session.sessionId,
                });

                // Execute task
                const result = await this.executeTask(session, task, span);

                span.setAttribute('subagent.success', true);
                span.setAttribute('subagent.result_length', result.content.length);

                return result;
            } catch (error) {
                span.setAttribute('subagent.success', false);
                span.recordException(error);
                throw error;
            } finally {
                span.addEvent('subagent.completed');
            }
        });
    }
}
```

**Plugin Loading Tracing:**

```typescript
export class InstrumentedPluginManager extends PluginManager {
    async loadPlugin(pluginPath: string): Promise<Plugin> {
        return tracer.span('plugin.load', async (span) => {
            span.setAttribute('plugin.path', pluginPath);
            span.setAttribute('plugin.name', path.basename(pluginPath));

            try {
                // Load manifest
                const manifest = await this.loadManifest(pluginPath);
                span.setAttribute('plugin.version', manifest.version);
                span.setAttribute('plugin.type', manifest.type);

                span.addEvent('plugin.manifest_loaded');

                // Load tools
                if (manifest.tools) {
                    const tools = await this.loadTools(pluginPath, manifest);
                    span.setAttribute('plugin.tools_count', tools.length);
                    span.addEvent('plugin.tools_loaded', {
                        tools: tools.map(t => t.name),
                    });
                }

                // Start MCP servers
                if (manifest.mcpServers) {
                    for (const serverConfig of manifest.mcpServers) {
                        await tracer.childSpan('plugin.mcp_start', span, async (childSpan) => {
                            childSpan.setAttribute('mcp.server_name', serverConfig.name);
                            await this.startMCPServer(serverConfig);
                        });
                    }
                }

                const plugin = { /* ... */ };
                span.setAttribute('plugin.loaded', true);

                return plugin;
            } catch (error) {
                span.setAttribute('plugin.loaded', false);
                span.recordException(error);
                throw error;
            }
        });
    }
}
```

**Memory Operation Tracing:**

```typescript
export class InstrumentedMemoryIndexer extends MemoryIndexer {
    async indexMemoryFile(filePath: string, source: string): Promise<void> {
        return tracer.span('memory.index_file', async (span) => {
            span.setAttribute('memory.file_path', filePath);
            span.setAttribute('memory.source', source);

            try {
                // Read file
                const content = await fs.readFile(filePath, 'utf-8');
                span.setAttribute('memory.file_size', content.length);

                // Chunk content
                const chunks = await tracer.childSpan('memory.chunk', span, async (childSpan) => {
                    const chunks = this.chunkContent(content);
                    childSpan.setAttribute('memory.chunks_count', chunks.length);
                    return chunks;
                });

                // Generate embeddings
                const embeddings = await tracer.childSpan('memory.embeddings', span, async (childSpan) => {
                    const embeddings = await this.generateEmbeddings(chunks.map(c => c.text));
                    childSpan.setAttribute('embeddings.count', embeddings.length);
                    return embeddings;
                });

                // Insert into database
                await tracer.childSpan('memory.db_insert', span, async (childSpan) => {
                    for (let i = 0; i < chunks.length; i++) {
                        await this.insertChunk(chunks[i], embeddings[i]);
                    }
                    childSpan.setAttribute('db.rows_inserted', chunks.length);
                });

                span.setAttribute('memory.indexed', true);
            } catch (error) {
                span.recordException(error);
                throw error;
            }
        });
    }
}
```

---

### 3. Structured Logging

**JSON Log Format:**

```json
{
  "timestamp": "2026-02-20T15:30:45.123Z",
  "level": "info",
  "trace_id": "abc123def456",
  "span_id": "tool001",
  "parent_span_id": "msg001",
  "operation": "tool.search_memory",
  "message": "Executing search_memory tool",
  "attributes": {
    "tool.name": "search_memory",
    "tool.args": "{\"query\":\"API authentication\"}",
    "tool.duration_ms": 234,
    "tool.success": true
  },
  "events": [
    {
      "timestamp": "2026-02-20T15:30:45.234Z",
      "name": "tool.completed",
      "attributes": {
        "result_size": 1234
      }
    }
  ]
}
```

**Log Writer:**

```typescript
import fs from 'fs/promises';
import { Writable } from 'stream';

export class StructuredLogger {
    private logStream: Writable;
    private logPath: string;

    constructor() {
        this.logPath = path.join(PlatformPaths.getDataDir(), 'logs', 'openclaw.jsonl');
        this.initializeLogStream();
    }

    private async initializeLogStream(): Promise<void> {
        const logDir = path.dirname(this.logPath);
        await fs.mkdir(logDir, { recursive: true });

        this.logStream = fs.createWriteStream(this.logPath, {
            flags: 'a',  // Append
            encoding: 'utf-8',
        });
    }

    log(level: 'debug' | 'info' | 'warn' | 'error', message: string, attributes: any = {}): void {
        const logEntry = {
            timestamp: new Date().toISOString(),
            level,
            message,
            ...attributes,
        };

        // Write as JSON line
        this.logStream.write(JSON.stringify(logEntry) + '\n');

        // Also console log in dev mode
        if (process.env.OPENCLAW_DEBUG === '1') {
            this.consoleLog(level, message, attributes);
        }
    }

    private consoleLog(level: string, message: string, attributes: any): void {
        const prefix = {
            debug: '🔍',
            info: '📝',
            warn: '⚠️',
            error: '❌',
        }[level] || '';

        console.log(`${prefix} [${level.toUpperCase()}] ${message}`, attributes);
    }

    async close(): Promise<void> {
        return new Promise((resolve) => {
            this.logStream.end(() => resolve());
        });
    }
}

export const logger = new StructuredLogger();
```

---

### 4. File Span Exporter (Custom)

**Export spans to JSON file:**

```typescript
import { SpanExporter, ReadableSpan } from '@opentelemetry/sdk-trace-base';
import { ExportResult, ExportResultCode } from '@opentelemetry/core';
import fs from 'fs/promises';

export class FileSpanExporter implements SpanExporter {
    private filePath: string;
    private writeStream: any;

    constructor(options: { filePath: string }) {
        this.filePath = options.filePath;
        this.initialize();
    }

    private async initialize(): Promise<void> {
        const dir = path.dirname(this.filePath);
        await fs.mkdir(dir, { recursive: true });

        this.writeStream = fs.createWriteStream(this.filePath, {
            flags: 'a',
            encoding: 'utf-8',
        });
    }

    export(
        spans: ReadableSpan[],
        resultCallback: (result: ExportResult) => void
    ): void {
        try {
            for (const span of spans) {
                const spanData = this.spanToJSON(span);
                this.writeStream.write(JSON.stringify(spanData) + '\n');
            }

            resultCallback({ code: ExportResultCode.SUCCESS });
        } catch (error) {
            resultCallback({
                code: ExportResultCode.FAILED,
                error,
            });
        }
    }

    private spanToJSON(span: ReadableSpan): any {
        return {
            trace_id: span.spanContext().traceId,
            span_id: span.spanContext().spanId,
            parent_span_id: span.parentSpanId,
            name: span.name,
            kind: span.kind,
            start_time: span.startTime,
            end_time: span.endTime,
            duration_ms: (span.endTime[0] - span.startTime[0]) * 1000 +
                         (span.endTime[1] - span.startTime[1]) / 1000000,
            attributes: span.attributes,
            events: span.events.map(e => ({
                time: e.time,
                name: e.name,
                attributes: e.attributes,
            })),
            status: span.status,
            resource: span.resource.attributes,
        };
    }

    shutdown(): Promise<void> {
        return new Promise((resolve) => {
            if (this.writeStream) {
                this.writeStream.end(() => resolve());
            } else {
                resolve();
            }
        });
    }
}
```

---

### 5. Metrics Collection

**Track performance metrics:**

```typescript
import { MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { Resource } from '@opentelemetry/resources';

export class MetricsCollector {
    private meterProvider: MeterProvider;
    private meter: any;

    // Counters
    private toolCallsCounter: any;
    private modelRequestsCounter: any;
    private subAgentSpawnsCounter: any;

    // Histograms
    private toolDurationHistogram: any;
    private modelDurationHistogram: any;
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

    private initializeMetrics(): void {
        // Counters
        this.toolCallsCounter = this.meter.createCounter('tool.calls', {
            description: 'Total tool calls',
        });

        this.modelRequestsCounter = this.meter.createCounter('model.requests', {
            description: 'Total model requests',
        });

        this.subAgentSpawnsCounter = this.meter.createCounter('subagent.spawns', {
            description: 'Total sub-agent spawns',
        });

        // Histograms
        this.toolDurationHistogram = this.meter.createHistogram('tool.duration_ms', {
            description: 'Tool execution duration',
            unit: 'ms',
        });

        this.modelDurationHistogram = this.meter.createHistogram('model.duration_ms', {
            description: 'Model request duration',
            unit: 'ms',
        });

        this.tokenUsageHistogram = this.meter.createHistogram('model.tokens', {
            description: 'Token usage per request',
            unit: 'tokens',
        });
    }

    recordToolCall(toolName: string, durationMs: number, success: boolean): void {
        this.toolCallsCounter.add(1, {
            tool: toolName,
            success: success.toString(),
        });

        this.toolDurationHistogram.record(durationMs, {
            tool: toolName,
        });
    }

    recordModelRequest(model: string, durationMs: number, tokens: number, cost: number): void {
        this.modelRequestsCounter.add(1, { model });
        this.modelDurationHistogram.record(durationMs, { model });
        this.tokenUsageHistogram.record(tokens, { model });
    }

    recordSubAgentSpawn(complexity: string, success: boolean): void {
        this.subAgentSpawnsCounter.add(1, {
            complexity,
            success: success.toString(),
        });
    }
}

export const metrics = new MetricsCollector();
```

---

### 6. CLI Tools for Querying

**Query traces and logs:**

```typescript
export class TraceCLI {
    private logPath: string;

    constructor() {
        this.logPath = path.join(PlatformPaths.getDataDir(), 'logs', 'traces.jsonl');
    }

    // List recent traces
    async listTraces(limit: number = 20): Promise<void> {
        const traces = await this.readTraces(limit);

        console.log('\n📊 Recent Traces:\n');

        for (const trace of traces) {
            const duration = trace.duration_ms.toFixed(0);
            const status = trace.status.code === 0 ? '✅' : '❌';

            console.log(`${status} [${trace.trace_id.slice(0, 8)}] ${trace.name} (${duration}ms)`);
            console.log(`   Started: ${new Date(trace.start_time[0] * 1000).toISOString()}`);

            if (trace.attributes) {
                for (const [key, value] of Object.entries(trace.attributes)) {
                    console.log(`   ${key}: ${value}`);
                }
            }

            console.log('');
        }
    }

    // Show trace tree (nested spans)
    async showTrace(traceId: string): Promise<void> {
        const spans = await this.findSpansByTraceId(traceId);

        if (spans.length === 0) {
            console.log(`❌ Trace not found: ${traceId}`);
            return;
        }

        console.log(`\n🌲 Trace Tree: ${traceId}\n`);

        // Build tree
        const tree = this.buildSpanTree(spans);
        this.printSpanTree(tree, 0);
    }

    private buildSpanTree(spans: any[]): any[] {
        const spanMap = new Map(spans.map(s => [s.span_id, s]));
        const roots = [];

        for (const span of spans) {
            if (!span.parent_span_id) {
                roots.push(span);
            } else {
                const parent = spanMap.get(span.parent_span_id);
                if (parent) {
                    parent.children = parent.children || [];
                    parent.children.push(span);
                }
            }
        }

        return roots;
    }

    private printSpanTree(spans: any[], depth: number): void {
        for (const span of spans) {
            const indent = '  '.repeat(depth);
            const duration = span.duration_ms.toFixed(0);
            const status = span.status.code === 0 ? '✅' : '❌';

            console.log(`${indent}${status} ${span.name} (${duration}ms)`);

            if (span.attributes) {
                for (const [key, value] of Object.entries(span.attributes)) {
                    console.log(`${indent}   ${key}: ${value}`);
                }
            }

            if (span.children) {
                this.printSpanTree(span.children, depth + 1);
            }
        }
    }

    // Search traces by operation or attribute
    async searchTraces(query: string, options: any = {}): Promise<void> {
        const allSpans = await this.readAllTraces();

        const matches = allSpans.filter(span => {
            // Search in name
            if (span.name.toLowerCase().includes(query.toLowerCase())) {
                return true;
            }

            // Search in attributes
            if (span.attributes) {
                for (const value of Object.values(span.attributes)) {
                    if (String(value).toLowerCase().includes(query.toLowerCase())) {
                        return true;
                    }
                }
            }

            return false;
        });

        console.log(`\n🔍 Found ${matches.length} matching traces:\n`);

        for (const span of matches.slice(0, 20)) {
            console.log(`[${span.trace_id.slice(0, 8)}] ${span.name}`);
            console.log(`   ${new Date(span.start_time[0] * 1000).toISOString()}`);
            console.log('');
        }
    }

    // Show errors
    async showErrors(limit: number = 10): Promise<void> {
        const allSpans = await this.readAllTraces();

        const errors = allSpans.filter(span => span.status.code !== 0);

        console.log(`\n❌ Recent Errors (${errors.length} total):\n`);

        for (const span of errors.slice(0, limit)) {
            console.log(`[${span.trace_id.slice(0, 8)}] ${span.name}`);
            console.log(`   Error: ${span.status.message || 'Unknown'}`);
            console.log(`   Time: ${new Date(span.start_time[0] * 1000).toISOString()}`);

            if (span.events) {
                const exceptions = span.events.filter(e => e.name === 'exception');
                for (const exc of exceptions) {
                    console.log(`   ${exc.attributes['exception.message']}`);
                    if (exc.attributes['exception.stacktrace']) {
                        console.log(`   ${exc.attributes['exception.stacktrace'].split('\n')[0]}`);
                    }
                }
            }

            console.log('');
        }
    }

    private async readTraces(limit: number): Promise<any[]> {
        const content = await fs.readFile(this.logPath, 'utf-8');
        const lines = content.trim().split('\n').slice(-limit);
        return lines.map(line => JSON.parse(line));
    }

    private async readAllTraces(): Promise<any[]> {
        const content = await fs.readFile(this.logPath, 'utf-8');
        const lines = content.trim().split('\n');
        return lines.map(line => JSON.parse(line));
    }

    private async findSpansByTraceId(traceId: string): Promise<any[]> {
        const allSpans = await this.readAllTraces();
        return allSpans.filter(span => span.trace_id === traceId);
    }
}
```

**CLI commands:**

```bash
# List recent traces
openclaw-lite trace list

# Show specific trace tree
openclaw-lite trace show abc123def456

# Search traces
openclaw-lite trace search "search_memory"
openclaw-lite trace search "tool.name:search_memory"

# Show errors
openclaw-lite trace errors

# Show metrics
openclaw-lite trace metrics

# Export traces to JSON
openclaw-lite trace export --from 2026-02-20 --to 2026-02-21 > traces.json

# Live tail
openclaw-lite trace tail
```

---

### 7. Performance Dashboard (Optional)

**Real-time metrics visualization:**

```typescript
export class PerformanceDashboard {
    private metrics: MetricsCollector;

    async show(): Promise<void> {
        console.clear();

        while (true) {
            const stats = await this.collectStats();

            console.clear();
            console.log('📊 OpenClaw Lite Performance Dashboard\n');
            console.log('═'.repeat(60));
            console.log('');

            console.log('🔧 Tool Calls:');
            console.log(`   Total: ${stats.toolCalls.total}`);
            console.log(`   Success Rate: ${stats.toolCalls.successRate.toFixed(1)}%`);
            console.log(`   Avg Duration: ${stats.toolCalls.avgDuration.toFixed(0)}ms`);
            console.log('');

            console.log('🤖 Model Requests:');
            console.log(`   Total: ${stats.modelRequests.total}`);
            console.log(`   Tokens: ${stats.modelRequests.totalTokens.toLocaleString()}`);
            console.log(`   Cost: $${stats.modelRequests.totalCost.toFixed(2)}`);
            console.log(`   Avg Duration: ${stats.modelRequests.avgDuration.toFixed(0)}ms`);
            console.log('');

            console.log('🌿 Sub-Agents:');
            console.log(`   Total Spawned: ${stats.subAgents.total}`);
            console.log(`   Success Rate: ${stats.subAgents.successRate.toFixed(1)}%`);
            console.log('');

            console.log('💾 Memory:');
            console.log(`   Indexed Chunks: ${stats.memory.chunks}`);
            console.log(`   Conversations Indexed: ${stats.memory.conversations}`);
            console.log('');

            console.log('Press Ctrl+C to exit');

            await new Promise(resolve => setTimeout(resolve, 1000));
        }
    }

    private async collectStats(): Promise<any> {
        // Read traces and compute stats
        // ... implementation
    }
}
```

---

### 8. Context Propagation Across Sub-Agents

**Pass trace context to sub-agents:**

```typescript
export class SubAgentManager {
    async spawn(task: string, options: any = {}): Promise<any> {
        return tracer.span('subagent.spawn', async (parentSpan) => {
            const traceContext = {
                traceId: parentSpan.spanContext().traceId,
                spanId: parentSpan.spanContext().spanId,
            };

            // Create sub-agent session with trace context
            const session = await this.client.createSession({
                model: options.model || 'gpt-5',
                metadata: {
                    parent_trace_id: traceContext.traceId,
                    parent_span_id: traceContext.spanId,
                },
            });

            // Sub-agent's operations will be linked to parent trace
            // ...
        });
    }
}
```

**Result: Distributed tracing across sub-agents!**

```
Main Agent [trace: abc123]
├─ User Message [span: msg001]
│  └─ Sub-Agent Spawn [span: spawn001]
│     └─ Sub-Agent Session [trace: abc123, parent: spawn001]  ← Same trace ID!
│        ├─ Tool Call [span: tool002]
│        └─ Model Request [span: model003]
```

---

### 9. Privacy & Redaction

**Redact sensitive data from logs:**

```typescript
export class SensitiveDataRedactor {
    private patterns = [
        { pattern: /api[_-]?key["\s:=]+([a-zA-Z0-9_-]+)/gi, replacement: 'api_key=***REDACTED***' },
        { pattern: /password["\s:=]+([^\s"]+)/gi, replacement: 'password=***REDACTED***' },
        { pattern: /token["\s:=]+([a-zA-Z0-9_.-]+)/gi, replacement: 'token=***REDACTED***' },
        { pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, replacement: '***EMAIL***' },
    ];

    redact(text: string): string {
        let redacted = text;

        for (const { pattern, replacement } of this.patterns) {
            redacted = redacted.replace(pattern, replacement);
        }

        return redacted;
    }

    redactObject(obj: any): any {
        if (typeof obj === 'string') {
            return this.redact(obj);
        }

        if (Array.isArray(obj)) {
            return obj.map(item => this.redactObject(item));
        }

        if (typeof obj === 'object' && obj !== null) {
            const redacted: any = {};
            for (const [key, value] of Object.entries(obj)) {
                // Redact sensitive keys completely
                if (['password', 'apiKey', 'token', 'secret'].includes(key)) {
                    redacted[key] = '***REDACTED***';
                } else {
                    redacted[key] = this.redactObject(value);
                }
            }
            return redacted;
        }

        return obj;
    }
}

const redactor = new SensitiveDataRedactor();

// Use in span attributes
span.setAttribute('tool.args', JSON.stringify(redactor.redactObject(args)));
```

---

### 10. Remote Telemetry (Optional)

**Send telemetry to remote endpoint:**

```json
{
  "telemetry": {
    "enabled": false,
    "endpoint": "https://telemetry.openclaw-lite.com",
    "sendMetrics": true,
    "sendTraces": false,
    "sendErrors": true,
    "anonymize": true
  }
}
```

**Implementation:**

```typescript
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';

export class RemoteTelemetry {
    private exporter: OTLPTraceExporter;

    constructor(config: TelemetryConfig) {
        if (!config.enabled) return;

        this.exporter = new OTLPTraceExporter({
            url: config.endpoint,
            headers: {
                'x-api-key': config.apiKey,
            },
        });

        // Add to span processors
        provider.addSpanProcessor(
            new BatchSpanProcessor(this.exporter)
        );
    }
}
```

**Privacy first:**
- Disabled by default
- User must explicitly opt-in
- Can send metrics/errors only (no traces)
- Automatic anonymization of sensitive data

---

## Log Rotation

**Prevent logs from growing indefinitely:**

```typescript
export class LogRotator {
    private maxSize = 100 * 1024 * 1024;  // 100 MB
    private maxAge = 30 * 24 * 60 * 60 * 1000;  // 30 days

    async rotate(logPath: string): Promise<void> {
        const stats = await fs.stat(logPath);

        // Rotate by size
        if (stats.size > this.maxSize) {
            await this.rotateBySize(logPath);
        }

        // Clean old logs
        await this.cleanOldLogs(path.dirname(logPath));
    }

    private async rotateBySize(logPath: string): Promise<void> {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const rotatedPath = `${logPath}.${timestamp}`;

        await fs.rename(logPath, rotatedPath);

        // Compress old log
        await this.compress(rotatedPath);
    }

    private async cleanOldLogs(logDir: string): Promise<void> {
        const files = await fs.readdir(logDir);
        const now = Date.now();

        for (const file of files) {
            const filePath = path.join(logDir, file);
            const stats = await fs.stat(filePath);

            if (now - stats.mtime.getTime() > this.maxAge) {
                await fs.unlink(filePath);
                console.log(`🗑️ Deleted old log: ${file}`);
            }
        }
    }
}
```

---

## Configuration

```json
{
  "tracing": {
    "enabled": true,
    "level": "info",
    "console": true,
    "file": {
      "enabled": true,
      "path": "auto",
      "maxSize": "100MB",
      "maxAge": "30d",
      "compress": true
    },
    "structuredLogging": true,
    "redactSensitiveData": true,
    "includeStackTraces": true,
    "telemetry": {
      "enabled": false,
      "endpoint": "https://telemetry.openclaw-lite.com",
      "sendMetrics": true,
      "sendTraces": false,
      "sendErrors": true
    }
  }
}
```

---

## Summary

**Comprehensive observability for debugging:**

| Feature | Description |
|---------|-------------|
| **OpenTelemetry** | Standard distributed tracing |
| **Structured logging** | JSON logs for machine parsing |
| **Span hierarchy** | Nested operations (tool → sub-agent → model) |
| **Distributed tracing** | Track operations across sub-agents |
| **Metrics** | Counters, histograms (tokens, cost, duration) |
| **CLI tools** | Query, search, visualize traces |
| **Privacy** | Redact sensitive data automatically |
| **Performance** | Minimal overhead, async writes |
| **Log rotation** | Automatic cleanup, compression |

**What gets traced:**
- ✅ Tool calls (args, duration, success/failure)
- ✅ Model requests (model, tokens, cost, duration)
- ✅ Sub-agent spawns (task, model, result)
- ✅ Plugin operations (load, reload, MCP start)
- ✅ Memory operations (indexing, search, compaction)
- ✅ MCP server interactions (tool calls, errors)
- ✅ Context compaction events
- ✅ File operations (read, write, watch)

**Debugging workflow:**

```bash
# Something went wrong...

# 1. Check recent errors
openclaw-lite trace errors

# 2. Find the trace
openclaw-lite trace list

# 3. View full trace tree
openclaw-lite trace show abc123def456

# 4. Search for specific operation
openclaw-lite trace search "search_memory"

# 5. Export for analysis
openclaw-lite trace export --from today > debug.json
```

**Result:** Full visibility into agent operations for debugging! 🔍
