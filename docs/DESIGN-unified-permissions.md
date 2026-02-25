# Design: Unified Permission Pipeline

## Current State

Two separate permission flows that don't talk to each other:

```
SDK built-in tools (read_file, write, shell, etc.)
  → SDK's onPermissionRequest handler
  → NOT WIRED → auto-denied

Our custom tools (exec)
  → CommandSafetyGuard → IUserApprovalProvider (CLI y/n prompt)
```

## Proposed: Single Pipeline

```
ALL tool permission requests
  ↓
┌──────────────────────────────────┐
│  PermissionGuard (extended)      │  ← renamed/extended from CommandSafetyGuard
│                                  │
│  1. Pattern rules (fast)         │  ← allow/block/approve
│  2. LLM fallback (optional)     │
│  3. → IUserApprovalProvider      │  ← CLI (readline) or Web (WS buttons)
└──────────────────────────────────┘
```

### SDK `onPermissionRequest` → PermissionGuard → IUserApprovalProvider

```typescript
// In CopilotClient or AgentSessionManager, wire the SDK handler:
onPermissionRequest: async (request, { sessionId }) => {
  const decision = await permissionGuard.evaluateSDKRequest(request);
  
  switch (decision.action) {
    case 'allow':
      return { kind: 'approved' };
    case 'block':
      return { kind: 'denied-by-rules', rules: [{ reason: decision.reason }] };
    case 'approve':
      const approved = await approvalProvider.requestApproval({
        command: extractCommand(request),
        args: extractArgs(request),
        reason: decision.reason,
        kind: request.kind,  // 'shell' | 'write' | 'read' | 'mcp' | 'url'
      });
      return approved
        ? { kind: 'approved' }
        : { kind: 'denied-interactively-by-user' };
  }
}
```

## Extending the Safety Guard

### Current: `CommandSafetyGuard` (exec-only)

```typescript
interface ICommandSafetyGuard {
  evaluate(command, args, context, options?): Promise<SafetyDecision>;
}
```

### Proposed: `PermissionGuard` (all operations)

```typescript
interface IPermissionGuard {
  // Existing: evaluate shell commands (used by ExecTool)
  evaluateCommand(command, args, context, options?): Promise<SafetyDecision>;
  
  // New: evaluate SDK permission requests
  evaluateSDKRequest(request: SDKPermissionRequest): Promise<SafetyDecision>;
}

// SDK permission request (mapped from SDK's PermissionRequest)
interface SDKPermissionRequest {
  kind: 'shell' | 'write' | 'read' | 'mcp' | 'url';
  // Extra fields vary by kind:
  command?: string;       // shell
  path?: string;          // read, write
  url?: string;           // url
  serverName?: string;    // mcp
  toolName?: string;      // mcp
  [key: string]: unknown; // catch-all for undocumented fields
}
```

### Rule Extensions by Kind

**`shell`** — Reuse existing command pattern rules (ALWAYS_ALLOW, ALWAYS_BLOCK, APPROVAL_COMMANDS). This is exactly what `CommandSafetyGuard` already does.

**`read`** — New rules:
- Allow: workspace files, `/tmp`, common paths
- Block: `/etc/shadow`, `/etc/passwd`, sensitive paths (already in SENSITIVE_PATHS)
- Approve: anything outside workspace

**`write`** — New rules:
- Allow: workspace files
- Block: system paths (`/etc`, `/usr`, `/bin`)
- Approve: anything outside workspace

**`url`** — New rules:
- Allow: localhost, known safe domains?
- Approve: all external URLs (prevents data exfiltration)

**`mcp`** — New rules:
- Allow: configured MCP servers (they're explicitly trusted)
- Block: unknown servers
- Approve: edge cases

### Implementation Approach

Rename `CommandSafetyGuard` → `PermissionGuard`, keep backward compat:

```typescript
class PermissionGuard implements IPermissionGuard {
  // Existing method, now delegates to evaluateCommand
  async evaluate(command, args, context, options?) {
    return this.evaluateCommand(command, args, context, options);
  }

  async evaluateCommand(command, args, context, options?): Promise<SafetyDecision> {
    // ... existing CommandSafetyGuard logic unchanged ...
  }

  async evaluateSDKRequest(request: SDKPermissionRequest): Promise<SafetyDecision> {
    switch (request.kind) {
      case 'shell':
        return this.evaluateShellPermission(request);
      case 'read':
        return this.evaluateReadPermission(request);
      case 'write':
        return this.evaluateWritePermission(request);
      case 'url':
        return this.evaluateUrlPermission(request);
      case 'mcp':
        return this.evaluateMcpPermission(request);
      default:
        return { action: 'approve', reason: `Unknown permission kind: ${request.kind}` };
    }
  }

  private async evaluateShellPermission(request: SDKPermissionRequest): Promise<SafetyDecision> {
    // Extract command from SDK request, delegate to existing evaluateCommand()
    const command = request.command || '';
    const parsed = parseCommandLine(command);
    return this.evaluateCommand(parsed.command, parsed.args, this.defaultContext, {
      rawCommand: command,
      allowShell: true,
    });
  }

  private async evaluateReadPermission(request: SDKPermissionRequest): Promise<SafetyDecision> {
    const filePath = request.path || '';
    // Check sensitive paths
    for (const sensitive of SENSITIVE_PATHS) { ... }
    // Allow within workspace
    if (this.isInsideWorkspace(filePath)) return { action: 'allow', ... };
    // Approve anything else
    return { action: 'approve', reason: `Read outside workspace: ${filePath}` };
  }

  // ... similar for write, url, mcp ...
}
```

### IUserApprovalProvider — Extended Request

```typescript
interface ApprovalRequest {
  readonly command: string;     // Human-readable description
  readonly args: string[];      // Details
  readonly reason: string;      // Why approval is needed
  readonly kind?: string;       // 'exec' | 'shell' | 'write' | 'read' | 'url' | 'mcp'
}
```

The `kind` field is optional (backward compat with existing CLI provider) but the web UI can use it to render different approval card styles.

## Wiring

### Current (CLI)
```
cli.ts → registers CLIApprovalProvider
  → ExecTool uses CommandSafetyGuard + CLIApprovalProvider
  → SDK onPermissionRequest: NOT WIRED
```

### Proposed (CLI mode — PBI-6.1)
```
cli.ts → registers CLIApprovalProvider
  → PermissionGuard (extended) used by:
    1. ExecTool (same as before)
    2. SDK onPermissionRequest handler (NEW)
  → Both route 'approve' decisions → CLIApprovalProvider
```

### Proposed (Web mode — PBI-6.4)
```
WebCommand → registers WebApprovalProvider (instead of CLIApprovalProvider)
  → PermissionGuard used by:
    1. ExecTool (same as before)
    2. SDK onPermissionRequest handler
  → Both route 'approve' decisions → WebApprovalProvider → WS → browser buttons
```

## Impact on PBIs

### PBI-6.1 — Add:
- Rename `CommandSafetyGuard` → `PermissionGuard` (keep old name as alias/deprecated)
- Add `evaluateSDKRequest()` method with rules for read/write/url/mcp
- Add `IPermissionGuard` interface
- Wire SDK `onPermissionRequest` in `CopilotClient.createSession()` / `resumeSession()`
- Pass `IPermissionGuard` + `IUserApprovalProvider` to `CopilotClient` (or through `AgentSessionManager`)
- Add `kind` field to `ApprovalRequest`
- Tests for all permission kinds

### PBI-6.2 — Unchanged:
- `WebApprovalProvider` implements same `IUserApprovalProvider`
- No special SDK wiring needed here — it's already done in 6.1

### PBI-6.4 — Simplified:
- Just register `WebApprovalProvider` in DI
- Everything else is already wired

## Benefits

1. **Single decision point** for all permissions — consistent security policy
2. **CLI and Web get the same rules** — only the approval UI differs
3. **SDK built-in tools** (read_file, write, shell) now go through safety patterns — no more auto-deny
4. **Extensible** — add new rules without touching the approval UI
5. **Testable** — `PermissionGuard` is pure logic, `IUserApprovalProvider` is the UI boundary
