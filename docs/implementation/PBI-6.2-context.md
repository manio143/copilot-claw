# PBI-6.2: WebSocket Server, Protocol & Approval Bridge — Context Summary

## Feature Goal
Deliver a localhost-only web server that serves static UI assets and exposes a WebSocket protocol for chat. The server must bridge AgentSessionManager streaming/tool events to connected clients, support abort, broadcast mode, and route approval requests through a WebApprovalProvider.

## Acceptance Criteria (Key)
- Server binds to 127.0.0.1 on configurable port and serves static assets with CSP headers.
- WebSocket clients receive status + history on connect, then deltas/tool events/response/error updates.
- Abort requests call AgentSessionManager.abort().
- Approval requests broadcast to all clients; first approval_response wins; 60s timeout auto-denies.
- Concurrent message sends are rejected with error.
- Unit tests cover protocol handling and approval bridging.

## Current State
- AgentSessionManager exposes onStreamingEvent/onToolEvent/onAsyncResponse, abort(), and getHistory().
- No web server or WebSocket handling exists yet.
- IUserApprovalProvider has been extended with optional kind.

## Planned Changes (Vertical Slice)
### Web Slice
- Add `src/web/WebServer.ts` to serve static files from `src/web/static` and upgrade WebSocket connections on the same port.
- Add `src/web/WebSocketHandler.ts` to parse client messages, call session manager, and broadcast streaming/tool events.
- Add `src/web/WebApprovalProvider.ts` implementing IUserApprovalProvider with Promise-based approvals and 60s timeout.
- Add `src/web/types.ts` for client/server protocol message unions.
- Add placeholder `src/web/static/index.html` until PBI-6.3.

### Composition / Exports
- Export web classes from `src/web/index.ts` and re-export in `src/index.ts` for future CLI wiring.

## Cross-Cutting Considerations
- Bind only to 127.0.0.1 (no external exposure).
- Use Result pattern for error propagation; no `any` types.
- Keep broadcast mode simple and deterministic for multiple clients.
- Ensure CSP header is set for all static responses.

## Files to Add / Modify
- `src/web/WebServer.ts` (new)
- `src/web/WebSocketHandler.ts` (new)
- `src/web/WebApprovalProvider.ts` (new)
- `src/web/types.ts` (new)
- `src/web/static/index.html` (new placeholder)
- `src/web/index.ts` (new)
- `src/index.ts` (export web slice)
- `CHANGELOG.md`
- Tests in `tests/unit/web/`
