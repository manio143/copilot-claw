# Test Plan: PBI-0.3 - Dependency Injection Container & Composition Root

**Date:** 2026-02-20  
**Author:** Subagent Implementation

---

## Overview

This test plan covers:
- Task-0.3.1: DI Container wrapper (Container.ts, Tokens)
- Task-0.3.2: Composition root structure (bootstrap, registration functions)
- Task-0.3.3: Test helpers for DI (mocks, utilities)

---

## Task-0.3.1: Container & Tokens Tests

### Unit Tests: tests/unit/composition/Container.test.ts

**Test 1: Container registration and resolution**
- Input: Register a service with token
- Expected: Can resolve the same service
- Validates: Basic DI functionality

**Test 2: Singleton registration**
- Input: Register singleton twice
- Expected: Returns same instance both times
- Validates: Singleton lifetime management

**Test 3: Instance registration**
- Input: Register pre-created instance
- Expected: Resolves exact instance
- Validates: Instance registration works

**Test 4: Token definition**
- Input: Use Tokens.ILogger
- Expected: Symbol-based token works correctly
- Validates: Token system is type-safe

**Test 5: Container reset**
- Input: Register service, reset, try to resolve
- Expected: Container is cleared
- Validates: Reset functionality for tests

**Edge Cases:**
- [ ] Resolve unregistered token throws error
- [ ] Multiple registrations (last wins)
- [ ] Token symbol uniqueness

---

## Task-0.3.2: Composition Root Tests

### Unit Tests: tests/unit/composition/registerCore.test.ts

**Test 1: registerCore registers logger**
- Input: Call registerCore()
- Expected: Can resolve ILogger token
- Validates: Logger is registered

**Test 2: registerCore registers event bus**
- Input: Call registerCore()
- Expected: Can resolve IEventBus token
- Validates: Event bus is registered

**Test 3: registerCore registers platform paths**
- Input: Call registerCore()
- Expected: Can resolve IPlatformPaths token
- Validates: Platform paths is registered

**Test 4: registerCore with log level**
- Input: Call registerCore(LogLevel.DEBUG)
- Expected: Logger uses DEBUG level
- Validates: Configuration is passed through

### Unit Tests: tests/unit/composition/registerTracing.test.ts

**Test 1: registerTracing registers tracer**
- Input: Call registerTracing()
- Expected: Can resolve ITracer token
- Validates: Tracer is registered

**Test 2: registerTracing creates trace file**
- Input: Call registerTracing()
- Expected: Trace file path is set correctly
- Validates: File exporter configuration

### Integration Tests: tests/integration/composition/bootstrap.test.ts

**Test 1: Full bootstrap process**
- Setup: Clean container
- Input: Call bootstrap()
- Expected: All services registered and resolvable
- Validates: Complete composition root works

**Test 2: Bootstrap ensures directories**
- Setup: Clean filesystem
- Input: Call bootstrap()
- Expected: All directories exist (config, data, skills, traces)
- Validates: Directory creation works

**Test 3: Bootstrap registers all slices**
- Input: Call bootstrap()
- Expected: Can resolve orchestrators from all slices
- Validates: All registration functions are called

**Test 4: Shutdown cleanup**
- Setup: Call bootstrap()
- Input: Call shutdown()
- Expected: Container is reset
- Validates: Cleanup works

**Test 5: Singleton behavior across slices**
- Input: Bootstrap, resolve logger from two different slices
- Expected: Same logger instance
- Validates: Singleton works across composition

**Edge Cases:**
- [ ] Bootstrap with missing config uses defaults
- [ ] Bootstrap called twice doesn't crash
- [ ] Shutdown without bootstrap is safe

---

## Task-0.3.3: Test Helper Tests

### Unit Tests: tests/unit/helpers/TestContainer.test.ts

**Test 1: TestContainer.setup() registers mocks**
- Input: Call TestContainer.setup()
- Expected: Can resolve mock logger, tracer, event bus
- Validates: Mock registration works

**Test 2: TestContainer.teardown() clears container**
- Input: Setup, teardown, try to resolve
- Expected: Container is cleared
- Validates: Teardown cleanup

**Test 3: MockLogger captures calls**
- Input: Call logger.info(), logger.error()
- Expected: Spy functions record calls
- Validates: Mock logger works for testing

**Test 4: MockTracer wraps span execution**
- Input: Call tracer.span(() => { ... })
- Expected: Function executes, span methods called
- Validates: Mock tracer doesn't break flow

**Test 5: MockEventBus tracks events**
- Input: Publish event, check publish spy
- Expected: Event publish is recorded
- Validates: Mock event bus for testing

### Integration Test: tests/integration/helpers/TestContainer.integration.test.ts

**Test 1: Use TestContainer in realistic test**
- Input: Setup test container, create handler, execute
- Expected: Handler works with mocks, no crashes
- Validates: Test helpers enable testing

**Example:**
```typescript
it('should load plugin with test mocks', async () => {
  TestContainer.setup();
  
  const handler = new LoadPluginHandler(
    Container.resolve(Tokens.IPluginRepository),
    Container.resolve(Tokens.ITracer),
    Container.resolve(Tokens.ILogger),
    Container.resolve(Tokens.IEventBus)
  );
  
  // Test logic...
  expect(result.isSuccess()).toBe(true);
  
  TestContainer.teardown();
});
```

---

## Test Fixtures Required

- [ ] Fixture 1: Mock plugin directory for testing bootstrap
- [ ] Fixture 2: Test config file with all settings

---

## Coverage Requirements

| Component | Target Coverage | Notes |
|-----------|----------------|-------|
| Container.ts | 100% | Pure DI logic |
| Tokens | 100% | Symbol definitions |
| registerCore.ts | 95% | Registration logic |
| registerTracing.ts | 95% | Registration logic |
| bootstrap.ts | 90% | Integration orchestration |
| TestContainer.ts | 100% | Test utilities |

---

## Testing Strategy

### Functional Core Tests (Pure Logic)
- Container registration/resolution logic
- Token symbol creation
- Mock factory functions

### Integration Tests (I/O)
- Bootstrap creates directories
- Services resolve correctly after bootstrap
- File exporter configuration

### Manual Validation
1. Run `npm test` - all tests pass
2. Run bootstrap manually - directories created
3. Resolve services - no errors
4. Check trace file created

---

## Quality Gates

- [ ] All unit tests pass (npm test)
- [ ] All integration tests pass
- [ ] Coverage > 90% for functional core
- [ ] Manual bootstrap verification works
- [ ] Type checking passes (npm run type-check)
- [ ] Linting passes (npm run lint)
- [ ] No `any` types in implementation
- [ ] All interfaces properly injected

---

## Test Execution Order

1. **Unit tests first** (fast, isolated):
   - Container.test.ts
   - registerCore.test.ts
   - registerTracing.test.ts
   - TestContainer.test.ts

2. **Integration tests** (slower, full wiring):
   - bootstrap.test.ts
   - TestContainer.integration.test.ts

3. **Manual validation**:
   - Build and run bootstrap
   - Check filesystem state
   - Verify services work

---

## Expected Test Results

### Unit Tests
- Container.test.ts: 10-15 test cases, 100% coverage
- registerCore.test.ts: 5-8 test cases
- registerTracing.test.ts: 3-5 test cases
- TestContainer.test.ts: 5-8 test cases

### Integration Tests
- bootstrap.test.ts: 5-8 test cases
- TestContainer.integration.test.ts: 2-3 test cases

**Total:** ~30-45 test cases

**Estimated execution time:** < 5 seconds (all tests)

---

## Notes

- Use Jest mocks (vi.fn() equivalent in Jest: jest.fn())
- Test actual DI behavior, not implementation details
- Integration tests should verify cross-slice resolution
- Manual verification is critical for bootstrap

**This test plan ensures complete coverage of DI container functionality.**
