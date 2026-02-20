# Testing Plan: PBI-0.2 Tasks 4-6

**Date:** 2026-02-20  
**Tasks:** 0.2.4 (OpenTelemetry Tracer), 0.2.5 (Event Bus), 0.2.6 (Platform Paths)

---

## Task 0.2.4: OpenTelemetry Tracer

### File: tests/unit/tracing/OpenTelemetryTracer.test.ts

**Test Strategy:**
- Mock OpenTelemetry SDK to avoid actual I/O
- Use in-memory span exporter for verification
- Test span lifecycle, attributes, events, status
- Verify error handling and span completion

**Test Cases:**

#### 1. **Span Creation and Basic Lifecycle**
- **Input:** Call `tracer.span('test-operation', fn)`
- **Expected:** 
  - Span is created with correct name
  - Function executes within span context
  - Span ends after function completes
  - Returns function result
- **Validates:** Basic span creation flow

#### 2. **Span Attributes**
- **Input:** Set attributes within span callback
- **Expected:**
  - `span.setAttribute('key', 'value')` correctly records attribute
  - Multiple attributes can be set
  - Attribute values include strings, numbers, booleans
- **Validates:** Attribute recording functionality

#### 3. **Span Events**
- **Input:** Add events within span
- **Expected:**
  - `span.addEvent('event-name', { data })` records event
  - Event timestamp is captured
  - Event attributes are preserved
- **Validates:** Event recording

#### 4. **Span Status (Success)**
- **Input:** Function completes successfully
- **Expected:**
  - Span status is set to 'ok'
  - No error recorded
- **Validates:** Success path status

#### 5. **Span Status (Error)**
- **Input:** Function throws error
- **Expected:**
  - Span status is set to 'error'
  - Error message captured in status
  - Error is re-thrown
  - Span still ends properly
- **Validates:** Error handling and status

#### 6. **Nested Spans (Child Span)**
- **Input:** Call `tracer.childSpan()` within parent span
- **Expected:**
  - Child span has parent relationship
  - Child span completes before parent
  - Parent span ID is set on child
- **Validates:** Span hierarchy

#### 7. **Multiple Sequential Spans**
- **Input:** Create multiple spans in sequence
- **Expected:**
  - Each span has unique ID
  - Spans don't interfere with each other
  - All spans complete independently
- **Validates:** Span isolation

#### 8. **Async Function Support**
- **Input:** Span function returns Promise
- **Expected:**
  - Span waits for Promise to resolve
  - Span captures async errors
  - Return value is awaited properly
- **Validates:** Async operation support

---

### File: tests/unit/tracing/FileTraceRepository.test.ts

**Test Strategy:**
- Use temporary files for I/O testing
- Verify JSONL format correctness
- Test file creation and appending

**Test Cases:**

#### 1. **Export Spans to File**
- **Input:** Call `exporter.export(spans, callback)`
- **Expected:**
  - File is created if doesn't exist
  - Spans are written in JSONL format (one per line)
  - Each line is valid JSON
  - Callback returns success
- **Validates:** Basic file export

#### 2. **Span JSON Format**
- **Input:** Export span with all fields set
- **Expected:**
  - JSON contains: traceId, spanId, parentSpanId, name
  - JSON contains: startTime, endTime, duration_ms
  - JSON contains: attributes, events, status
  - All fields are correctly formatted
- **Validates:** JSONL schema correctness

#### 3. **Append Multiple Exports**
- **Input:** Multiple calls to `export()`
- **Expected:**
  - Spans are appended to file (not overwritten)
  - File grows with each export
  - All spans are preserved
- **Validates:** Append behavior

#### 4. **Export Error Handling**
- **Input:** Export to invalid path (permission denied)
- **Expected:**
  - Callback returns failure result
  - Error is captured in callback
  - Does not throw exception
- **Validates:** Error handling

#### 5. **Shutdown Cleanup**
- **Input:** Call `exporter.shutdown()`
- **Expected:**
  - File stream is closed
  - No data is lost
  - Subsequent exports fail gracefully
- **Validates:** Cleanup behavior

---

## Task 0.2.5: InMemoryEventBus

### File: tests/unit/core/InMemoryEventBus.test.ts

**Test Strategy:**
- Test pub/sub mechanics
- Verify error isolation (critical!)
- Test async handler support
- Performance test with high volume

**Test Cases:**

#### 1. **Subscribe and Publish Basic**
- **Input:** 
  - Subscribe handler to 'test.event'
  - Publish event with name 'test.event'
- **Expected:**
  - Handler is called once
  - Handler receives correct event object
  - Event payload is intact
- **Validates:** Basic pub/sub flow

#### 2. **Multiple Handlers for Same Event**
- **Input:**
  - Subscribe 3 handlers to 'test.event'
  - Publish one event
- **Expected:**
  - All 3 handlers are called
  - Each handler receives the event
  - Handlers execute in order of subscription
- **Validates:** Multiple subscribers

#### 3. **Multiple Events with Different Names**
- **Input:**
  - Subscribe handler A to 'event.a'
  - Subscribe handler B to 'event.b'
  - Publish 'event.a'
- **Expected:**
  - Only handler A is called
  - Handler B is NOT called
- **Validates:** Event name filtering

#### 4. **Unsubscribe Handler**
- **Input:**
  - Subscribe handler
  - Unsubscribe same handler
  - Publish event
- **Expected:**
  - Handler is NOT called
  - No error is thrown
- **Validates:** Unsubscribe functionality

#### 5. **Error Isolation (CRITICAL)**
- **Input:**
  - Subscribe handler A (throws error)
  - Subscribe handler B (succeeds)
  - Subscribe handler C (succeeds)
  - Publish event
- **Expected:**
  - Handler A throws, but doesn't crash bus
  - Handler B executes successfully
  - Handler C executes successfully
  - Error is logged (not thrown)
  - All handlers attempted
- **Validates:** Error isolation between handlers

#### 6. **Async Handler Support**
- **Input:**
  - Subscribe async handler (returns Promise)
  - Publish event
- **Expected:**
  - `publish()` waits for handler to complete
  - Handler can use `await` internally
  - Async errors are caught
- **Validates:** Async operations

#### 7. **No Handlers for Event**
- **Input:**
  - Publish event with no subscribers
- **Expected:**
  - No error thrown
  - Operation completes successfully
  - Debug log indicates no handlers
- **Validates:** Graceful no-op

#### 8. **Handler Order Preservation**
- **Input:**
  - Subscribe handlers in order: A, B, C
  - Track execution order
- **Expected:**
  - Handlers execute in order: A, B, C
  - Order is consistent across publishes
- **Validates:** Execution order

#### 9. **Multiple Async Handlers (Parallel)**
- **Input:**
  - Subscribe 3 async handlers
  - Each handler takes 100ms
  - Publish event
- **Expected:**
  - All handlers execute in parallel
  - Total time < 150ms (not 300ms sequential)
  - All handlers complete
- **Validates:** Parallel async execution

#### 10. **Performance Test (1000+ events/sec)**
- **Input:**
  - Publish 1000 events rapidly
  - Each event has 1 handler
- **Expected:**
  - All events processed
  - Throughput > 1000 events/sec
  - No memory leaks
  - No dropped events
- **Validates:** Performance requirements

---

## Task 0.2.6: PlatformPaths

### File: tests/unit/core/PlatformPaths.test.ts

**Test Strategy:**
- Use temporary directories for testing
- Test directory creation
- Verify path generation
- Cross-platform path handling

**Test Cases:**

#### 1. **Get Configuration Directory**
- **Input:** Call `paths.getConfigDir()`
- **Expected:**
  - Returns absolute path
  - Path ends with `.openclaw-lite`
  - Path is in home directory
- **Validates:** Config dir path generation

#### 2. **Get Data Directory**
- **Input:** Call `paths.getDataDir()`
- **Expected:**
  - Returns absolute path
  - Path is `{configDir}/data`
  - Path is child of config dir
- **Validates:** Data dir path generation

#### 3. **Get Skills Directory**
- **Input:** Call `paths.getSkillsDir()`
- **Expected:**
  - Returns absolute path
  - Path is `{configDir}/skills`
- **Validates:** Skills dir path generation

#### 4. **Get Traces Directory**
- **Input:** Call `paths.getTracesDir()`
- **Expected:**
  - Returns absolute path
  - Path is `{configDir}/traces`
- **Validates:** Traces dir path generation

#### 5. **Ensure Directories (Creates All)**
- **Input:** 
  - Mock home directory to temp dir
  - Call `paths.ensureDirectories()`
- **Expected:**
  - Config dir is created
  - Data dir is created
  - Skills dir is created
  - Traces dir is created
  - All directories exist after call
- **Validates:** Directory creation

#### 6. **Ensure Directories (Idempotent)**
- **Input:**
  - Create directories manually
  - Call `paths.ensureDirectories()` again
- **Expected:**
  - No error thrown
  - Directories still exist
  - Operation succeeds
- **Validates:** Idempotent behavior

#### 7. **Directory Creation (Recursive)**
- **Input:**
  - Parent directories don't exist
  - Call `ensureDirectories()`
- **Expected:**
  - All parent directories created
  - Full path exists
- **Validates:** Recursive mkdir

#### 8. **Path Normalization (Cross-Platform)**
- **Input:** Test on both Windows and Linux style paths
- **Expected:**
  - Paths use correct separator for platform
  - No mixed separators (\\, /)
  - Paths are properly joined
- **Validates:** Cross-platform compatibility

---

## Coverage Requirements

### Task 0.2.4: OpenTelemetry Tracer
- **Target Coverage:** >90%
- **Focus Areas:**
  - Span creation (100%)
  - Error handling (100%)
  - Attribute/event recording (100%)
  - File export (>90%)

### Task 0.2.5: InMemoryEventBus
- **Target Coverage:** 100%
- **Focus Areas:**
  - Subscribe/unsubscribe (100%)
  - Publish (100%)
  - Error isolation (100% - CRITICAL)
  - Async handlers (100%)

### Task 0.2.6: PlatformPaths
- **Target Coverage:** 100%
- **Focus Areas:**
  - Path generation (100%)
  - Directory creation (100%)

---

## Test Execution Order

1. **Unit tests first** (fast, no I/O)
   - InMemoryEventBus (pure logic)
   - PlatformPaths (with temp dirs)
   
2. **Integration tests** (with mocked OTel)
   - OpenTelemetryTracer
   - FileTraceRepository

3. **Performance tests** (last)
   - Event bus throughput
   - Tracer overhead

---

## Assertion Quality Standards

### ❌ BAD Assertions (DO NOT USE)
```typescript
expect(tracer).toBeDefined();           // Meaningless
expect(result).toBeTruthy();            // Vague
expect(handlers.length).toBeGreaterThan(0); // Not specific
```

### ✅ GOOD Assertions (USE THESE)
```typescript
expect(exportedSpans[0].name).toBe('test-span');
expect(exportedSpans[0].attributes.key).toBe('value');
expect(handlerCallCount).toBe(3); // Exactly 3 calls
expect(event.eventName).toBe('plugin.loaded');
expect(fs.existsSync(configDir)).toBe(true);
```

---

## Mock Strategy

### OpenTelemetry SDK
- **What to mock:** OTel Provider, Tracer, Span classes
- **How:** In-memory span exporter that captures spans
- **Why:** Avoid real I/O, test span behavior

### File System (FileTraceRepository)
- **What to mock:** fs.promises methods
- **How:** Use temp directories (jest's temp dir)
- **Why:** Isolated tests, no side effects

### Logger (InMemoryEventBus)
- **What to mock:** ILogger interface
- **How:** Mock object with jest.fn()
- **Why:** Verify logging calls, no console spam

---

## Success Criteria

- [ ] All tests pass (100%)
- [ ] Coverage meets thresholds (>90% tracer, 100% bus/paths)
- [ ] No fake assertions (all assertions are specific)
- [ ] Error cases tested thoroughly
- [ ] Performance requirements met (1000+ events/sec)
- [ ] Tests run fast (<5 seconds for unit tests)
- [ ] Tests are deterministic (no flaky tests)

---

## Next Steps

1. Implement tests first (TDD approach)
2. Run tests (they should fail initially)
3. Implement minimal code to pass tests
4. Refactor while keeping tests green
5. Add edge cases as discovered
6. Verify coverage meets thresholds

---

**Ready to implement!** 🚀
