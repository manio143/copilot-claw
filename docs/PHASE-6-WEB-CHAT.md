# Phase 6 — Web Chat Interface

Localhost-only web chat UI with WebSocket communication, streaming responses, and desktop notifications.

**Reference:** [RESEARCH-web-chat.md](./RESEARCH-web-chat.md)

---

## PBI-6.1: Streaming & Abort Callbacks on AgentSessionManager

**Goal:** Expose SDK streaming deltas, tool events, and abort through the session manager so any frontend (web, future TUI) can consume them.

**Changes:**

1. **`CopilotClient`** — Add `registerStreamingCallback(sessionId, cb)` parallel to existing `transcriptCallbacks`. In the `session.on()` handler, emit:
   - `assistant.message_delta` → `{ type: 'delta', messageId, content }`
   - `assistant.reasoning_delta` → `{ type: 'reasoning_delta', content }`
   - `tool.execution_start` → `{ type: 'tool_start', callId, name }`
   - `tool.execution_progress` → `{ type: 'tool_progress', callId, message }`
   - `tool.execution_complete` → `{ type: 'tool_complete', callId, name, success }`

2. **`IAgentSessionManager`** — Add to interface:
   ```typescript
   onStreamingEvent(callback: (event: StreamingEvent) => void): void;
   onToolEvent(callback: (event: ToolEvent) => void): void;
   abort(): Promise<Result<void, Error>>;
   ```

3. **`AgentSessionManager`** — Implement the above. `abort()` calls through to `CopilotClient` → `session.abort()`. Need to also expose `abort()` on `ICopilotClient`.

4. **Types** — New file `src/web/types.ts` (or `src/agent/domain/events/StreamingEvents.ts`):
   ```typescript
   export type StreamingEvent =
     | { type: 'delta'; messageId: string; content: string }
     | { type: 'reasoning_delta'; content: string };

   export type ToolEvent =
     | { type: 'tool_start'; callId: string; name: string }
     | { type: 'tool_progress'; callId: string; message: string }
     | { type: 'tool_complete'; callId: string; name: string; success: boolean };
   ```

**Acceptance Criteria:**
- [ ] `onStreamingEvent` fires for every delta token from the SDK
- [ ] `onToolEvent` fires for tool start/progress/complete
- [ ] `abort()` cancels an in-flight `sendMessage()` call
- [ ] All existing tests still pass (no breaking changes)
- [ ] Unit tests for new callbacks using `MockCopilotClient`

**Estimated LOC:** ~150 (impl + types) + ~200 (tests)

---

## PBI-6.2: WebSocket Server & Protocol

**Goal:** HTTP + WebSocket server bound to `127.0.0.1`, implementing the chat protocol.

**Dependencies:** PBI-6.1

**New dependency:** `ws` (+ `@types/ws` in devDeps)

**New files:**
- `src/web/WebServer.ts` — Creates `http.Server`, serves static files, upgrades to WS
- `src/web/WebSocketHandler.ts` — Protocol logic, bridges WS ↔ `AgentSessionManager`
- `src/web/types.ts` — Shared protocol message types (client↔server)

**Protocol (JSON over WS):**

| Direction | Type | Payload |
|-----------|------|---------|
| C→S | `message` | `{ content: string }` |
| C→S | `abort` | `{}` |
| S→C | `status` | `{ running, model }` |
| S→C | `history` | `{ messages: {role, content}[] }` |
| S→C | `delta` | `{ messageId, content }` |
| S→C | `reasoning_delta` | `{ content }` |
| S→C | `tool_start` | `{ callId, name }` |
| S→C | `tool_progress` | `{ callId, message }` |
| S→C | `tool_complete` | `{ callId, name, success }` |
| S→C | `response` | `{ content }` |
| S→C | `notification` | `{ content, source }` |
| S→C | `error` | `{ message }` |

**Behaviour:**
- On WS connect: send `status` + `history` (replay from `getHistory()` / SDK `getMessages()`)
- On `message`: call `sessionManager.sendMessage()`, stream deltas via callbacks, send final `response`
- On `abort`: call `sessionManager.abort()`
- Broadcast mode: all connected clients see the same stream. Concurrent `message` sends are queued/rejected.
- Localhost only: bind `127.0.0.1`, add `Content-Security-Policy: default-src 'self'` on static files.

**Acceptance Criteria:**
- [ ] Server starts on configurable port, binds `127.0.0.1` only
- [ ] WS clients receive streamed deltas and final response
- [ ] History is sent on connect
- [ ] Abort stops in-flight request
- [ ] Multiple WS clients receive broadcasts
- [ ] Concurrent sends are rejected with error
- [ ] Unit tests with mock WS client + mock session manager

**Estimated LOC:** ~300 (impl) + ~300 (tests)

---

## PBI-6.3: Web UI (Single-File HTML)

**Goal:** Minimal, no-framework chat interface served as a single static HTML file.

**Dependencies:** PBI-6.2

**New files:**
- `src/web/static/index.html` — HTML + inline CSS + inline JS

**Features:**
- Message input (textarea + send button, Enter to send, Shift+Enter for newline)
- Chat message list with user/assistant bubbles
- Streaming text render (append delta tokens as they arrive)
- Tool execution indicators (collapsible "Running exec..." badges)
- Thinking/reasoning indicator (expandable, dimmed text)
- Markdown rendering (ship `marked.min.js` as inline or sibling file)
- Code blocks with syntax highlighting (optional v1, use `<pre>` at minimum)
- Auto-scroll to bottom on new content (unless user has scrolled up)
- Dark theme default, light theme toggle
- Desktop notifications via `Notification API` when tab is not focused
- Stop button (sends `abort`) visible during generation
- Connection status indicator (WS connected/disconnected/reconnecting)
- Auto-reconnect on WS disconnect (exponential backoff)

**Acceptance Criteria:**
- [ ] Chat renders streamed responses in real-time
- [ ] Page refresh restores conversation history
- [ ] Desktop notifications fire when tab is hidden
- [ ] Stop button aborts generation
- [ ] Works in Chrome, Firefox, Safari
- [ ] No external CDN dependencies (everything inline or served locally)
- [ ] Responsive layout (works at 400px–1920px width)

**Estimated LOC:** ~400 (HTML/CSS/JS)

---

## PBI-6.4: `web` CLI Command

**Goal:** New CLI command to start the web interface.

**Dependencies:** PBI-6.2, PBI-6.3

**New files:**
- `src/cli/commands/WebCommand.ts`

**Usage:**
```bash
openclaw-lite web                # Start on localhost:3210
openclaw-lite web --port 8080    # Custom port
openclaw-lite web --open          # Auto-open browser (uses `open` or `xdg-open`)
openclaw-lite web --model gpt-5  # Model selection (same as start)
```

**Behaviour:**
1. Bootstrap + create `AgentSessionManager` (same as `StartCommand`)
2. Initialize + start session
3. Create `WebServer` with session manager
4. Start server, print URL to console
5. If `--open`, launch browser
6. Wait for SIGINT/SIGTERM → graceful shutdown (stop server + stop session)

**Acceptance Criteria:**
- [ ] `openclaw-lite web` starts server and prints URL
- [ ] `--port` configures port
- [ ] `--open` launches default browser
- [ ] `--model` / `--temperature` / `--max-tokens` work (same as `start`)
- [ ] Ctrl+C shuts down cleanly
- [ ] Registered in CLI router

**Estimated LOC:** ~120 (impl) + ~80 (tests)

---

## Phase Summary

| PBI | Description | Est. LOC | Dependencies |
|-----|-------------|----------|--------------|
| 6.1 | Streaming & abort callbacks | ~350 | None |
| 6.2 | WebSocket server & protocol | ~600 | 6.1 |
| 6.3 | Web UI (HTML) | ~400 | 6.2 |
| 6.4 | `web` CLI command | ~200 | 6.2, 6.3 |
| **Total** | | **~1550** | |

### Execution Order
6.1 → 6.2 → 6.3 (can parallel with 6.4) → 6.4

### Future Enhancements (not in Phase 6)
- File upload / attachments
- Multiple session tabs
- Persistent themes/settings in localStorage
- Code syntax highlighting with highlight.js
- Session management (new/list/resume) from web UI
- Mobile-friendly PWA mode
