# MCP Integration Issues - PBI-1.3

**Date:** 2026-02-20
**Status:** ❌ Compilation blocked - MCP code temporarily disabled
**Location:** `/home/node/.openclaw/workspace/mcp-backup/`

## Root Cause

The MCP integration code added in PBI-1.3 was written against a different API than what exists in the OpenClaw Lite codebase. This created **60+ TypeScript compilation errors** that block the build.

## API Mismatches

### 1. Result Type API ❌

**Current API (in codebase):**
```typescript
Result.ok<T>(value: T): Result<T, E>
Result.fail<E>(error: E): Result<T, E>
result.getValue(): T
result.getError(): E
```

**MCP code uses:**
```typescript
Result.success<T>(value: T)  // ❌ Does not exist
Result.failure<E>(error: E)  // ❌ Does not exist
result.error                 // ❌ Does not exist (should be result.getError())
```

**Impact:** ~22 compilation errors across all MCP files

**Fix required:** Global find/replace:
- `Result.success(` → `Result.ok(`
- `Result.failure(` → `Result.fail(`
- `.error` → `.getError()`

---

### 2. DomainError Instantiation ❌

**Current API:**
```typescript
export abstract class DomainError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly context?: Record<string, unknown>
  )
}
```

**MCP code does:**
```typescript
new DomainError('MCP_ERROR', 'message', { ... })  // ❌ Cannot instantiate abstract class
```

**Impact:** ~15 compilation errors

**Fix required:** Create concrete error classes:
```typescript
// Create src/mcp/domain/errors/MCPError.ts
export class MCPConnectionError extends DomainError {
  constructor(message: string, context?: Record<string, unknown>) {
    super('MCP_CONNECTION_ERROR', message, context);
  }
}

export class MCPToolError extends DomainError {
  constructor(message: string, context?: Record<string, unknown>) {
    super('MCP_TOOL_ERROR', message, context);
  }
}

// ... etc for each error type
```

---

### 3. ITracer API ❌

**Current API:**
```typescript
interface ITracer {
  span<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T>;
  childSpan<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T>;
}
```

**MCP code uses:**
```typescript
const span = tracer.startSpan('operation');  // ❌ Method does not exist
span.setAttribute('key', 'value');
span.end();
```

**Impact:** ~6 compilation errors

**Fix required:** Refactor to callback pattern:
```typescript
// Before
const span = tracer.startSpan('operation');
try {
  span.setAttribute('key', 'value');
  // ... work ...
  span.setStatus('ok');
} finally {
  span.end();
}

// After
await tracer.span('operation', async (span) => {
  span.setAttribute('key', 'value');
  // ... work ...
  span.setStatus('ok');
  return result;
});
```

---

### 4. DomainEvent API ❌

**Current API:**
```typescript
interface DomainEvent<T = unknown> {
  readonly eventName: string;  // ✅
  readonly occurredAt: Date;
  readonly payload: T;
}
```

**MCP code uses:**
```typescript
await eventBus.publish({
  type: 'mcp.server.connected',  // ❌ Should be 'eventName'
  occurredAt: new Date(),
  payload: { ... }
});
```

**Impact:** ~5 compilation errors

**Fix required:** Rename `type` → `eventName`

---

### 5. Module Resolution ❌

**Current tsconfig.json:**
```json
{
  "moduleResolution": "node"
}
```

**MCP code imports:**
```typescript
import { Client } from '@modelcontextprotocol/sdk/client';  // ❌ Path import not resolved
```

**Error:**
```
Cannot find module '@modelcontextprotocol/sdk/client' or its corresponding type declarations.
There are types at '.../node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.d.ts',
but this result could not be resolved under your current 'moduleResolution' setting.
Consider updating to 'node16', 'nodenext', or 'bundler'.
```

**Impact:** 1 compilation error, blocks MCP client usage

**Fix options:**
1. Change `moduleResolution: "node16"` in tsconfig.json (may break other imports)
2. Use default import: `import { Client } from '@modelcontextprotocol/sdk';`
3. Check MCP SDK documentation for correct import path

---

### 6. Type Safety Issues ❌

**Examples:**
```typescript
// Parameter type inference failure
tool => { ... }  // Parameter 'tool' implicitly has 'any' type

// Record type mismatch
const env: Record<string, string> = {
  ...config.server.env,  // Type 'string | undefined' not assignable to 'string'
  TZ: config.server.env?.TZ
};

// Property doesn't exist on MCP SDK type
const transport = new SSEClientTransport({
  url: serverUrl,
  headers: { ... }  // ❌ 'headers' does not exist
});
```

**Impact:** ~10 compilation errors

**Fix required:** Add explicit types, handle undefined values, check MCP SDK API docs

---

## Files Affected

### MCP Implementation (all broken)
- `src/mcp/application/MCPManager.ts` - 22 errors
- `src/mcp/application/MCPServerConnection.ts` - 33 errors
- `src/mcp/application/MCPToolAdapter.ts` - 3 errors
- `src/mcp/application/MCPToolRegistry.ts` - 2 errors
- `src/composition/registerMCP.ts` - 1 error

### Integration Points (temporarily disabled)
- `src/composition/bootstrap.ts` - `registerMCP()` call commented out
- `src/composition/index.ts` - export commented out

---

## Current Workaround

**To allow the rest of the codebase to build and test:**

1. Moved MCP code: `src/mcp/` → `/home/node/.openclaw/workspace/mcp-backup/`
2. Disabled MCP registration:
   ```typescript
   // import { registerMCP } from './registerMCP';
   // registerMCP(); // Temporarily disabled
   ```

3. **Current build status:**
   - ✅ Build: Succeeds (126 JS files compiled)
   - ✅ Tests: 1003/1004 passing (99.9%)
   - ✅ Type check: Zero errors
   - ⚠️ Lint: 63 errors in test files (style issues, not blocking)

---

## Repair Estimate

**Time:** 4-6 hours for experienced developer familiar with the codebase

**Steps:**
1. **Create MCP error classes** (30 min)
   - MCPConnectionError, MCPToolError, MCPServerError, etc.

2. **Fix Result API calls** (45 min)
   - Global find/replace with manual verification
   - ~22 locations

3. **Refactor tracer usage** (1.5 hours)
   - Convert imperative span API to callback pattern
   - ~6 locations, each requiring refactor

4. **Fix DomainEvent usage** (15 min)
   - Rename `type` → `eventName`
   - ~5 locations

5. **Fix module imports** (30 min)
   - Test different import patterns
   - Possibly adjust tsconfig.json

6. **Fix type safety issues** (1 hour)
   - Add explicit types
   - Handle undefined values
   - Check MCP SDK documentation

7. **Test and verify** (1 hour)
   - Rebuild
   - Run tests
   - Fix any remaining issues

---

## Next Steps

**Option A: Full repair** (recommended if MCP is required soon)
1. Move code back: `mcp-backup/` → `src/mcp/`
2. Follow repair steps above
3. Re-enable registration in bootstrap.ts

**Option B: Incremental repair** (if MCP not immediately needed)
1. Keep disabled for now
2. Focus on other PBIs
3. Schedule dedicated MCP repair sprint

**Option C: Rewrite** (if API mismatch is too deep)
1. Keep broken code as reference
2. Rewrite MCP integration from scratch against correct APIs
3. Use existing tests as acceptance criteria

---

## Testing Requirements

Once repaired, verify:
- ✅ `npm run build` - Zero errors
- ✅ `npm test` - All MCP tests passing
- ✅ `npm test -- tests/unit/mcp/` - MCP unit tests
- ✅ `npm test -- tests/integration/mcp/` - MCP integration tests
- ✅ Manual test: Connect to MCP server, list tools, execute tool

---

## Prevention

**For future integrations:**
1. ✅ Review existing core APIs before coding
2. ✅ Start with a spike/prototype to verify API compatibility
3. ✅ Compile frequently (don't write all code before first build)
4. ✅ Use IDE with TypeScript language server for real-time feedback
5. ✅ Run `npm run type-check` before committing

---

## Dependencies

**MCP SDK:** v1.26.0 ✅ Installed and available
- Check documentation at: https://modelcontextprotocol.io/
- Verify correct import patterns
- Check if API changed between versions

---

## Contact

For questions or to discuss repair approach, see this document and the disabled code in `/home/node/.openclaw/workspace/mcp-backup/`.
