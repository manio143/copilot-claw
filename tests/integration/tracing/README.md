# Tracing Integration Tests

## Overview

Integration tests for OpenTelemetry tracing instrumentation.

## Test Isolation

**Each test suite gets its own isolated trace directory:**
- Location: `/tmp/openclaw-test-traces/test-{timestamp}-{random}/`
- Created in `beforeEach`
- Cleaned up in `afterEach`

This ensures tests can run in parallel without conflicts.

## Running Tests

```bash
# Run all tests (parallel execution works!)
npm test

# Run tracing tests specifically
npm test -- tests/integration/tracing/

# Integration tests (includes tracing)
npm run test:integration
```

**No need for --runInBand anymore!** Tests are fully isolated.

## Architecture

Each test:
1. Creates unique directory: `/tmp/openclaw-test-traces/test-{timestamp}-{random}/`
2. Passes directory to `bootstrap(config, { tracesDir })`
3. Tracer writes to: `{tracesDir}/traces-{timestamp}.jsonl`
4. Cleans up entire directory in `afterEach`

## Production Architecture

In production, each agent session should use:
- `traces/{session-id}/` directory
- Keeps sessions isolated
- Easy to debug specific sessions
- No conflicts between concurrent agents

(Not yet implemented - see future work in PBI-1.4-handoff-summary.md)
