# Test Plan: PBI-6.1 Streaming, Abort & Unified PermissionGuard

## Functional Core Tests

### File: `tests/unit/tools/builtin/PermissionGuard.test.ts`
1. **Shell permission delegates to command rules**
   - Input: `{ kind: 'shell', command: 'ls -la' }`
   - Expected: action `allow` (read-only command)
   - Validates: shell kind uses existing command rule pipeline.

2. **Read permission allows workspace paths**
   - Input: `{ kind: 'read', path: '<workspace>/README.md' }`
   - Expected: action `allow`
   - Validates: workspace boundary allow.

3. **Read permission blocks sensitive paths**
   - Input: `{ kind: 'read', path: '/etc/shadow' }`
   - Expected: action `block`
   - Validates: sensitive path protection.

4. **Read permission approves outside workspace**
   - Input: `{ kind: 'read', path: '/var/log/system.log' }`
   - Expected: action `approve`
   - Validates: outside workspace requires approval.

5. **Write permission allows workspace paths**
   - Input: `{ kind: 'write', path: '<workspace>/tmp/out.txt' }`
   - Expected: action `allow`

6. **Write permission blocks system paths**
   - Input: `{ kind: 'write', path: '/etc/hosts' }`
   - Expected: action `block`

7. **Write permission approves outside workspace**
   - Input: `{ kind: 'write', path: '/var/tmp/data.txt' }`
   - Expected: action `approve`

8. **URL permission routes to approval**
   - Input: `{ kind: 'url', url: 'https://example.com' }`
   - Expected: action `approve`

9. **MCP permission allows configured servers**
   - Input: `{ kind: 'mcp', serverName: 'trusted', toolName: 'search' }`
   - Expected: action `allow`

10. **MCP permission approves unknown servers**
    - Input: `{ kind: 'mcp', serverName: 'unknown', toolName: 'search' }`
    - Expected: action `approve`

## Integration Tests (Imperative Shell)

### File: `tests/unit/agent/application/AgentSessionManager.test.ts`
1. **Streaming event callback fires**
   - Setup: MockCopilotClient with registerStreamingCallback storing callback
   - Trigger: invoke stored callback with `{ type: 'delta', ... }`
   - Expected: onStreamingEvent handler called with same event.

2. **Tool event callback fires**
   - Trigger: invoke stored callback with `{ type: 'tool_start', ... }`
   - Expected: onToolEvent handler called with same event.

3. **Abort propagates to CopilotClient**
   - Setup: mock abortSession returns Result.ok
   - Expected: manager.abort() calls client.abortSession with current session id.

## Test Fixtures Required
- None (use mock logger, workspace path string, mock copilot client)

## Edge Cases
- Unknown SDK permission kind → action `approve` with reason
- Missing request fields (no path/url/command) → defensive defaults

## Notes
- Existing CommandSafetyGuard tests remain valid to ensure backward compatibility.
- Update MockCopilotClient to support registerStreamingCallback and abortSession.
