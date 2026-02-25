# Test Plan: PBI-6.2 WebSocket Server, Protocol & Approval Bridge

## Functional Core Tests

### File: `tests/unit/web/WebApprovalProvider.test.ts`
1. **Approval request broadcasts and resolves**
   - Input: `requestApproval({ command, args, reason, kind })`
   - Expected: approval_request message sent to listener with generated id and kind.
   - Action: call `handleApprovalResponse(id, true)`
   - Expected: Promise resolves `true` and pending entry cleared.

2. **Approval timeout auto-denies**
   - Input: `requestApproval(...)` with fake timers
   - Expected: Promise resolves `false` after 60s timeout.

### File: `tests/unit/web/WebSocketHandler.test.ts`
1. **Status + history sent on connect**
   - Setup: session manager returns history with user/assistant messages.
   - Expected: first message `status`, second message `history` with same content.

2. **Streaming/tool events broadcast to all clients**
   - Setup: connect two clients and trigger stored streaming/tool callbacks.
   - Expected: both clients receive `delta` and `tool_start` messages.

3. **Client message triggers sendMessage + response broadcast**
   - Input: client sends `{ type: 'message', content: 'hi' }`.
   - Expected: session manager called, `response` broadcast to clients.

4. **Concurrent message sends rejected**
   - Setup: hold sendMessage promise pending.
   - Input: send second `message` while first pending.
   - Expected: sender receives `error` with busy message.

5. **Abort routes to session manager**
   - Input: client sends `{ type: 'abort' }`.
   - Expected: `abort()` invoked; error sent if failure.

6. **Approval response routed to provider**
   - Setup: provider has pending approval.
   - Input: client sends `{ type: 'approval_response', id, approved }`.
   - Expected: provider resolves and no error sent.

## Integration Tests
- None required for network I/O (handled with WebSocket handler unit tests + fakes).

## Test Fixtures Required
- Fake WebSocket client that captures sent messages.
- Mock IAgentSessionManager with controllable callbacks.

## Edge Cases
- Invalid JSON payload → error message.
- Unknown approval id → error message.
- History retrieval failure → error message.
