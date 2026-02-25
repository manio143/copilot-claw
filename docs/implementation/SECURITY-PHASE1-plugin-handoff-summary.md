# Security Phase 1 – Plugin Execution Hardening Handoff

## Summary
- Added approval gating for plugin ScriptTool and NativeTool execution (approval required/denied statuses before running).
- Enforced trusted plugin directory roots in PluginOrchestrator and PluginToolFactory.
- Blocked native tool module path escapes and absolute path injection; NativeTool now validates module paths within plugin root.
- Updated plugin registration to compute trusted roots from config/defaults/env and supply approval provider to plugin tools.

## Files Changed
- src/plugins/domain/ScriptTool.ts
- src/plugins/domain/NativeTool.ts
- src/plugins/application/PluginToolFactory.ts
- src/plugins/application/PluginOrchestrator.ts
- src/composition/registerPlugins.ts
- tests/unit/plugins/application/PluginToolFactory.test.ts
- tests/unit/plugins/domain/ScriptTool.test.ts
- tests/unit/plugins/domain/NativeTool.test.ts
- tests/unit/plugins/application/PluginOrchestrator.discovery.test.ts
- tests/unit/plugins/application/PluginOrchestrator.statePreservation.test.ts
- tests/unit/plugins/application/PluginOrchestrator.toolRegistry.test.ts
- tests/integration/plugins/plugin-orchestrator-discovery.test.ts
- docs/implementation/SECURITY-PHASE1-plugin-test-plan.md

## Test Results
- npm run build
- npm test (149 suites, 2127 tests)
- npm run type-check
- npm run lint (warnings only, no errors)

## Notes
- Approval gating uses IUserApprovalProvider; if not configured, tools return approvalRequired status.
- Trusted roots resolved from config searchPaths or default skills dirs plus OPENCLAW_LITE_SKILL_DIRS.

## Next Steps
- Proceed to Phase 1 Fix 2: SQL injection parameterization.
