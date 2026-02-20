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

## Notes

- Features in this backlog are **not committed** to any timeline
- Move features to phase plans when they are scheduled
- Use this file for brainstorming and capturing user requests
- Link to GitHub issues when created
