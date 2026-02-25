# Research: Web Chat Interface for openclaw-lite

## Goal
Add a localhost-only web chat UI with WebSocket communication, replacing/augmenting the current CLI REPL. Support streaming responses and new message notifications.

---

## Architecture Overview

```
┌─────────────┐  WebSocket  ┌──────────────┐  sendMessage()  ┌─────────────────────┐
│  Browser UI  │◄──────────►│  WebServer    │◄──────────────►│  AgentSessionManager │
│  (localhost) │            │  (Express+WS) │                │  (existing)          │
└─────────────┘            └──────────────┘                └─────────────────────┘
```

### Key Insight
The existing `AgentSessionManager` already has everything needed:
- `sendMessage(text)` → returns final response
- `injectMessage(content, source)` → system-injected messages  
- `onAsyncResponse(callback)` → notifications for sub-agent completions
- SDK emits **streaming deltas** via `assistant.message_delta` events

The web server is a thin adapter layer — no changes to core agent logic.

---

## Design

### 1. WebServer (new module: `src/web/`)

**Technology choices:**
- **No Express needed** — Node's built-in `http` module + `ws` library (1 dependency)
- **`ws`** — minimal, battle-tested WebSocket library (already used by `vscode-jsonrpc` transitive dep)
- Static file serving for the HTML/CSS/JS UI (single file, no bundler)

**Binding:**
- `127.0.0.1` only (not `0.0.0.0`) — localhost security
- Default port: `3210` (configurable via `--port`)

### 2. WebSocket Protocol

Simple JSON messages over a single WS connection:

#### Client → Server
```jsonc
// Send a chat message
{ "type": "message", "content": "Hello" }

// Abort current request
{ "type": "abort" }
```

#### Server → Client
```jsonc
// Streaming token delta
{ "type": "delta", "content": "Hello" }

// Final complete message
{ "type": "response", "content": "Hello, how can I help?" }

// Tool execution events (for status indicators)
{ "type": "tool_start", "name": "exec", "callId": "abc" }
{ "type": "tool_complete", "name": "exec", "callId": "abc", "success": true }

// Async notification (sub-agent completion, injected message)
{ "type": "notification", "content": "...", "source": "sub-agent-1" }

// Error
{ "type": "error", "message": "Session not running" }

// Session status
{ "type": "status", "running": true, "model": "gpt-5" }
```

### 3. Streaming Integration

The Copilot SDK already emits `assistant.message_delta` events with `deltaContent`. Currently these are captured in `CopilotClient` via `session.on()` but only the transcript callback gets them.

**Approach:** Add a new callback mechanism (parallel to `transcriptCallbacks`) or extend the existing one:

```typescript
// In CopilotClient, the session.on() handler already sees all events.
// Add a streaming callback alongside transcript:
if (event.type === 'assistant.message_delta') {
  this.emitStreamingEvent(sessionId, {
    type: 'delta',
    content: event.data.deltaContent,
    messageId: event.data.messageId,
  });
}
```

Then in `AgentSessionManager`, expose a `onStreamingEvent(callback)` method that the WebServer subscribes to.

**Alternative (simpler):** The WebServer registers a transcript callback on `AgentSessionManager` and filters for delta events. Since `registerTranscriptCallback` is per-session on `CopilotClient`, we'd need to expose it up through the session manager.

### 4. UI (single HTML file)

Minimal, no-framework approach:
- Single `index.html` with inline CSS + JS
- Markdown rendering via a small library (e.g., `marked` from CDN, or ship it)
- Auto-scroll, input box at bottom
- Visual indicators: typing/thinking, tool execution
- **Desktop notifications** via `Notification API` (browser-native, no extra deps)
- Dark/light theme toggle

### 5. New CLI Command: `web`

```bash
openclaw-lite web              # Start web UI on localhost:3210
openclaw-lite web --port 8080  # Custom port
openclaw-lite web --open       # Auto-open browser
```

Internally: creates `AgentSessionManager` (same as `StartCommand`), then starts `WebServer` instead of REPL.

---

## Implementation Plan

### Files to create:
```
src/web/
  WebServer.ts          # HTTP server + WebSocket handler
  WebSocketHandler.ts   # WS message protocol + session bridge
  static/
    index.html          # Single-file UI (HTML+CSS+JS)
src/cli/commands/
  WebCommand.ts         # CLI command to start web mode
```

### Files to modify:
```
src/agent/infrastructure/CopilotClient.ts
  → Add streaming event callback (onStreamingEvent)
  
src/agent/application/AgentSessionManager.ts  
  → Expose onStreamingEvent() pass-through
  → Expose onToolEvent() for tool start/complete indicators

src/agent/domain/interfaces/IAgentSessionManager.ts
  → Add onStreamingEvent to interface

src/cli.ts
  → Register WebCommand
```

### Dependencies:
```json
{
  "ws": "^8.18.0"     // WebSocket server (likely already transitive)
  // "@types/ws" in devDeps
}
```

Check if `ws` is already available:
- `vscode-jsonrpc` (used by copilot-sdk) may use `ws` internally
- If so, no new dependency needed

---

## Detailed Component Design

### WebServer.ts

```typescript
interface WebServerConfig {
  port: number;
  host: string;  // always '127.0.0.1'
  staticDir: string;
}

class WebServer {
  constructor(
    private sessionManager: IAgentSessionManager,
    private config: WebServerConfig,
    private logger: ILogger
  ) {}

  async start(): Promise<void> {
    // 1. Create HTTP server (serves static/index.html)
    // 2. Create WebSocket server on same port
    // 3. Wire up session manager callbacks
  }

  async stop(): Promise<void> { ... }
}
```

### WebSocketHandler.ts

```typescript
class WebSocketHandler {
  constructor(
    private sessionManager: IAgentSessionManager,
    private logger: ILogger
  ) {
    // Subscribe to streaming events
    sessionManager.onStreamingEvent((event) => {
      this.broadcast({ type: 'delta', content: event.content });
    });

    // Subscribe to async responses (sub-agent completions)
    sessionManager.onAsyncResponse((response, source) => {
      this.broadcast({ type: 'notification', content: response, source });
    });
  }

  handleMessage(ws: WebSocket, data: string): void {
    const msg = JSON.parse(data);
    switch (msg.type) {
      case 'message':
        this.handleUserMessage(ws, msg.content);
        break;
      case 'abort':
        // Future: session.abort()
        break;
    }
  }

  private async handleUserMessage(ws: WebSocket, content: string): Promise<void> {
    // Deltas stream via the callback above
    const result = await this.sessionManager.sendMessage(content);
    if (result.isSuccess()) {
      ws.send(JSON.stringify({ type: 'response', content: result.getValue() }));
    } else {
      ws.send(JSON.stringify({ type: 'error', message: result.getError().message }));
    }
  }
}
```

### Streaming Event Flow

```
User types message in browser
  → WS: { type: "message", content: "..." }
    → WebSocketHandler.handleUserMessage()
      → sessionManager.sendMessage("...")
        → CopilotClient.sendMessage() → session.sendAndWait()
          → SDK emits assistant.message_delta events
            → CopilotClient.session.on() handler
              → streamingCallback(delta)
                → WebSocketHandler.broadcast({ type: "delta", ... })
                  → WS to browser (renders incrementally)
          → SDK emits tool.execution_start
            → CopilotClient.session.on() handler  
              → streamingCallback(tool_start)
                → browser shows "Running exec..."
          → SDK emits tool.execution_complete
            → streamingCallback(tool_complete)
          → sendAndWait() resolves
        → returns final response
      → WS: { type: "response", content: "final text" }
```

### Desktop Notifications (Browser-side)

```javascript
// In index.html JS
if (document.hidden && Notification.permission === 'granted') {
  new Notification('openclaw-lite', { 
    body: truncate(message, 100),
    icon: '/favicon.ico'
  });
}

// Request permission on first load
if (Notification.permission === 'default') {
  Notification.requestPermission();
}
```

---

## Security Considerations

1. **Localhost only** — bind to `127.0.0.1`, never `0.0.0.0`
2. **No authentication needed** (localhost assumption — same as CLI)
3. **CORS not needed** (same-origin, served from same server)
4. **CSP headers** — restrict to self only
5. **No file upload** — text-only for v1

---

## Multi-client Handling

Options:
1. **Single client** (v1) — reject additional WS connections, or broadcast to all
2. **Broadcast to all** (simple) — all connected browsers see the same conversation
3. **Session per connection** — complex, defer

**Recommendation:** Broadcast mode for v1. Multiple browser tabs see the same session. Only one can send at a time (server queues or rejects concurrent sends).

---

## Alternatives Considered

### 1. Server-Sent Events (SSE) instead of WebSocket
- Pro: Simpler, works over HTTP
- Con: Unidirectional (need separate POST for sending), no natural bidirectional protocol
- **Verdict:** WebSocket is cleaner for bidirectional chat

### 2. Full framework (React/Vue/Svelte)
- Pro: Rich UI
- Con: Build step, bundler complexity, way overkill for a dev tool
- **Verdict:** Single HTML file with vanilla JS. Can always upgrade later.

### 3. Using the SDK's `cliUrl` option for remote connection
- The SDK supports `CopilotClient({ cliUrl: "localhost:PORT" })` — connecting to an existing CLI server over TCP
- Could run the CLI server separately and connect both CLI and web UI to it
- **Verdict:** Interesting but more complex. The simpler approach (shared `AgentSessionManager`) is better for v1.

### 4. Using SDK's `streaming: true` SessionConfig option
- The SDK has a `streaming?: boolean` field in SessionConfig
- When enabled, likely changes how `sendAndWait` behaves
- Worth investigating, but delta events already work via `session.on()`

---

## Estimated Effort

| Component | Effort |
|-----------|--------|
| `WebServer.ts` + `WebSocketHandler.ts` | ~200 LOC |
| `WebCommand.ts` | ~80 LOC |
| Streaming callbacks (CopilotClient + ASM) | ~50 LOC |
| `index.html` (UI) | ~300 LOC |
| Tests | ~400 LOC |
| **Total** | **~1000 LOC** |

Timeline: ~1 PBI (Phase 6 feature)

---

## Research Findings

### `ws` Dependency
- **Not available transitively.** The SDK uses `vscode-jsonrpc` over stdio/TCP (raw Node streams), not WebSockets.
- `ws` must be added as a direct dependency (~60KB, zero sub-dependencies).
- `@types/ws` in devDependencies.

### SDK `streaming` Config Option
- `SessionConfig.streaming?: boolean` is passed through to the CLI server at session creation.
- The SDK already emits `assistant.message_delta` events regardless of this flag (via `session.on()`).
- The `streaming` flag likely controls whether the CLI server requests streaming from the LLM provider. It may already default to `true` (the TUI needs it). Worth enabling explicitly for web mode, but **delta events work either way** based on the event schema.

### Conversation History Recovery (Page Refresh)
- `session.getMessages()` calls `session.getMessages` RPC → returns `SessionEvent[]` from persisted event log.
- Events include `user.message` (with `data.content`) and `assistant.message` (with `data.content`).
- **On WS connect:** replay these events to rebuild the conversation in the browser. Filter for `user.message` and `assistant.message` types only.
- This is exposed via `ICopilotClient.getMessages()` already — just need to pipe it through `AgentSessionManager`.

### Abort Support
- `CopilotSession.abort()` exists — sends `session.abort` RPC to the CLI server.
- Can wire up a `cancel` WS message → `session.abort()` for stopping long-running requests.
- Need to expose `abort()` through `AgentSessionManager` → `ICopilotClient` → SDK session.

### Delta Event Format (from SDK schema)
```typescript
// assistant.message_delta
{
  type: "assistant.message_delta",
  data: {
    messageId: string,
    deltaContent: string,           // The streaming token(s)
    totalResponseSizeBytes?: number,
    parentToolCallId?: string       // If response is within a tool call
  }
}

// assistant.reasoning_delta (thinking tokens)
{
  type: "assistant.reasoning_delta",
  data: {
    reasoningId: string,
    deltaContent: string
  }
}
```

Both are marked `ephemeral: true` — not persisted to event log, only available via live `session.on()` callbacks.

### Tool Execution Events (already in SDK)
```typescript
// tool.execution_start → show "Running read_file..." in UI
// tool.execution_progress → intermediate status text
// tool.execution_complete → done, show result summary
```

These are already captured in `CopilotClient.session.on()`. Just need to forward them.

---

## Refined Design Decisions

### History on Connect
When a WS client connects:
1. Send `{ type: "status", running: true, model: "gpt-5" }`
2. Send `{ type: "history", messages: [...] }` with replayed user/assistant messages
3. Client renders the full conversation, then listens for new events

### Abort Flow
```
Browser clicks "Stop" → WS: { type: "abort" }
  → WebSocketHandler calls sessionManager.abort()
    → CopilotClient gets underlying session → session.abort()
      → SDK sends session.abort RPC
      → sendAndWait() rejects or resolves early
```

Need to add `abort()` to `IAgentSessionManager` interface and implementation.

### Streaming: `sendAndWait()` Still Works
The call flow is:
1. `sendMessage()` calls `sendAndWait()` which **blocks** until `session.idle`
2. Meanwhile, `session.on()` fires `assistant.message_delta` events
3. These deltas are forwarded to the browser via WS in real-time
4. When `sendAndWait()` resolves, we send `{ type: "response", ... }` as confirmation

The browser renders deltas incrementally. The final `response` message acts as a "commit" — the browser can replace its streamed content with the authoritative final text (handles edge cases where deltas might be incomplete).

---

## Updated Protocol

#### Client → Server
```jsonc
{ "type": "message", "content": "Hello" }
{ "type": "abort" }
{ "type": "ping" }    // keepalive
```

#### Server → Client
```jsonc
// Connection init
{ "type": "status", "running": true, "model": "gpt-5" }
{ "type": "history", "messages": [
  { "role": "user", "content": "..." },
  { "role": "assistant", "content": "..." }
]}

// Streaming
{ "type": "delta", "messageId": "abc", "content": "token" }
{ "type": "reasoning_delta", "content": "thinking..." }

// Tool execution
{ "type": "tool_start", "name": "exec", "callId": "abc" }
{ "type": "tool_progress", "callId": "abc", "message": "Running..." }
{ "type": "tool_complete", "callId": "abc", "name": "exec", "success": true }

// Final response (authoritative)
{ "type": "response", "content": "full final text" }

// Async notifications
{ "type": "notification", "content": "...", "source": "sub-agent-1" }

// Errors
{ "type": "error", "message": "..." }

// Keepalive
{ "type": "pong" }
```

---

## Updated Implementation Plan

### New interfaces needed on AgentSessionManager:

```typescript
// Add to IAgentSessionManager
abort(): Promise<Result<void, Error>>;
getHistory(): Promise<Result<Message[], Error>>;  // already exists
onStreamingEvent(callback: (event: StreamingEvent) => void): void;
onToolEvent(callback: (event: ToolEvent) => void): void;
```

### StreamingEvent type:
```typescript
type StreamingEvent = 
  | { type: 'delta'; messageId: string; content: string }
  | { type: 'reasoning_delta'; content: string };
```

### Changes to CopilotClient:
```typescript
// Add parallel to transcriptCallbacks:
private streamingCallbacks = new Map<string, (event: StreamingEvent) => void>();

registerStreamingCallback(sessionId: string, cb: (event: StreamingEvent) => void): void;

// In session.on() handler, add:
if (event.type === 'assistant.message_delta') {
  this.emitStreamingEvent(sessionId, {
    type: 'delta',
    messageId: event.data.messageId,
    content: event.data.deltaContent,
  });
}
if (event.type === 'assistant.reasoning_delta') {
  this.emitStreamingEvent(sessionId, {
    type: 'reasoning_delta',
    content: event.data.deltaContent,
  });
}
```

---

## Open Questions (Remaining)

1. **Should the web command share the session with CLI?**  
   Could run both REPL + web server simultaneously (same `AgentSessionManager`). Nice for debugging but adds complexity. Defer — separate commands for v1.

2. **Markdown rendering library?**  
   Options: `marked` (~40KB from CDN), `markdown-it` (~100KB), or `showdown`. Or just ship `marked.min.js` as a static asset to avoid CDN dependency. Recommend shipping it.

3. **Code syntax highlighting?**  
   `highlight.js` from CDN or bundled. Nice-to-have for v1, not critical.
