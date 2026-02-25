# Phase 6 — Web Chat Interface

Localhost-only web chat UI with WebSocket communication, streaming responses, tool approval, and desktop notifications.

**Reference:** [RESEARCH-web-chat.md](./RESEARCH-web-chat.md) | [DESIGN-web-ui-messages.md](./DESIGN-web-ui-messages.md) | [DESIGN-unified-permissions.md](./DESIGN-unified-permissions.md)

---

## PBI-6.1: Streaming, Abort & Unified Permission Guard

**Goal:** Expose SDK streaming deltas, tool events, and abort through the session manager. Extend the safety guard into a unified `PermissionGuard` that handles both our custom tools and SDK built-in tool permissions via `onPermissionRequest`.

### Part A: Streaming & Abort

1. **`CopilotClient`** — Add `registerStreamingCallback(sessionId, cb)` parallel to existing `transcriptCallbacks`. In the `session.on()` handler, emit:
   - `assistant.message_delta` → `{ type: 'delta', messageId, content }`
   - `assistant.reasoning_delta` → `{ type: 'reasoning_delta', reasoningId, content }`
   - `tool.execution_start` → `{ type: 'tool_start', callId, name, args? }`
   - `tool.execution_progress` → `{ type: 'tool_progress', callId, message }`
   - `tool.execution_complete` → `{ type: 'tool_complete', callId, name, success, result? }`

2. **`ICopilotClient`** — Add:
   ```typescript
   abortSession(sessionId: string): Promise<Result<void, CopilotError>>;
   ```

3. **`IAgentSessionManager`** — Add to interface:
   ```typescript
   onStreamingEvent(callback: (event: StreamingEvent) => void): void;
   onToolEvent(callback: (event: ToolEvent) => void): void;
   abort(): Promise<Result<void, Error>>;
   ```

4. **`AgentSessionManager`** — Implement the above. `abort()` calls through to `CopilotClient.abortSession()` → `session.abort()`.

5. **Types** — New file `src/agent/domain/events/StreamingEvents.ts`:
   ```typescript
   export type StreamingEvent =
     | { type: 'delta'; messageId: string; content: string }
     | { type: 'reasoning_delta'; reasoningId: string; content: string };

   export type ToolEvent =
     | { type: 'tool_start'; callId: string; name: string; args?: unknown }
     | { type: 'tool_progress'; callId: string; message: string }
     | { type: 'tool_complete'; callId: string; name: string; success: boolean; result?: string };
   ```

### Part B: Unified Permission Guard

6. **Rename `CommandSafetyGuard` → `PermissionGuard`** (keep `CommandSafetyGuard` as deprecated alias for backward compat). New interface `IPermissionGuard`:
   ```typescript
   interface IPermissionGuard {
     evaluateCommand(command, args, context, options?): Promise<SafetyDecision>;
     evaluateSDKRequest(request: SDKPermissionRequest): Promise<SafetyDecision>;
   }
   
   interface SDKPermissionRequest {
     kind: 'shell' | 'write' | 'read' | 'mcp' | 'url';
     command?: string;
     path?: string;
     url?: string;
     serverName?: string;
     toolName?: string;
     [key: string]: unknown;
   }
   ```

7. **`PermissionGuard.evaluateSDKRequest()`** — Route by `kind`:
   - `shell` → delegate to existing `evaluateCommand()` (reuse all pattern rules)
   - `read` → allow workspace + `/tmp`, block sensitive paths, approve rest
   - `write` → allow workspace, block system paths, approve rest
   - `url` → approve all (user decides)
   - `mcp` → allow configured servers, approve unknown

8. **Wire SDK `onPermissionRequest`** in `CopilotClient.createSession()` and `resumeSession()`:
   ```typescript
   onPermissionRequest: async (request) => {
     const decision = await permissionGuard.evaluateSDKRequest(request);
     if (decision.action === 'allow') return { kind: 'approved' };
     if (decision.action === 'block') return { kind: 'denied-by-rules' };
     // action === 'approve' → ask user
     const approved = await approvalProvider.requestApproval({
       command: extractDescription(request),
       args: extractArgs(request),
       reason: decision.reason,
       kind: request.kind,
     });
     return approved
       ? { kind: 'approved' }
       : { kind: 'denied-interactively-by-user' };
   }
   ```
   Pass `IPermissionGuard` + `IUserApprovalProvider` to `CopilotClient` constructor (or inject via `AgentSessionManager`).

9. **Extend `ApprovalRequest`** — Add optional `kind` field:
   ```typescript
   interface ApprovalRequest {
     readonly command: string;
     readonly args: string[];
     readonly reason: string;
     readonly kind?: 'exec' | 'shell' | 'write' | 'read' | 'url' | 'mcp';
   }
   ```

10. **Update `ExecTool`** — Use `IPermissionGuard.evaluateCommand()` instead of `ICommandSafetyGuard.evaluate()`.

**Acceptance Criteria:**
- [ ] `onStreamingEvent` fires for every delta token from the SDK
- [ ] `onToolEvent` fires for tool start/progress/complete
- [ ] `abort()` cancels an in-flight `sendMessage()` call
- [ ] SDK `onPermissionRequest` routes through `PermissionGuard`
- [ ] `PermissionGuard` handles all 5 SDK permission kinds (shell/read/write/url/mcp)
- [ ] Shell permissions reuse existing command pattern rules
- [ ] Read/write permissions respect workspace boundary + sensitive paths
- [ ] `approve` decisions route to `IUserApprovalProvider` (works with both CLI and future Web)
- [ ] All existing tests still pass (rename is backward-compatible)
- [ ] Unit tests for new permission kinds + SDK request evaluation
- [ ] Unit tests for streaming/abort callbacks using `MockCopilotClient`

**Estimated LOC:** ~300 (impl + types) + ~400 (tests)

---

## PBI-6.2: WebSocket Server, Protocol & Approval Bridge

**Goal:** HTTP + WebSocket server bound to `127.0.0.1`, implementing the chat protocol including interactive tool approval.

**Dependencies:** PBI-6.1

**New dependency:** `ws` (+ `@types/ws` in devDeps)

**New files:**
- `src/web/WebServer.ts` — Creates `http.Server`, serves static files, upgrades to WS
- `src/web/WebSocketHandler.ts` — Protocol logic, bridges WS ↔ `AgentSessionManager`
- `src/web/WebApprovalProvider.ts` — Implements `IUserApprovalProvider`, routes approvals through WS
- `src/web/types.ts` — Shared protocol message types (client↔server)

### Full Protocol (JSON over WS)

**Client → Server:**

| Type | Payload | Description |
|------|---------|-------------|
| `message` | `{ content: string }` | Send chat message |
| `abort` | `{}` | Cancel in-flight request |
| `approval_response` | `{ id: string, approved: boolean }` | Respond to approval request |

**Server → Client:**

| Type | Payload | Description |
|------|---------|-------------|
| `status` | `{ running, model }` | Connection init |
| `history` | `{ messages: {role, content}[] }` | Replay on connect |
| `delta` | `{ messageId, content }` | Streaming assistant token |
| `reasoning_delta` | `{ reasoningId, content }` | Streaming thinking token |
| `tool_start` | `{ callId, name, args? }` | Tool execution began |
| `tool_progress` | `{ callId, message }` | Tool status update |
| `tool_complete` | `{ callId, name, success, result? }` | Tool finished |
| `approval_request` | `{ id, command, args, reason, kind }` | Needs user decision |
| `response` | `{ content }` | Final complete assistant message |
| `notification` | `{ content, source }` | Async notification (sub-agent etc.) |
| `error` | `{ message }` | Error |

### WebApprovalProvider

Implements `IUserApprovalProvider` (same interface as `CLIApprovalProvider`):

```typescript
class WebApprovalProvider implements IUserApprovalProvider {
  // Pending approvals: id → { resolve, timer }
  // requestApproval() → sends approval_request over WS, returns Promise
  // handleApprovalResponse() → resolves the pending Promise
  // 60s timeout → auto-deny
}
```

Registered in DI container by `WebCommand` (replaces `CLIApprovalProvider`).

**Also wire SDK's `onPermissionRequest`:** Already handled in PBI-6.1 via the unified `PermissionGuard`. The `WebApprovalProvider` receives approval requests from the same pipeline — no SDK-specific logic needed here.

**Behaviour:**
- On WS connect: send `status` + `history` (replay from `getHistory()` / SDK `getMessages()`)
- On `message`: call `sessionManager.sendMessage()`, stream deltas via callbacks, send final `response`
- On `abort`: call `sessionManager.abort()`
- On `approval_request`: block the tool execution until user responds via `approval_response`
- Broadcast mode: all connected clients see the same stream. Concurrent `message` sends are queued/rejected.
- Approval requests broadcast to all clients; first response wins.
- Localhost only: bind `127.0.0.1`, add `Content-Security-Policy: default-src 'self' 'unsafe-inline'` on static files.

**Acceptance Criteria:**
- [ ] Server starts on configurable port, binds `127.0.0.1` only
- [ ] WS clients receive streamed deltas and final response
- [ ] History is sent on connect
- [ ] Abort stops in-flight request
- [ ] Approval requests are sent to browser and block until user responds
- [ ] Approval timeout (60s) auto-denies
- [ ] SDK `onPermissionRequest` approvals route through WS (via unified PermissionGuard from 6.1)
- [ ] Multiple WS clients receive broadcasts; first approval response wins
- [ ] Concurrent sends are rejected with error
- [ ] Unit tests with mock WS client + mock session manager

**Estimated LOC:** ~400 (impl) + ~350 (tests)

---

## PBI-6.3: Web UI (Single-File HTML)

**Goal:** Minimal, no-framework chat interface served as a single static HTML file with rich message rendering.

**Dependencies:** PBI-6.2

**New files:**
- `src/web/static/index.html` — HTML + inline CSS + inline JS
- `src/web/static/marked.min.js` — Markdown renderer (vendored, no CDN)

### Message Rendering

**User messages:**
- Right-aligned bubble, distinct background colour
- Plain text

**Assistant messages:**
- Left-aligned bubble, markdown rendered (via `marked`)
- Streamed incrementally — append delta tokens, re-render markdown on final `response`
- Code blocks in `<pre><code>` with copy button

**Thinking / Reasoning:**
- Rendered above/before the assistant message it belongs to
- *Italic*, muted/dimmed colour
- **Collapsed by default** — click header to expand
- Header: "Thinking..." while streaming → "Thought for Xs" when complete (track duration client-side)
- Content streams via `reasoning_delta` events

**Tool calls (collapsed by default):**
- Rendered inline within the assistant message flow as collapsible cards
- Header: icon + tool name + collapse toggle
- States:
  - ⏳ **Running** (spinner animation) — on `tool_start`
  - 🔧 **Progress** — `tool_progress` updates body text
  - ✅ **Success** / ❌ **Failed** — on `tool_complete`
- Body (when expanded): arguments + result (monospace, scrollable if long)
- Collapsed by default after completion

**Approval requests (expanded, blocks interaction):**
- Rendered as an **expanded, prominent card** — cannot be collapsed until resolved
- Shows: command, arguments, reason
- **Allow** and **Deny** buttons
- On click: sends `approval_response` over WS, card updates to show decision, then collapses
- Visual urgency: amber/yellow border, ⚠️ icon
- If no web clients connected when approval needed → timeout (server handles this)

### Other Features
- Message input: textarea + send button, Enter to send, Shift+Enter for newline
- Auto-scroll to bottom on new content (unless user has scrolled up)
- Dark theme default, light theme toggle (localStorage persistence)
- Desktop notifications via `Notification API` when tab is not focused
- Stop button visible during generation (sends `abort`)
- Connection status indicator (connected/disconnected/reconnecting)
- Auto-reconnect on WS disconnect (exponential backoff)

**Acceptance Criteria:**
- [ ] Assistant messages render markdown (headings, bold, code blocks, lists, links, tables)
- [ ] Thinking sections are collapsed, italic, expandable
- [ ] Tool calls render as collapsible cards with running/success/failed states
- [ ] Approval requests show expanded card with Allow/Deny buttons
- [ ] Approval response updates card and collapses it
- [ ] Chat renders streamed responses in real-time
- [ ] Page refresh restores conversation history (including tool call and thinking sections)
- [ ] Desktop notifications fire when tab is hidden
- [ ] Stop button aborts generation
- [ ] Works in Chrome, Firefox, Safari
- [ ] No external CDN dependencies (everything inline or served locally)
- [ ] Responsive layout (works at 400px–1920px width)

**Estimated LOC:** ~600 (HTML/CSS/JS)

---

## PBI-6.4: `web` CLI Command

**Goal:** New CLI command to start the web interface with proper DI wiring.

**Dependencies:** PBI-6.2, PBI-6.3

**New files:**
- `src/cli/commands/WebCommand.ts`

**Usage:**
```bash
openclaw-lite web                # Start on localhost:3210
openclaw-lite web --port 8080    # Custom port
openclaw-lite web --open          # Auto-open browser
openclaw-lite web --model gpt-5  # Model selection (same as start)
```

**Behaviour:**
1. Bootstrap application
2. **Register `WebApprovalProvider`** in DI container (replaces `CLIApprovalProvider`)
3. Create `AgentSessionManager` (same as `StartCommand`)
4. Initialize + start session (SDK `onPermissionRequest` already wired via `PermissionGuard` in 6.1)
5. Create `WebServer` with session manager + `WebApprovalProvider`
6. Start server, print URL to console
7. If `--open`, launch default browser (`xdg-open` / `open` / `start`)
8. Wait for SIGINT/SIGTERM → graceful shutdown (stop server + stop session)

**Acceptance Criteria:**
- [ ] `openclaw-lite web` starts server and prints URL
- [ ] `WebApprovalProvider` is registered (not `CLIApprovalProvider`)
- [ ] SDK `onPermissionRequest` approvals appear in web UI (via PermissionGuard pipeline)
- [ ] `--port` configures port
- [ ] `--open` launches default browser
- [ ] `--model` / `--temperature` / `--max-tokens` work (same as `start`)
- [ ] Ctrl+C shuts down cleanly (stops server, stops session)
- [ ] Registered in CLI router

**Estimated LOC:** ~150 (impl) + ~80 (tests)

---

## Phase Summary

| PBI | Description | Est. LOC | Dependencies |
|-----|-------------|----------|--------------|
| 6.1 | Streaming, abort & unified PermissionGuard | ~700 | None |
| 6.2 | WebSocket server, protocol & approval bridge | ~750 | 6.1 |
| 6.3 | Web UI (HTML) with rich message rendering | ~600 | 6.2 |
| 6.4 | `web` CLI command + DI wiring | ~230 | 6.2, 6.3 |
| **Total** | | **~2280** | |

### Execution Order
6.1 → 6.2 → 6.3 (can parallel with 6.4) → 6.4

### Future Enhancements (not in Phase 6)
- File upload / attachments via SDK `MessageOptions.attachments`
- Multiple session tabs
- Persistent themes/settings in localStorage
- Code syntax highlighting with highlight.js
- Session management (new/list/resume) from web UI
- Mobile-friendly PWA mode
- Keyboard shortcuts (Cmd+K for new conversation, etc.)
