# PBI-6.4 Context Summary

## Feature Goal
Add a `web` CLI command that starts the localhost-only web chat server, wires the agent session manager to WebSocket streaming, uses the WebApprovalProvider for tool approvals, and supports model/temperature/max-tokens configuration plus `--port` and `--open` options.

## Scope / Slice
- CLI slice: new `WebCommand` plus CLI router registration.
- Composition/DI: ensure `WebApprovalProvider` is registered before session creation so PermissionGuard requests route to web UI.
- Web slice: use existing `WebServer`, `WebSocketHandler`, and `WebApprovalProvider` from PBI-6.2/6.3.

## Files Touched (Planned)
- `src/cli/commands/WebCommand.ts` (new)
- `src/cli.ts` (register `web` command + approval provider selection)
- `tests/unit/cli/commands/WebCommand.test.ts` (new tests)
- `docs/USER_GUIDE.md` (document web command usage)
- `docs/implementation/PBI-6.4-test-plan.md`
- `docs/implementation/PBI-6.4-handoff-summary.md`

## Cross-Platform Considerations
- Browser auto-open must use `xdg-open` (Linux), `open` (macOS), and `start` via `cmd /c` (Windows).
- Server binds to `127.0.0.1` only; port must be validated (1–65535).
