# Tracing Architecture & Configuration

## Overview

OpenClaw Lite uses **OpenTelemetry** for distributed tracing, providing deep observability into agent operations, tool executions, plugin loading, and MCP server interactions.

**Key Features:**
- Distributed tracing with span hierarchies
- 191+ standardized span attributes (see [SPAN_ATTRIBUTES.md](./SPAN_ATTRIBUTES.md))
- File-based JSONL trace export
- Configurable sampling for production performance
- Integration with Jaeger, OTLP, and other OpenTelemetry backends

## Quick Start

### Development Configuration (100% Sampling)

```json
{
  "tracing": {
    "enabled": true,
    "outputDir": "{TRACES_DIR}",
    "serviceName": "openclaw-lite",
    "samplingRate": 1.0
  }
}
```

### Production Configuration (10% Sampling - **Recommended**)

```json
{
  "tracing": {
    "enabled": true,
    "outputDir": "{TRACES_DIR}",
    "serviceName": "openclaw-lite-production",
    "samplingRate": 0.1,
    "exportEndpoint": "http://localhost:4318"
  }
}
```

---

## Configuration Options

### `enabled` (boolean, default: `true`)

Enable or disable tracing globally.

- `true` - Tracing active (respects sampling rate)
- `false` - No traces recorded (zero overhead)

**Example:**
```json
"tracing": {
  "enabled": false
}
```

### `samplingRate` (number, 0.0-1.0, default: `1.0`)

**⚠️ IMPORTANT FOR PRODUCTION:** Sampling rate controls what percentage of traces are recorded.

| Value | Sampling | Use Case | Overhead |
|-------|----------|----------|----------|
| `1.0` | 100% | Development, debugging | ~43% |
| `0.1` | 10% | **Production (recommended)** | ~4-5% |
| `0.05` | 5% | High-load production | ~2-3% |
| `0.01` | 1% | Extreme scale | <1% |
| `0.0` | 0% (off) | Tracing disabled | 0% |

**Why 10% for production?**
- Maintains statistical significance for debugging
- Reduces overhead by ~90% (43% → ~4%)
- Captures representative sample of all operations
- Still provides visibility into errors and performance issues

**Sampling Strategy:**
- **Trace ID-based sampling** - Consistent sampling decision across all spans in a trace
- **Parent-based sampling** - Child spans follow parent's sampling decision
- Ensures complete traces (no partial traces)

**Example:**
```json
"tracing": {
  "samplingRate": 0.1  // 10% sampling
}
```

**Environment Variable Override:**
```bash
export OPENCLAW_TRACING_SAMPLING_RATE=0.1
```

### `outputDir` (string, default: `{TRACES_DIR}`)

Directory for JSONL trace file output.

**Supports template variables:**
- `{CONFIG_DIR}` - `~/.openclaw-lite` (Linux) or `%APPDATA%/openclaw-lite` (Windows)
- `{DATA_DIR}` - `~/.openclaw-lite/data`
- `{TRACES_DIR}` - `~/.openclaw-lite/traces`
- `{HOME}` - User home directory

**Example:**
```json
"tracing": {
  "outputDir": "{DATA_DIR}/traces"
}
```

**Trace File Format:**
- **Filename:** `traces-<timestamp>.jsonl` (e.g., `traces-1708539272000.jsonl`)
- **Format:** JSON Lines (one JSON object per line)
- **Rotation:** New file per process start
- **Viewing:** Use `jq` or import into Jaeger/Zipkin

### `serviceName` (string, default: `"openclaw-lite"`)

Service name for trace attribution. Useful for multi-environment deployments.

**Example:**
```json
"tracing": {
  "serviceName": "openclaw-lite-staging"
}
```

### `exportEndpoint` (string, optional)

**🚧 FUTURE FEATURE:** OpenTelemetry OTLP endpoint for real-time trace export to Jaeger, Zipkin, or other collectors.

**Example:**
```json
"tracing": {
  "exportEndpoint": "http://localhost:4318"
}
```

**Note:** Currently, traces are exported to JSONL files only. OTLP export will be added in a future release.

---

## Performance Considerations

### Tracing Overhead by Sampling Rate

| Sampling Rate | Overhead | Tool Latency (1ms baseline) |
|---------------|----------|----------------------------|
| 100% (1.0) | ~43% | 1.43ms |
| 50% (0.5) | ~22% | 1.22ms |
| 10% (0.1) | ~4-5% | 1.04-1.05ms |
| 5% (0.05) | ~2-3% | 1.02-1.03ms |
| 0% (0.0) | 0% | 1.00ms |

**Measurement methodology:** Microbenchmarks on tool execution (1000 iterations, p50 latency).

### Recommendations

**Development:**
- Use `samplingRate: 1.0` (100% sampling)
- Full trace visibility for debugging
- Overhead acceptable for local development

**Staging:**
- Use `samplingRate: 0.2` (20% sampling)
- Good visibility with reduced overhead
- Representative sample for testing

**Production:**
- Use `samplingRate: 0.1` (10% sampling) ✅ **Recommended**
- Balances observability and performance
- ~4-5% overhead is acceptable for most workloads

**High-Scale Production:**
- Use `samplingRate: 0.05` or lower
- Minimal overhead (<3%)
- Still captures enough data for debugging

### When to Disable Tracing

Disable tracing (`enabled: false`) in:
- **Performance-critical paths** - When every millisecond counts
- **Embedded/resource-constrained environments** - Low CPU/memory
- **Compliance/security requirements** - When trace data must not be recorded

---

## Span Attributes

OpenClaw Lite records **191 standardized span attributes** across all operations.

**See:** [SPAN_ATTRIBUTES.md](./SPAN_ATTRIBUTES.md) for the complete attribute catalog.

**Example Span Attributes:**
- `plugin.id` - Plugin identifier (e.g., `weather@1.0.0`)
- `tool.name` - Tool name (e.g., `get_current_weather`)
- `tool.parameters` - JSON-encoded tool parameters
- `mcp.server.name` - MCP server name
- `session.id` - Agent session identifier
- `error.message` - Error message (if span failed)
- `http.status_code` - HTTP status (for HTTP tools)

---

## Trace File Analysis

### View Traces with `jq`

```bash
# Pretty-print all traces
cat ~/.openclaw-lite/traces/traces-*.jsonl | jq .

# Filter by span name
cat ~/.openclaw-lite/traces/traces-*.jsonl | jq 'select(.name == "plugin.load")'

# Find errors
cat ~/.openclaw-lite/traces/traces-*.jsonl | jq 'select(.status.code == "ERROR")'

# Extract plugin loading times
cat ~/.openclaw-lite/traces/traces-*.jsonl | \
  jq -r 'select(.name == "plugin.load") | "\(.attributes["plugin.id"]): \(.duration)ms"'
```

### Import into Jaeger

```bash
# Convert JSONL to Jaeger JSON format (future feature)
# Coming in Phase 2

# For now, use file-based analysis or export via OTLP endpoint
```

---

## Tracing Limitations

**See:** [TRACING_LIMITATIONS.md](./TRACING_LIMITATIONS.md) for known limitations and workarounds.

**Key Limitations:**
- No automatic context propagation across process boundaries (MCP servers)
- No built-in trace viewer UI (use Jaeger import or `jq`)
- File-based export only (OTLP export coming in Phase 2)

---

## Programmatic Usage

### Creating Spans

```typescript
import { ITracer } from '../core/interfaces/ITracer';
import { Container, Tokens } from '../composition/Container';

const tracer = Container.resolve<ITracer>(Tokens.ITracer);

await tracer.span('my.operation', async (span) => {
  span.setAttribute('operation.type', 'database_query');
  span.setAttribute('query.duration_ms', 42);
  
  const result = await executeQuery();
  
  span.setStatus('ok');
  return result;
});
```

### Nested Spans

```typescript
await tracer.span('parent.operation', async (parentSpan) => {
  parentSpan.setAttribute('parent.id', 'xyz');
  
  // Child spans automatically nest
  const childResult = await tracer.childSpan('child.operation', async (childSpan) => {
    childSpan.setAttribute('child.detail', 'abc');
    return await doWork();
  });
  
  parentSpan.setAttribute('child.result', childResult);
  parentSpan.setStatus('ok');
});
```

### Error Handling

```typescript
await tracer.span('risky.operation', async (span) => {
  try {
    span.setAttribute('input.data', data);
    const result = await riskyOperation(data);
    span.setStatus('ok');
    return result;
  } catch (error) {
    span.setAttribute('error.message', error.message);
    span.setAttribute('error.stack', error.stack);
    span.setStatus('error', error.message);
    throw error; // Span status already set
  }
});
```

---

## Environment Variable Overrides

All tracing configuration can be overridden via environment variables:

```bash
# Disable tracing
export OPENCLAW_TRACING_ENABLED=false

# Set sampling rate (10%)
export OPENCLAW_TRACING_SAMPLING_RATE=0.1

# Custom output directory
export OPENCLAW_TRACING_OUTPUT_DIR=/var/log/openclaw/traces

# Custom service name
export OPENCLAW_TRACING_SERVICE_NAME=openclaw-production-us-east
```

---

## Best Practices

### ✅ Do

- **Use 10% sampling in production** - Balances observability and performance
- **Set descriptive service names** - Helps identify traces in multi-environment setups
- **Capture key attributes** - `plugin.id`, `tool.name`, `session.id`, etc.
- **Set span status explicitly** - `span.setStatus('ok')` or `span.setStatus('error', msg)`
- **Monitor trace file disk usage** - Rotate or clean up old traces periodically

### ❌ Don't

- **Don't use 100% sampling in production** - 43% overhead will degrade performance
- **Don't log sensitive data in span attributes** - Passwords, tokens, PII
- **Don't create spans in tight loops** - High-frequency operations should be sampled or aggregated
- **Don't forget to shutdown tracer** - `await tracer.shutdown()` ensures pending spans are flushed

---

## Troubleshooting

### Issue: High CPU/memory usage

**Symptom:** High CPU/memory usage in production

**Solution:**
1. Reduce sampling rate: `"samplingRate": 0.1` (or lower)
2. Disable tracing temporarily: `"enabled": false`
3. Check trace file disk usage (rotation/cleanup)

### Issue: No traces recorded

**Symptom:** Trace file empty or not created

**Diagnosis:**
```bash
# Check if tracing is enabled
jq '.tracing.enabled' ~/.openclaw-lite/config.json

# Check sampling rate (0.0 = disabled)
jq '.tracing.samplingRate' ~/.openclaw-lite/config.json

# Check trace file location
jq '.tracing.outputDir' ~/.openclaw-lite/config.json
```

**Solution:**
1. Ensure `enabled: true`
2. Ensure `samplingRate > 0`
3. Check trace file directory permissions

### Issue: Trace overhead still high with 10% sampling

**Symptom:** Latency still elevated even with 10% sampling

**Diagnosis:**
- Check if file I/O is slow (network-mounted trace directory?)
- Profile CPU usage to identify bottlenecks

**Solution:**
1. Move `outputDir` to local SSD (not network mount)
2. Reduce sampling rate further: `0.05` or `0.01`
3. Disable tracing temporarily for profiling

---

## Related Documentation

- [SPAN_ATTRIBUTES.md](./SPAN_ATTRIBUTES.md) - Complete catalog of 191+ span attributes
- [TRACING_LIMITATIONS.md](./TRACING_LIMITATIONS.md) - Known limitations and workarounds
- [ADR 002: OpenTelemetry Tracing](./adr/002-opentelemetry-tracing.md) - Architecture decision record
- [ERROR_CODES.md](../specs/ERROR_CODES.md) - Error codes and resolution steps
- [LOGGING_GUIDELINES.md](../specs/LOGGING_GUIDELINES.md) - Structured logging best practices

---

## Future Enhancements

**Phase 2 (Planned):**
- OTLP export to Jaeger/Zipkin/OpenTelemetry Collector
- Trace viewer UI (built-in web interface)
- Automatic trace correlation with logs (trace_id in log entries)
- Adaptive sampling (increase sampling on errors)
- Trace aggregation and metrics (trace-derived metrics)

---

**Last Updated:** 2026-02-21  
**Version:** 0.1.0  
**Status:** Production-ready with sampling configuration
