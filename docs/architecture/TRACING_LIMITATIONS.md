# Tracing Limitations

## Context Propagation

**Status:** Not Implemented

**Issue:** Context propagation does not work automatically for nested spans created via `tracer.span()` calls.

### Current Behavior

When creating nested spans like this:

```typescript
await tracer.span('parent', async (parentSpan) => {
  await tracer.span('child', async (childSpan) => {
    // Child span does NOT automatically get parentSpanId set
  });
});
```

The child span will have:
- `parentSpanId`: `undefined`
- `traceId`: Different from parent (no trace continuity)

### Root Cause

The `OpenTelemetryTracer` implementation does not call `provider.register()` to avoid global state issues in tests. This means OpenTelemetry's context propagation mechanism (which uses AsyncLocalStorage under the hood) is not active.

From `src/tracing/infrastructure/OpenTelemetryTracer.ts`:

```typescript
// Note: We don't call provider.register() to avoid global state issues in tests
// Instead, we use the provider's tracer directly
this.tracer = this.provider.getTracer(serviceName, '0.1.0');
```

### Workaround

Currently, spans are created independently without parent-child relationships. Each span gets:
- A unique `spanId`
- A unique `traceId` (no trace continuity)
- No `parentSpanId`

This is acceptable for basic observability (each operation is tracked), but prevents:
- Building complete trace trees
- Visualizing call hierarchies
- Correlating nested operations
- Distributed tracing across service boundaries

### Future Work

**GitHub Issue:** [To be created]

**Solution:** Implement proper context propagation using one of these approaches:

1. **Enable global context (recommended):**
   - Call `provider.register()` in production
   - Use a separate tracer instance for tests with context disabled
   - Leverage OpenTelemetry's built-in AsyncLocalStorage-based context manager

2. **Manual context passing:**
   - Add `parentContext` parameter to `tracer.span()`
   - Explicitly pass context between spans
   - More error-prone, but avoids global state

3. **Custom AsyncLocalStorage integration:**
   - Implement our own context manager using Node.js AsyncLocalStorage
   - Store span context in async storage
   - Retrieve and link parent spans automatically

### Impact on Testing

The test `tests/integration/tracing/context-propagation.test.ts` documents this limitation:

```typescript
it('should create spans for nested operations (context propagation limitation)', async () => {
  // NOTE: Context propagation is NOT currently working because:
  // OpenTelemetryTracer doesn't call provider.register() to avoid global state issues.
  //
  // For now, we verify that both spans are created (just not linked).
});
```

### References

- OpenTelemetry Context API: https://opentelemetry.io/docs/reference/specification/context/
- OpenTelemetry JS Context: https://open-telemetry.github.io/opentelemetry-js/classes/_opentelemetry_api.ContextAPI.html
- AsyncLocalStorage: https://nodejs.org/api/async_context.html#class-asynclocalstorage

---

**Date:** 2026-02-20  
**PBI:** 1.4b - Advanced Tracing Instrumentation (Chunk 2/3)
