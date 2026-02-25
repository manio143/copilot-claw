# PBI-6.1: Streaming, Abort & Unified PermissionGuard — Context Summary

## Feature Goal
Expose SDK streaming deltas, tool execution events, and abort controls through the AgentSessionManager so the web/CLI layers can provide real-time UX and cancellation. Unify permissions across built-in SDK tools and our custom exec tool by extending CommandSafetyGuard into a PermissionGuard with a single approval pipeline.

## Acceptance Criteria (Key)
- Streaming callbacks emit assistant deltas, reasoning deltas, and tool start/progress/complete events.
- AgentSessionManager exposes onStreamingEvent/onToolEvent and abort().
- CopilotClient supports abortSession and registers SDK onPermissionRequest → PermissionGuard → IUserApprovalProvider.
- PermissionGuard handles SDK permission kinds: shell/read/write/url/mcp.
- Shell permissions reuse existing command pattern rules.
- Read/write respect workspace boundary + sensitive paths; url and mcp route to approval when needed.
- Backward compatibility for CommandSafetyGuard and CLI approval provider.
- Unit tests cover new permission kinds and streaming/abort behavior.

## Current State
- CopilotClient emits transcript events via registerTranscriptCallback but has no streaming/tool delta callback or abort.
- AgentSessionManager only exposes transcript and async response callbacks.
- CommandSafetyGuard is exec-only; SDK onPermissionRequest is not wired.
- ExecTool uses ICommandSafetyGuard and optional IUserApprovalProvider.

## Planned Changes (Vertical Slice)
### Agent Slice
- Add StreamingEvent and ToolEvent types in `src/agent/domain/events/StreamingEvents.ts`.
- Extend ICopilotClient and CopilotClient with abortSession and registerStreamingCallback.
- Extend IAgentSessionManager with onStreamingEvent/onToolEvent/abort; implement in AgentSessionManager.
- Add streaming callback registration during start, dispatching to streaming/tool handlers.

### Tools Slice
- Introduce IPermissionGuard with evaluateCommand/evaluateSDKRequest.
- Extend CommandSafetyGuard into PermissionGuard (backward compatible alias).
- Implement evaluateSDKRequest for shell/read/write/url/mcp, using workspace boundary rules.
- Update ExecTool to use IPermissionGuard.evaluateCommand.
- Extend ApprovalRequest with optional kind.

### Composition
- Register PermissionGuard in DI, pass to ExecTool and CopilotClient.
- Update DI tokens for IPermissionGuard.

## Cross-Cutting Considerations
- No `any` types; use Result pattern.
- Keep CommandSafetyGuard import working for existing code/tests.
- Make SDK permission approval work with CLI and future Web Approval provider.
- Maintain current transcript callback behavior while adding streaming events.

## Files to Modify / Add
- `src/agent/domain/events/StreamingEvents.ts` (new)
- `src/agent/domain/interfaces/ICopilotClient.ts` (add abort/register streaming)
- `src/agent/domain/interfaces/IAgentSessionManager.ts` (add streaming/tool/abort)
- `src/agent/application/AgentSessionManager.ts`
- `src/agent/infrastructure/CopilotClient.ts`
- `src/tools/builtin/CommandSafetyGuard.ts` → PermissionGuard extension
- `src/tools/builtin/IPermissionGuard.ts` (new)
- `src/tools/builtin/IUserApprovalProvider.ts` (add kind)
- `src/tools/builtin/ExecTool.ts`
- `src/composition/Container.ts` + `src/composition/registerTools.ts` + `src/composition/registerAgent.ts`
- Tests in `tests/unit/tools/builtin/` and `tests/unit/agent/application/`
- `tests/helpers/MockCopilotClient.ts` and other mocks

## Testing Strategy (FCIS)
- Functional core: PermissionGuard evaluateSDKRequest + path rules.
- Imperative shell: AgentSessionManager streaming/abort wiring with MockCopilotClient.
- Mock-based tests for SDK permission routing via PermissionGuard.
