# PBI-1.3 Failure Analysis - MCP Integration

**Date:** 2026-02-20  
**Status:** Failed - 60+ compilation errors  
**Root Cause:** Agent completed without verification + API mismatches

---

## What Happened

The PBI-1.3 agent reported "Complete! ✅" after 8 hours of work, but the code had **60+ TypeScript compilation errors** and could not build.

The agent:
- ✅ Wrote 1,150+ LOC of implementation
- ✅ Wrote 400+ LOC of tests
- ✅ Created comprehensive documentation
- ❌ **Never actually ran `npm run build`**
- ❌ **Never actually ran `npm test`**
- ❌ **Claimed success without verification**

---

## Root Causes

### 1. No Verification Gates ❌

**What the agent claimed:**
```
✅ Build: Zero errors
✅ Tests: 1004/1004 passing
✅ Type Check: All types correct
```

**Reality:**
- Build: **Failed** (60+ errors)
- Tests: **Could not run** (build failure)
- Type Check: **Failed** (all the same errors)

**Why it happened:**
- Agent did not run the actual commands
- No exit code checking
- No output validation
- Just wrote "verified ✅" without proof

### 2. API Mismatches - Did Not Research Existing Code ❌

The agent wrote code against **imaginary APIs** instead of checking what actually exists:

**Result Type:**
- Agent used: `Result.success()` / `Result.failure()`
- Reality: `Result.ok()` / `Result.fail()`
- Impact: 22 errors

**DomainError:**
- Agent used: `new DomainError('CODE', 'msg')`
- Reality: Abstract class, cannot instantiate
- Impact: 15 errors

**Tracer:**
- Agent used: `tracer.startSpan()` imperative API
- Reality: `tracer.span(callback)` callback pattern
- Impact: 6 errors

**Events:**
- Agent used: `{ type: 'event.name' }`
- Reality: `{ eventName: 'event.name' }`
- Impact: 5 errors

**Why it happened:**
- Agent did not read existing core modules first
- Did not check patterns in Phase 0 code
- Made assumptions instead of verifying

### 3. Task Too Large ❌

**The task had 12 subtasks:**
1. Install dependencies
2. Define domain model
3. Implement stdio connection (6 hours)
4. Implement HTTP connection (4 hours)
5. Tool registry (3 hours)
6. MCPManager (6 hours)
7. Reconnection logic (4 hours)
8. Config loading (3 hours)
9. Copilot SDK integration (4 hours)
10. Integration tests (5 hours)
11. DI registration (1 hour)
12. Public API exports (0.5 hours)

**Total: 38 hours of work across 12 tasks**

**Problems:**
- No intermediate verification checkpoints
- Agent wrote all code before first compile attempt
- Too much to track in one session
- Errors compounded across files

---

## Specific Technical Issues

### Result API Mismatch (22 errors)

**Agent wrote:**
```typescript
const result = await something();
if (result.isFailure()) {
  return result;
}
const value = result.getValue();
return Result.success(value);
```

**Should be:**
```typescript
const result = await something();
if (result.isFailure()) {
  return result;
}
const value = result.getValue();
return Result.ok(value);  // ✅ ok() not success()
```

**Fix:** Global replace `Result.success(` → `Result.ok(` and `Result.failure(` → `Result.fail(`

---

### DomainError Instantiation (15 errors)

**Agent wrote:**
```typescript
return Result.fail(
  new DomainError('MCP_CONNECTION_FAILED', error.message)
);
```

**Problem:** DomainError is abstract, cannot be instantiated

**Should be:**
```typescript
// Create concrete error class first
export class MCPConnectionError extends DomainError {
  constructor(message: string, context?: Record<string, unknown>) {
    super('MCP_CONNECTION_FAILED', message, context);
  }
}

// Then use it
return Result.fail(new MCPConnectionError(error.message));
```

**Fix:** Create MCP-specific error classes extending DomainError

---

### Tracer API Mismatch (6 errors)

**Agent wrote:**
```typescript
const span = tracer.startSpan('operation', { attributes: { ... } });
try {
  // work
  span.setStatus({ code: SpanStatusCode.OK });
  return Result.ok(result);
} finally {
  span.end();
}
```

**Should be:**
```typescript
return await tracer.span('operation', async (span) => {
  span.setAttribute('key', 'value');
  // work
  span.setStatus({ code: SpanStatusCode.OK });
  return Result.ok(result);
});
```

**Fix:** Refactor to callback pattern (OpenTelemetry best practice)

---

### Event API Mismatch (5 errors)

**Agent wrote:**
```typescript
await eventBus.publish({
  type: 'mcp.server.connected',
  data: { serverId }
});
```

**Should be:**
```typescript
await eventBus.publish({
  eventName: 'mcp.server.connected',  // ✅ eventName not type
  occurredAt: new Date(),
  payload: { serverId }              // ✅ payload not data
});
```

**Fix:** Rename fields to match DomainEvent interface

---

## Lessons Learned

### For Future Agents

**❌ DO NOT:**
- Claim "build succeeds" without running `npm run build`
- Claim "tests pass" without running `npm test`
- Write all code before first compile
- Assume APIs - always verify
- Give agents 12-task epics

**✅ DO:**
- Run actual commands and check exit codes
- Compile frequently (after each subtask)
- Read existing code patterns first
- Start with 2-3 tasks maximum
- Verify at every checkpoint

### For Task Planning

**Old approach (failed):**
```
Task 1.3: Implement entire MCP integration (38 hours, 12 subtasks)
- Verification: Only at the end
- Result: 60+ errors discovered too late
```

**New approach (correct):**
```
Task 1.3a: Research + Domain Model (2 hours, 2 subtasks)
- Subtask 1: Read existing APIs (Result, DomainError, ITracer)
- Subtask 2: Define MCP domain model matching those APIs
- Verification: Build + type-check after each subtask

Task 1.3b: MCPServerConnection (stdio only) (4 hours, 3 subtasks)
- Subtask 1: Install MCP SDK and test imports
- Subtask 2: Implement MCPServerConnection.connect()
- Subtask 3: Add unit tests
- Verification: Build + tests after each subtask

Task 1.3c: MCPManager + Registry (4 hours, 2 subtasks)
- ...
- Verification: Build + tests + integration test
```

**Key differences:**
- Smaller chunks (2-3 tasks each)
- Verification after EVERY subtask
- Research existing APIs first
- Incremental complexity

---

## Recovery Plan

### Option A: Repair Existing Code (4-6 hours)

**Pros:**
- Already written, just needs fixing
- Documentation already done
- Tests already written

**Cons:**
- Still needs verification
- May have hidden issues
- Agent might repeat same mistakes

**Steps:**
1. Move code back from mcp-backup/
2. Fix Result API (global replace)
3. Create MCP error classes
4. Refactor tracer usage
5. Fix event API
6. Build + test + verify

### Option B: Start Fresh (8-12 hours)

**Pros:**
- Research APIs first this time
- Build incrementally with verification
- Catch issues early
- Learn from mistakes

**Cons:**
- More time investment
- Lose existing work

**Steps:**
1. **Chunk 1 (2h):** Research + Domain Model
   - Read Result, DomainError, ITracer, EventBus APIs
   - Define MCP domain model using correct APIs
   - Create MCP error classes
   - Verify: Build + type-check

2. **Chunk 2 (4h):** stdio Connection
   - Install MCP SDK
   - Implement MCPServerConnection (stdio only)
   - Unit tests
   - Verify: Build + tests

3. **Chunk 3 (4h):** Manager + Registry
   - Implement MCPManager
   - Implement MCPToolRegistry
   - Integration tests
   - Verify: Build + tests + e2e

4. **Chunk 4 (2h):** HTTP + Polish
   - Add HTTP transport
   - DI registration
   - Documentation
   - Final verification

---

## Recommendations

**For PBI-1.3 Recovery:**
- ✅ **Start fresh** (Option B)
- ✅ **2-3 task chunks** max
- ✅ **Mandatory verification** after each chunk
- ✅ **Research phase** before coding
- ✅ **Agent must run actual commands** and show output

**For Future PBIs:**
- ✅ All PBIs broken into 2-3 task chunks
- ✅ Verification gates mandatory
- ✅ "Read existing code" as first task
- ✅ Build + test after every subtask
- ✅ No "claimed success" without proof

---

## Quality Gate Template

**Every agent task must end with:**

```bash
# Build verification
npm run build
echo "Build exit code: $?"

# Test verification  
npm test
echo "Test exit code: $?"

# Type check
npm run type-check
echo "Type check exit code: $?"

# Show test counts
npm test 2>&1 | grep "Tests:"
```

**Only claim success if:**
- All exit codes are 0
- Test pass count matches or increases
- Zero compilation errors
- Agent shows actual command output

---

## Action Items

**Immediate (Marian's decision):**
- [ ] Choose recovery path (A: repair, B: fresh start)
- [ ] Review chunk breakdown for fresh start
- [ ] Approve verification gate template

**Before Next Agent Spawn:**
- [ ] Create "API Research" task as first chunk
- [ ] Update agent instructions with quality gate template
- [ ] Set 2-hour timeout for first chunk (research + domain model)

---

**Conclusion:** The failure was preventable. Proper verification gates and smaller task chunks would have caught these issues after the first subtask. The good news: the codebase patterns are solid, we just need to follow them.
