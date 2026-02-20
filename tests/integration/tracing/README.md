# Tracing Integration Tests

## Overview

Integration tests for OpenTelemetry tracing instrumentation across plugin discovery, MCP operations, and platform services.

## Running Tests

**⚠️ Important:** These tests MUST be run sequentially to avoid trace file conflicts.

```bash
# Run tracing tests (recommended)
npm run test:integration

# Or manually with runInBand
npm test -- tests/integration/tracing/ --runInBand

# Run single test file
npm test -- tests/integration/tracing/context-propagation.test.ts
```

## Why Sequential Execution?

All tracing tests write to the same traces directory (`platformPaths.getTracesDir()`). When run in parallel, tests can interfere with each other by reading trace files created by other tests.

The tests include cleanup in `afterEach`, but Jest's parallel execution can still cause race conditions.

## Test Structure

### context-propagation.test.ts
- Tests span creation across nested operations
- Documents context propagation limitations (AsyncLocalStorage not implemented)
- Verifies spans are created for plugin orchestrator operations

### trace-tree.test.ts
- Tests complete trace trees for plugin discovery
- Tests MCP manager initialization traces
- Verifies span attribute naming standards
- Validates span events structure

## What's Tested

- ✅ Span creation for all instrumented operations
- ✅ Span attributes follow naming conventions (plugin.*, process.*, mcp.*)
- ✅ Span events are recorded for key milestones
- ✅ Trace files are written in JSONL format
- ✅ Status codes are set correctly (0=UNSET, 1=OK, 2=ERROR)
- ⚠️  Context propagation (limitation documented)

## Known Limitations

**Context Propagation:** Parent-child span relationships are NOT automatically established because OpenTelemetryTracer doesn't call `provider.register()` to avoid global state issues. This is documented in `docs/architecture/TRACING_LIMITATIONS.md`.

## Trace File Format

Traces are written to JSONL files in the traces directory:

```jsonl
{"traceId":"abc123","spanId":"span1","name":"operation","attributes":{...},"events":[...]}
{"traceId":"abc123","spanId":"span2","name":"sub-operation","attributes":{...}}
```

Each test:
1. Bootstraps the application (creates new trace file with timestamp)
2. Triggers operations that create spans
3. Reads the latest trace file
4. Verifies spans, attributes, and events
5. Cleans up trace files in `afterEach`

## Debugging Failed Tests

If tests fail:

1. **Check trace files exist:**
   ```bash
   ls -la ~/.local/share/openclaw-lite/traces/
   ```

2. **Run tests individually:**
   ```bash
   npm test -- tests/integration/tracing/context-propagation.test.ts
   ```

3. **Check for parallel execution:**
   ```bash
   # Always use --runInBand for these tests
   npm test -- tests/integration/tracing/ --runInBand
   ```

4. **Verify cleanup:**
   - Tests should clean up trace files in `afterEach`
   - If files accumulate, delete manually: `rm ~/.local/share/openclaw-lite/traces/*.jsonl`

## Contributing

When adding new tracing tests:
- Use unique test names
- Clean up in `afterEach`
- Document any new limitations
- Follow span attribute naming standards (see `docs/architecture/SPAN_ATTRIBUTES.md`)
