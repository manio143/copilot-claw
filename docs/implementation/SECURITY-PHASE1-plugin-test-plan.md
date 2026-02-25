# Security Phase 1 – Plugin Execution Hardening Test Plan

## Context Summary
The plugin tool system currently executes external scripts and loads native modules without approval or path trust enforcement. This allows arbitrary command execution and module loading outside plugin directories. Phase 1 introduces approval gates for plugin tool execution, enforces trusted plugin roots, and restricts native module paths to remain within each plugin directory.

## Test Plan

### Functional Core Tests
**File:** `tests/unit/plugins/application/PluginToolFactory.test.ts`
1. **Reject untrusted plugin paths**
   - Input: pluginPath `/untrusted/plugin`, trusted roots [`/trusted`]
   - Expected: Result failure with error referencing trusted plugin directories.
   - Validates: trusted directory enforcement.
2. **Reject absolute native module paths**
   - Input: module `/etc/passwd`
   - Expected: Result success with 0 tools created.
   - Validates: absolute path injection blocked.
3. **Reject native module path traversal**
   - Input: module `../evil.js`
   - Expected: Result success with 0 tools created.
   - Validates: module path must remain within plugin directory.

**File:** `tests/unit/plugins/domain/ScriptTool.test.ts`
1. **Approval required without provider**
   - Input: ScriptTool with no approval provider
   - Expected: ToolResult success with `approvalRequired: true`, `exitCode: 126`.
   - Validates: approval gate before execution.

**File:** `tests/unit/plugins/domain/NativeTool.test.ts`
1. **Denied approval blocks execution**
   - Input: NativeTool with approval provider returning false
   - Expected: ToolResult success with `denied: true`, `exitCode: 126`.
   - Validates: approval gate before module load/execution.

### Integration Tests
**File:** `tests/unit/plugins/application/PluginOrchestrator.discovery.test.ts`
1. **Reject plugins outside trusted directories**
   - Input: discovered plugin in `/untrusted/plugin`
   - Expected: discovery succeeds but loads 0 plugins; warning logged.
   - Validates: orchestrator enforcement of trusted roots.

### Edge Cases
- Missing approval provider returns `approvalRequired` without execution.
- Path traversal (`../`) rejected even under trusted roots.
- Absolute module paths rejected regardless of trusted roots.

## Fixtures
No new fixtures required (tests use mock paths only).
