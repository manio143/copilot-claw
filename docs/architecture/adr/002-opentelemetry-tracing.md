# ADR 002: OpenTelemetry for Distributed Tracing

## Status

**Accepted** (2026-02-20)

## Context

AI agent systems involve complex, multi-step operations (plugin loading, tool execution, MCP calls, sub-agent orchestration). Debugging production issues requires understanding the flow of operations across components.

We need:
- **Observability:** See what the agent is doing
- **Performance analysis:** Identify bottlenecks
- **Error diagnosis:** Track failures across components
- **Production debugging:** Understand issues without logs alone

## Decision

We will use **OpenTelemetry** as our distributed tracing framework.

## Rationale

### Why Tracing?

Traditional logging has limitations:
- **No causality:** Can't see relationships between operations
- **Verbose:** High volume makes debugging hard
- **No timing:** Can't measure operation duration
- **Context loss:** Difficult to correlate across components

Tracing provides:
- **Spans:** Named operations with start/end times
- **Parent-child relationships:** See operation hierarchy
- **Attributes:** Rich context without log spam
- **Events:** Milestone markers within spans

### Why OpenTelemetry?

| Feature | OpenTelemetry | Custom Logging | Jaeger SDK | AWS X-Ray |
|---------|---------------|----------------|------------|-----------|
| **Vendor neutral** | ✅ | ✅ | ❌ | ❌ |
| **Standard API** | ✅ | ❌ | ❌ | ❌ |
| **Auto-instrumentation** | ✅ | ❌ | ✅ | ✅ |
| **Flexible exporters** | ✅ | ❌ | ❌ | ❌ |
| **TypeScript support** | ✅ | ✅ | ✅ | ✅ |
| **Active community** | ✅ | N/A | ✅ | ✅ |
| **Self-hosted option** | ✅ | ✅ | ✅ | ❌ |

**Key advantages:**
1. **Industry standard:** Widely adopted (CNCF project)
2. **Vendor agnostic:** Export to Jaeger, Zipkin, or custom backends
3. **Rich ecosystem:** Libraries for many languages/frameworks
4. **Low overhead:** Designed for production use (<5% overhead)
5. **Future-proof:** Won't lock us into a vendor

### Implementation

```typescript
// Tracer abstraction
interface ITracer {
  span<T>(name: string, fn: (span: ISpan) => Promise<T>): Promise<T>;
  childSpan<T>(name: string, fn: (span: ISpan) => Promise<T>): Promise<T>;
}

// Usage
await tracer.span('plugin.load', async (span) => {
  span.setAttribute('plugin.name', 'weather');
  const plugin = await loadPlugin(path);
  span.setStatus('ok');
  return plugin;
});
```

**Exporter:** File-based JSONL for Phase 1 (easy to parse, no external deps)

## Alternatives Considered

### 1. Traditional Logging Only
```typescript
logger.info('Loading plugin', { pluginName: 'weather' });
// ... complex operations ...
logger.info('Plugin loaded', { pluginName: 'weather' });
```

**Pros:**
- Simple, familiar
- No new dependencies

**Cons:**
- ❌ No causality between log entries
- ❌ No timing information
- ❌ Can't visualize operation flow
- ❌ High log volume

**Rejected:** Insufficient for debugging complex agent workflows.

### 2. Jaeger SDK Directly
```typescript
import { Tracer } from 'jaeger-client';
```

**Pros:**
- Battle-tested
- Good UI for visualization

**Cons:**
- ❌ Vendor lock-in
- ❌ Harder to switch exporters
- ❌ Not the industry standard

**Rejected:** Prefer vendor-neutral standard.

### 3. AWS X-Ray
```typescript
import { AWSXRay } from 'aws-xray-sdk';
```

**Pros:**
- Native AWS integration
- Good visualization

**Cons:**
- ❌ AWS-only
- ❌ Complex setup
- ❌ Doesn't support self-hosting

**Rejected:** Requires AWS, doesn't support local development well.

### 4. Custom Tracing Solution
```typescript
class CustomTracer { /* ... */ }
```

**Pros:**
- Full control
- No dependencies

**Cons:**
- ❌ Reinventing the wheel
- ❌ No ecosystem support
- ❌ Maintenance burden

**Rejected:** Not worth the effort, OpenTelemetry solves this.

## Consequences

### Positive

- ✅ **Rich debugging:** Visualize operation flow in complex scenarios
- ✅ **Performance analysis:** Measure operation durations
- ✅ **Production debugging:** Understand issues without verbose logs
- ✅ **Vendor flexibility:** Can switch exporters without code changes
- ✅ **Industry standard:** Well-documented, community support

### Negative

- ❌ **Learning curve:** Developers must understand tracing concepts
- ❌ **Extra abstraction:** `ITracer` wrapper adds indirection
- ❌ **Small overhead:** ~5% performance impact in production

### Neutral

- ⚠️ **File exporter for Phase 1:** Good for local dev, need better backend later
- ⚠️ **Semantic conventions:** Must follow standards for attribute naming

## Implementation Guidelines

### Span Naming
```typescript
// ✅ Good: Action-based, hierarchical
tracer.span('plugin.load', ...)
tracer.span('mcp.server.connect', ...)
tracer.span('tool.execute', ...)

// ❌ Bad: Vague or too generic
tracer.span('doThing', ...)
tracer.span('process', ...)
```

### Span Attributes
```typescript
// ✅ Good: Semantic conventions
span.setAttribute('plugin.name', 'weather');
span.setAttribute('mcp.server.id', 'filesystem');
span.setAttribute('error.type', 'ValidationError');

// ❌ Bad: Non-standard or PII
span.setAttribute('pluginName', 'weather'); // Use dots
span.setAttribute('user.email', 'user@example.com'); // PII!
```

### Milestone Events
```typescript
// Mark important events within spans
span.addEvent('plugin.manifest.validated', {
  'plugin.version': '1.0.0'
});
```

### Error Handling
```typescript
try {
  // ...
} catch (error) {
  span.setStatus('error', error.message);
  throw error; // Re-throw after recording
}
```

## Performance Targets

- **Overhead:** <5% in production
- **Span creation:** <1ms
- **Attribute recording:** <0.1ms per attribute
- **Export batch:** Every 5 seconds

## Future Enhancements

1. **Jaeger backend** for visualization (Phase 2)
2. **Sampling** for high-volume scenarios
3. **Trace correlation** with logs
4. **Distributed tracing** across sub-agents

## References

- [OpenTelemetry Documentation](https://opentelemetry.io/docs/)
- [Semantic Conventions](https://opentelemetry.io/docs/specs/semconv/)
- [SPAN_ATTRIBUTES.md](../SPAN_ATTRIBUTES.md) (our standards)
- [Tracing Overhead Test](../../tests/performance/tracing-overhead.test.ts)

## Related ADRs

- [ADR 001: Vertical Slice Architecture](./001-vertical-slice-architecture.md)
- [ADR 004: TSyringe for DI](./004-tsyringe-di.md)
