## Implementation Summary: Phase 0 Shell Chaining Bypass Fix

### Tasks Completed
- [x] Hardened ExecTool to default to non-shell execution with explicit `shell` flag
- [x] Added command parsing utilities and shell segment validation
- [x] Extended CommandSafetyGuard to inspect full command strings and segments
- [x] Updated ExecTool/CommandSafetyGuard tests for new behavior
- [x] Updated lint config overrides for tests and resolved lint errors in composition layer

### Files Changed
- src/tools/builtin/ExecTool.ts
- src/tools/builtin/CommandSafetyGuard.ts
- src/tools/builtin/commandParsing.ts (new)
- src/agent/domain/interfaces/IAgentSessionManager.ts
- src/composition/registerSubAgents.ts
- src/composition/registerTools.ts
- tests/unit/tools/builtin/ExecTool.test.ts
- tests/unit/tools/builtin/ExecToolWithSafety.test.ts
- tests/unit/tools/builtin/CommandSafetyGuard.test.ts
- docs/implementation/SECURITY-PHASE0-test-plan.md (new)
- docs/implementation/SECURITY-PHASE0-handoff-summary.md (new)
- CHANGELOG.md
- .eslintrc.json

### Test Results
- Build: `npm run build`
- Tests: `npm test`
- Type check: `npm run type-check`
- Lint: `npm run lint` (warnings only)

### Notes
- Jest emits known warnings about async cleanup/logging, but all tests pass.
- Lint warnings remain in existing files; no lint errors.

### Next Steps
- Continue Phase 1: plugin system hardening + SQL injection fixes.
