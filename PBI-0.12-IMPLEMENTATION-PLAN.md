# PBI-0.12 Implementation Plan: Comprehensive Testing

**Status:** In Progress  
**Started:** 2026-02-20 10:47 UTC

## Current State Assessment

### Test Suite Status
- ✅ **534 tests passing** (98.2%)
- ❌ **10 tests failing** (1.8%)
- ❌ **16 test suites with compilation errors**
- ⏱️ **34.6 seconds execution time**

### Issues Identified

#### 1. Test Framework Inconsistency (HIGH PRIORITY)
**Problem:** Mixed use of Jest (`@jest/globals`) and Vitest imports
- `ConfigLoader.test.ts` imports from `vitest` (not installed)
- `ConfigLoader.integration.test.ts` imports from `vitest`
- Project uses Jest but some tests reference Vitest

**Fix:** Standardize all tests to use Jest (`@jest/globals`)

#### 2. Missing Source Files (HIGH PRIORITY)
Files referenced in tests but don't exist:
- `src/core/errors/RetryStrategy.ts`
- `src/core/errors/ErrorFormatter.ts`
- `src/core/errors/ErrorRecovery.ts`
- `src/core/errors/ErrorTelemetry.ts`
- `src/core/errors/ErrorEvent.ts`

**Decision:** These were likely planned but not implemented. Options:
- A) Implement the missing files (adds scope)
- B) Remove/skip the tests for now (focus on existing features)
- **Recommended: B** - Mark tests as pending, document in handoff

#### 3. TypeScript Compilation Errors (MEDIUM PRIORITY)
- Unused imports (`TS6133`)
- Missing type declarations
- Incorrect type parameters

**Fix:** Clean up imports, fix type errors

#### 4. Test Hangs (MEDIUM PRIORITY)
- `CopilotClient.test.ts` - 2 tests timing out after 5 seconds
- Likely async/await issues or unclosed promises

**Fix:** Review and fix async test patterns

#### 5. DI Registration Issues (MEDIUM PRIORITY)
- `registerPlugins.test.ts` - handlers not resolving
- May be test setup issue, not production code issue

**Fix:** Review test setup, ensure proper registration

#### 6. CLI Command Test Errors (LOW PRIORITY)
- Missing imports for CLI commands
- May indicate CLI commands not fully implemented

**Fix:** Verify CLI implementation status

## Implementation Plan

### Phase 1: Fix Test Framework Inconsistency (30 min)
**Goal:** Get all tests using the same framework (Jest)

1. ✅ Identify all files importing from `vitest`
2. ⬜ Update imports to `@jest/globals`
3. ⬜ Verify test syntax is Jest-compatible
4. ⬜ Run tests to confirm fixes

**Files to fix:**
- `tests/unit/core/config/ConfigLoader.test.ts`
- `tests/integration/core/config/ConfigLoader.integration.test.ts`

### Phase 2: Handle Missing Source Files (45 min)
**Goal:** Deal with tests for unimplemented features

**Option A: Skip tests for now** (Recommended)
1. ⬜ Add `.skip()` to tests for missing files
2. ⬜ Document missing implementations in handoff
3. ⬜ Verify tests pass when skipped

**Option B: Implement missing files** (If time allows)
1. ⬜ Implement `RetryStrategy` (advanced error handling)
2. ⬜ Implement `ErrorFormatter` (error display)
3. ⬜ Implement `ErrorRecovery` (graceful degradation)
4. ⬜ Implement `ErrorTelemetry` (error tracking)
5. ⬜ Implement `ErrorEvent` (error events)

**Decision: Start with Option A, evaluate Option B based on time**

### Phase 3: Fix TypeScript Compilation Errors (30 min)
**Goal:** Clean code, no TS errors

1. ⬜ Remove unused imports
2. ⬜ Fix type errors in test files
3. ⬜ Verify `npm run type-check` passes
4. ⬜ Run tests again

**Files to fix:**
- `tests/unit/cli/commands/*.test.ts` (multiple files)
- `tests/unit/core/errors/*.test.ts` (multiple files)
- `src/composition/bootstrap.ts` (unused import)

### Phase 4: Fix Test Hangs (30 min)
**Goal:** All tests complete without timeouts

1. ⬜ Review `CopilotClient.test.ts` timeout failures
2. ⬜ Check for missing `await`, unresolved promises
3. ⬜ Add proper async/await patterns
4. ⬜ Increase timeout if legitimately long-running
5. ⬜ Verify tests pass

### Phase 5: Fix DI Registration Issues (30 min)
**Goal:** Integration tests properly test DI

1. ⬜ Review `registerPlugins.test.ts` failures
2. ⬜ Check if issue is in test setup or production code
3. ⬜ Fix registration or test mocks
4. ⬜ Verify handlers can be resolved

### Phase 6: Verify CLI Command Tests (20 min)
**Goal:** Ensure CLI is properly implemented or tests are adjusted

1. ⬜ Check if CLI commands are implemented
2. ⬜ Fix imports or skip tests if not implemented
3. ⬜ Document CLI status

### Phase 7: Add Missing Coverage (2-3 hours)
**Goal:** Fill gaps in test coverage

1. ⬜ Run coverage report: `npm run test:coverage`
2. ⬜ Identify untested code paths
3. ⬜ Add integration tests for cross-slice interactions
4. ⬜ Add E2E test for complete workflow
5. ⬜ Verify >80% coverage for functional core

### Phase 8: Create Test Documentation (1 hour)
**Goal:** Document testing approach and how to run tests

1. ⬜ Update `docs/guides/TESTING_GUIDE.md`
2. ⬜ Document test structure
3. ⬜ Document how to run tests
4. ⬜ Document coverage requirements
5. ⬜ Add examples of good tests

### Phase 9: Create Handoff Document (30 min)
**Goal:** Document what was done and what remains

1. ⬜ Create `docs/implementation/PBI-0.12-handoff-summary.md`
2. ⬜ List completed tasks
3. ⬜ List known issues
4. ⬜ Document test coverage achieved
5. ⬜ List recommendations for Phase 1

## Time Estimates
- Phase 1: 30 min
- Phase 2: 45 min (skip) or 3-4 hours (implement)
- Phase 3: 30 min
- Phase 4: 30 min
- Phase 5: 30 min
- Phase 6: 20 min
- Phase 7: 2-3 hours
- Phase 8: 1 hour
- Phase 9: 30 min

**Total: 6-7 hours (with skipping unimplemented features)**
**Total: 9-11 hours (with implementing missing features)**

## Success Criteria
- [ ] All tests pass (or are properly skipped with documentation)
- [ ] No TypeScript compilation errors
- [ ] Coverage >80% for functional core, >70% overall
- [ ] Integration tests for cross-slice interactions
- [ ] E2E test for key workflow
- [ ] Test documentation complete
- [ ] Handoff document complete

## Next Steps
Starting with Phase 1: Fix test framework inconsistency...
