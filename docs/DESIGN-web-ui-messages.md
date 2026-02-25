# Web UI Design — Message Rendering & Approval Flow

## Message Types in the Chat

### 1. User Messages
- Right-aligned bubble, distinct background
- Plain text (no markdown rendering needed)

### 2. Assistant Messages
- Left-aligned bubble
- **Markdown rendered** (headings, bold, code blocks, lists, links, tables)
- Streamed incrementally via `delta` events
- Final `response` event commits the authoritative text

### 3. Thinking / Reasoning
- Rendered **above** the assistant message it belongs to (or inline, collapsible)
- *Italicized*, dimmed/muted color
- **Collapsed by default** — click to expand
- Streamed via `reasoning_delta` events
- Label: "Thinking..." while streaming, "Thought for Xs" when complete

### 4. Tool Calls (collapsed by default)
Each tool execution renders as a collapsible card **within** the assistant message flow:

```
┌─ 🔧 exec ──────────────────────── ▶ (collapsed)
│  Command: ls -la /home/user
└─────────────────────────────────────
```

Expanded:
```
┌─ 🔧 exec ──────────────────────── ▼
│  Command: ls -la /home/user
│  ─────────────────────────────────
│  total 48
│  drwxr-xr-x  6 user user 4096 ...
│  ...
│  ─────────────────────────────────
│  ✅ Completed in 120ms
└─────────────────────────────────────
```

**Visual states:**
- ⏳ Pending (spinner) — `tool_start` received
- 🔧 Running — `tool_progress` updates
- ✅ Success — `tool_complete` with `success: true`
- ❌ Failed — `tool_complete` with `success: false`
- ⚠️ Awaiting approval — needs user interaction (see below)

### 5. Approval Requests (interactive)
When a tool requires approval, the UI shows an **expanded, non-collapsible card** with action buttons:

```
┌─ ⚠️ Approval Required ──────────────────────
│  
│  Command: sudo apt-get install jq
│  Reason:  "sudo" requires user approval
│  
│  ┌──────────┐  ┌──────────┐
│  │ ✅ Allow  │  │ ❌ Deny   │
│  └──────────┘  └──────────┘
└──────────────────────────────────────────────
```

This blocks the agent until the user responds. Once approved/denied, the card updates to show the decision and collapses.

---

## Approval Flow Architecture

There are **two** approval systems to support:

### A. Custom Safety Guard (our `exec` tool)
- `CommandSafetyGuard` evaluates → returns `action: 'approve'`
- `ExecTool` calls `IUserApprovalProvider.requestApproval({ command, args, reason })`
- CLI implements this with readline y/n prompt
- **Web needs:** `WebApprovalProvider` implementing `IUserApprovalProvider`

### B. SDK Permission System (SDK built-in tools)
- SDK calls `onPermissionRequest(request)` handler on session config
- Request contains `{ kind: 'shell'|'write'|'read'|'mcp'|'url', ... }`
- Returns `{ kind: 'approved'|'denied-...' }`
- **Currently not wired** — SDK uses defaults (probably auto-approve for most)
- **Web needs:** Wire `onPermissionRequest` in session config, route to web UI

### Unified Approach: `IUserApprovalProvider` Becomes the Web Bridge

The `IUserApprovalProvider` interface is already the right abstraction. For the web:

```typescript
class WebApprovalProvider implements IUserApprovalProvider {
  constructor(private readonly handler: WebSocketHandler) {}

  async requestApproval(request: ApprovalRequest): Promise<boolean> {
    // 1. Send approval request to browser via WS
    // 2. Return a Promise that resolves when user clicks Allow/Deny
    // 3. Timeout after 60s → deny
    return this.handler.requestApproval(request);
  }
}
```

For the SDK's `onPermissionRequest`, we add a handler in session creation that converts SDK permission requests → `IUserApprovalProvider` calls (or a parallel WS protocol message).

### Protocol Extension for Approvals

#### Server → Client
```jsonc
{
  "type": "approval_request",
  "id": "req-uuid-123",
  "command": "sudo apt-get install jq",
  "args": ["apt-get", "install", "jq"],
  "reason": "\"sudo\" requires user approval",
  "kind": "exec"  // or "shell", "write", "read", "mcp", "url" for SDK permissions
}
```

#### Client → Server
```jsonc
{
  "type": "approval_response",
  "id": "req-uuid-123",
  "approved": true
}
```

### Implementation: Promise-based Approval Bridge

```typescript
class WebApprovalProvider implements IUserApprovalProvider {
  private pendingApprovals = new Map<string, {
    resolve: (approved: boolean) => void;
    timer: NodeJS.Timeout;
  }>();

  async requestApproval(request: ApprovalRequest): Promise<boolean> {
    const id = randomUUID();
    
    // Send to all connected WS clients
    this.broadcast({
      type: 'approval_request',
      id,
      command: request.command,
      args: request.args,
      reason: request.reason,
      kind: 'exec',
    });

    // Wait for response (or timeout)
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingApprovals.delete(id);
        resolve(false); // Timeout → deny
      }, 60_000);

      this.pendingApprovals.set(id, { resolve, timer });
    });
  }

  handleApprovalResponse(id: string, approved: boolean): void {
    const pending = this.pendingApprovals.get(id);
    if (pending) {
      clearTimeout(pending.timer);
      this.pendingApprovals.delete(id);
      pending.resolve(approved);
    }
  }
}
```

---

## Updated WS Protocol (Complete)

### Client → Server
| Type | Payload | Description |
|------|---------|-------------|
| `message` | `{ content }` | Send chat message |
| `abort` | `{}` | Cancel in-flight request |
| `approval_response` | `{ id, approved }` | Respond to approval request |

### Server → Client
| Type | Payload | Description |
|------|---------|-------------|
| `status` | `{ running, model }` | Connection init |
| `history` | `{ messages }` | Replay on connect |
| `delta` | `{ messageId, content }` | Streaming token |
| `reasoning_delta` | `{ reasoningId, content }` | Thinking token |
| `tool_start` | `{ callId, name, args? }` | Tool execution began |
| `tool_progress` | `{ callId, message }` | Tool status update |
| `tool_complete` | `{ callId, name, success, result? }` | Tool finished |
| `approval_request` | `{ id, command, args, reason, kind }` | Needs user decision |
| `response` | `{ content }` | Final assistant message |
| `notification` | `{ content, source }` | Async (sub-agent etc.) |
| `error` | `{ message }` | Error |

---

## CSS Sketch (Message Layout)

```
.chat-container
  .message.user
    .bubble  → right-aligned, blue-ish bg

  .message.assistant
    .thinking  → collapsed, italic, muted
      .thinking-header  → "Thought for 3s" ▶
      .thinking-content → hidden by default
    .tool-call  → collapsed card
      .tool-header  → "🔧 exec" ▶
      .tool-body  → hidden by default, monospace
    .tool-call.approval  → expanded, non-collapsible until resolved
      .tool-header  → "⚠️ Approval Required"
      .tool-body  → command + reason + buttons
    .bubble  → left-aligned, dark bg, markdown rendered
```

---

## Impact on PBIs

### PBI-6.1 — Add to scope:
- `abort()` on `IAgentSessionManager` + `ICopilotClient`
- `onStreamingEvent()` and `onToolEvent()` callbacks

### PBI-6.2 — Add to scope:
- `WebApprovalProvider` implementing `IUserApprovalProvider`
- Approval request/response protocol messages
- Wire `WebApprovalProvider` into DI container (replaces `CLIApprovalProvider` when in web mode)
- Optionally: wire SDK's `onPermissionRequest` → same approval bridge

### PBI-6.3 — Add to scope:
- Approval request UI (card with Allow/Deny buttons)
- Thinking sections (collapsible, italic)
- Tool call cards (collapsible, with states)
- Distinct rendering for each message type

### PBI-6.4 — Add to scope:
- Register `WebApprovalProvider` instead of `CLIApprovalProvider` when `web` command runs
