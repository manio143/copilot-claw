# Feature Backlog

**Project:** OpenClaw Lite  
**Status:** Unscheduled Features  
**Last Updated:** 2026-02-20

This document tracks feature requests and enhancement ideas that are not yet scheduled into a specific phase.

---

## Session Management

### No-Compaction Mode
**Priority:** TBD  
**Requester:** @manio143  
**Date:** 2026-02-20

**Description:**
Add a mode to disable automatic conversation compaction, preserving full context throughout a session. Useful for following complex multi-step instructions, maintaining precise context during long tasks, and debugging scenarios.

**Use Cases:**
- Agent executing multi-step procedures that reference earlier instructions
- Development/debugging where full history is needed
- Long-running tasks requiring consistent context
- Tutorials or guided workflows where step order matters

**Open Design Questions:**
1. **Scope:** Per-session setting, global config, or both?
2. **Trigger:** User command (e.g., `/no-compact`), automatic based on task type, or config flag?
3. **Safety:** Max token limit before forcing compaction anyway (to prevent OOM)?
4. **Persistence:** Should the setting persist across session restarts?
5. **Subagents:** How does this interact with spawned subagents?

**Proposed Implementation:**
- Add `compactionMode: 'auto' | 'never' | 'manual'` to session config
- Add `/no-compact` and `/compact-now` user commands
- Implement token budget warning when approaching limits in no-compact mode
- Log clear warnings when compaction is skipped

**Estimated Effort:** 2-3 days

**Dependencies:**
- Phase 2 (session management enhancements)
- Phase 3 (memory system)

**Related Specs:**
- TBD: SESSION_MANAGEMENT.md
- TBD: COMPACTION_STRATEGY.md

---

## Plugin System

_(Future plugin enhancement ideas go here)_

---

## MCP Integration

_(Future MCP enhancement ideas go here)_

---

## Observability

_(Future observability enhancement ideas go here)_

---

## CLI/UX

_(Future CLI/UX enhancement ideas go here)_

---

## Performance

_(Future performance enhancement ideas go here)_

---

## Safety & Security

### Shell Command Execution with AI Safety Guard
**Priority:** P1 (High - Security Critical)  
**Requester:** @manio143  
**Date:** 2026-02-20

**Description:**
Add a shell command execution tool with an AI-powered safety guard that pre-screens commands before execution. A small, fast-model agent evaluates each command for safety risks and either allows execution, blocks it, or requires user approval.

**Use Cases:**
- Safe automation of system tasks
- Protecting against accidental destructive commands (rm -rf, etc.)
- Preventing unauthorized access to sensitive data outside workspace
- Allowing user control over risky operations
- Auditing and logging all executed commands

**Safety Rules:**
1. **Always Allow (Auto-execute):**
   - Read-only commands within agent workspace
   - Standard info commands (ls, cat, grep, etc.) in workspace
   - Git operations in workspace repository
   - Package manager installs (npm, pip) in workspace

2. **Always Block (No execution):**
   - Destructive commands outside workspace (rm, mv, dd on system paths)
   - System-wide changes (chmod on /etc, modifying system files)
   - Access to sensitive system directories (/etc/passwd, /root, etc.)
   - Network commands with external targets (unless explicitly allowed)
   - Process manipulation outside agent's own processes

3. **Require User Approval:**
   - Write operations outside workspace (but not system-critical)
   - Network commands to external services
   - Installing system packages (sudo apt, brew, etc.)
   - Database operations
   - Sending data externally (curl POST, scp, etc.)

**Proposed Implementation:**

**Phase 1: Basic Safety Guard (2-3 days)**
- Create `ShellCommandTool` with pre-execution hook
- Implement `CommandSafetyGuard` using fast model (e.g., GPT-4o-mini, Claude Haiku)
- Pattern-based blocklist for obvious dangerous commands
- User approval workflow with command explanation
- Workspace boundary detection

**Phase 2: AI-Powered Assessment (3-4 days)**
- Train/prompt fast model to understand command intent
- Context-aware safety analysis:
  - Current working directory
  - File paths in command
  - Command flags and options
  - Data access patterns
- Provide safety reasoning to user for approval requests

**Phase 3: Learning & Auditing (2-3 days)**
- Log all commands with safety decisions
- User feedback loop (approve/deny + reason)
- Build allow/deny rules from user feedback
- Command execution history and audit trail
- Integration with tracing system

**Architecture:**

```typescript
interface ICommandSafetyGuard {
  /**
   * Evaluate command safety
   * @returns { safe: boolean, reason: string, requiresApproval: boolean }
   */
  evaluate(command: string, context: CommandContext): Promise<SafetyDecision>;
}

interface CommandContext {
  workingDirectory: string;
  workspacePath: string;
  currentUser: string;
  environment: Record<string, string>;
}

interface SafetyDecision {
  safe: boolean;           // Can execute
  reason: string;          // Why safe/unsafe
  requiresApproval: boolean; // Needs user confirmation
  suggestedAlternative?: string; // Safer command alternative
}
```

**Configuration:**

```json
{
  "tools": {
    "shell": {
      "enabled": true,
      "safetyGuard": {
        "enabled": true,
        "model": "gpt-4o-mini",
        "workspacePath": "/workspace",
        "allowedPaths": ["/workspace", "/tmp/agent-*"],
        "blockedPaths": ["/etc", "/root", "/sys", "/proc"],
        "requireApprovalFor": ["network", "sudo", "systemctl"],
        "alwaysBlock": ["rm -rf /", "dd if=", "mkfs"]
      }
    }
  }
}
```

**Open Design Questions:**
1. **Model Selection:** Which fast model? (GPT-4o-mini, Claude Haiku, Gemini Flash?)
2. **Approval UX:** Inline approval, separate dialog, or abort + manual execution?
3. **Workspace Detection:** How to reliably identify workspace boundaries?
4. **Override Mechanism:** Should users be able to bypass safety guard? (with confirmation)
5. **Subagents:** Do spawned subagents inherit same safety rules?
6. **Performance:** Cache safety decisions for repeated commands?
7. **Offline Mode:** Fallback to pattern-based rules when AI unavailable?

**Estimated Effort:** 7-10 days (split into 3 phases)

**Dependencies:**
- Phase 1 (tool system complete) ✅
- Phase 2 (agent session integration) - for context awareness
- Tool execution routing (PBI-1.6 Chunk 3) - for pre-execution hooks

**Related Specs:**
- TBD: COMMAND_SAFETY_SPEC.md
- TBD: TOOL_EXECUTION_LIFECYCLE.md
- Related: TRACEABILITY_OBSERVABILITY.md (audit logging)

**Security Considerations:**
- **Prompt Injection:** Safety guard must be resistant to command injection via prompt
- **Race Conditions:** Ensure TOCTOU (time-of-check-time-of-use) protection
- **Escape Sequences:** Handle shell escaping, backticks, subshells
- **Symlinks:** Resolve symlinks to detect real paths
- **Environment Variables:** Evaluate $HOME, $PATH, etc. for safety

**Future Enhancements:**
- Integration with system sandboxing (containers, VMs)
- Command simulation/dry-run before execution
- Undo mechanism for destructive operations
- Integration with version control (auto-commit before risky ops)
- Per-user safety profiles (developer vs. production mode)

---

## Notes

- Features in this backlog are **not committed** to any timeline
- Move features to phase plans when they are scheduled
- Use this file for brainstorming and capturing user requests
- Link to GitHub issues when created
