# PBI-6.3 Context Summary

## Feature Goal
Deliver a single-file, localhost web chat UI served by the web server. The UI must render user/assistant messages, streamed deltas, reasoning/thinking panels, tool calls, and approval requests while supporting theme toggles, reconnection, abort, notifications, and auto-scroll.

## Scope / Slice
- Web UI static asset under `src/web/static/index.html`.
- Uses the existing WebSocket protocol from PBI-6.2.
- Minor updates to agent exports/imports and web server to satisfy lint rules.

## Files Touched
- `src/web/static/index.html` (full UI with inline CSS/JS + vendored marked)
- `src/web/WebServer.ts` (import + error handling lint fixes)
- `src/web/WebSocketHandler.ts` (import through agent public API)
- `src/agent/index.ts` (export streaming event types)
- `tests/manual/memory-integration.ts` (eslint disable for manual script)

## Cross-Platform Considerations
- WebSocket connection uses `location` to derive host/port and supports ws/wss.
- UI is responsive for 400px–1920px widths.
