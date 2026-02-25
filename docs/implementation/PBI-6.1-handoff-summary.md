## Implementation Summary: PBI-6.1 Streaming, Abort & Unified PermissionGuard

### Tasks Completed
- [x] Added StreamingEvent/ToolEvent types and session callbacks (AgentSessionManager + CopilotClient).
- [x] Implemented abortSession in CopilotClient and abort() in AgentSessionManager.
- [x] Added IPermissionGuard and extended CommandSafetyGuard → PermissionGuard with SDK permission routing.
- [x] Wired SDK onPermissionRequest through PermissionGuard → IUserApprovalProvider.
- [x] Updated ApprovalRequest to include optional kind and ExecTool to use PermissionGuard.
- [x] Added unit tests for permission kinds and streaming/abort callbacks.

### Files Changed
- src/agent/domain/events/StreamingEvents.ts (new)
- src/agent/domain/interfaces/ICopilotClient.ts
- src/agent/domain/interfaces/IAgentSessionManager.ts
- src/agent/application/AgentSessionManager.ts
- src/agent/infrastructure/CopilotClient.ts
- src/tools/builtin/IPermissionGuard.ts (new)
- src/tools/builtin/CommandSafetyGuard.ts
- src/tools/builtin/IUserApprovalProvider.ts
- src/tools/builtin/ExecTool.ts
- src/composition/Container.ts
- src/composition/registerTools.ts
- src/composition/registerAgent.ts
- tests/unit/agent/application/AgentSessionManager.test.ts
- tests/unit/tools/builtin/PermissionGuard.test.ts (new)
- tests/helpers/MockCopilotClient.ts
- tests/unit/context/*.test.ts (mock updates)
- tests/unit/sub-agents/SubAgentManager.test.ts
- CHANGELOG.md
- docs/implementation/PBI-6.1-context.md
- docs/implementation/PBI-6.1-test-plan.md

### Test Results
- npm run build ✅
- npm test ✅ (1667/1667)
- npm run type-check ✅
- npm run lint ✅ (warnings only, exit 0)

### Notes
- PermissionGuard defaults to approve for URL/MCP unknowns; system-path writes are blocked.
- SDK permission approvals route through IUserApprovalProvider when available.

### Next Steps
- Ready for PBI-6.2 WebSocket server and approval bridge.
