# Feature Backlog

Features and enhancements that should be implemented in future phases.

---

## Phase 3: Context Window Management

### Large Tool Output Handling
**Proposed by:** @manio143  
**Date:** 2026-02-20  
**Priority:** Medium  
**Target Phase:** Phase 3 (Memory & Context Management)

**Problem:**
When tools return large outputs (>2KB), they consume significant context window space and may not be fully relevant to the agent's current task.

**Solution:**
1. When a tool returns output >2KB:
   - Save the full output to a temp file in `{DATA_DIR}/tool-outputs/`
   - Return metadata to the agent instead of full content:
     ```json
     {
       "type": "large_output",
       "size": 15360,
       "path": "/tmp/tool-output-abc123.txt",
       "preview": "First 500 chars of output...",
       "contentType": "text/plain",
       "checksum": "sha256:..."
     }
     ```

2. Agent receives metadata and can:
   - Read the preview to decide relevance
   - Use a `read_tool_output` tool to read full content
   - Use `read_tool_output` with `offset` and `limit` for partial reads
   - Ignore the output if not needed

**Benefits:**
- Reduces context window consumption
- Gives agent autonomy to decide what to read
- Supports very large outputs (logs, API responses, file contents)
- Cost optimization (fewer tokens)

**Implementation Notes:**
- Add `ToolOutputFileManager` in `src/tools/infrastructure/`
- Modify `ToolInvoker` to check result size and delegate to file manager
- Add `read_tool_output` as a built-in tool (not plugin-provided)
- Implement file cleanup (TTL: 24 hours, or until session ends)
- Add configuration: `tools.largeOutputThreshold` (default: 2048 bytes)

**Related Components:**
- `src/tools/application/ToolInvoker.ts` (Phase 0, PBI-0.8)
- Context window management (Phase 3)
- Tool result handling (Phase 0, PBI-0.8)

**Acceptance Criteria:**
- [ ] Outputs >2KB are saved to temp files
- [ ] Agent receives metadata with preview
- [ ] Agent can read full output via built-in tool
- [ ] Agent can read partial output (offset/limit)
- [ ] Temp files cleaned up after TTL or session end
- [ ] Configuration option for threshold
- [ ] Cross-platform (Windows/Linux temp paths)

---

## Phase 4+: Agent Communication & Control

### sessions_stop Tool
**Proposed by:** @manio143  
**Date:** 2026-02-25  
**Priority:** Medium  
**Target Phase:** TBD

**Problem:**
When spawning sub-agents, there's no way to stop or cancel a running sub-agent if:
- The task was spawned with incorrect parameters (e.g., wrong model)
- The user wants to cancel a long-running task
- A duplicate task was accidentally spawned
- The task needs to be aborted due to changing requirements

Currently, the only options are:
1. Wait for the sub-agent to complete naturally
2. Restart the entire gateway (nuclear option)

**Solution:**
Add a `sessions_stop` tool (similar to `sessions_send`, `sessions_spawn`) that allows:
- Graceful cancellation of running sub-agents
- Abort/terminate with optional cleanup flag
- Stop isolated sessions spawned via `sessions_spawn`

**Proposed API:**
```typescript
sessions_stop({
  sessionKey: "agent:main:subagent:xyz",  // or label: "my-task"
  graceful: true,  // false = immediate abort
  cleanup: true,   // Run cleanup hooks before stopping
  reason: "User cancelled task"  // Optional reason for logs
})
```

**Benefits:**
- Better resource management (don't waste tokens on wrong tasks)
- User control over long-running operations
- Recovery from mistakes (e.g., spawning with wrong model)
- Prevents duplicate work when respawning corrected tasks

**Implementation Notes:**
- Add `sessions_stop` to sub-agent tools registry
- Implement graceful shutdown signal (SIGTERM-style for sessions)
- Add abort flag to `SubAgentManager` to check before each turn
- Handle cleanup: close files, disconnect resources, save state
- Return status: `{ stopped: true, sessionKey, reason, tokensUsed }`
- Consider timeout: force-kill if graceful stop takes >30s

**Related Components:**
- `src/agent/sub-agents/SubAgentManager.ts`
- `src/agent/application/AgentSessionManager.ts` (shutdown logic)
- `src/agent/sub-agents/tools.ts` (tool registration)

**Acceptance Criteria:**
- [ ] `sessions_stop` tool available in agent context
- [ ] Can stop sub-agents by sessionKey or label
- [ ] Graceful mode allows cleanup before stopping
- [ ] Immediate mode aborts without cleanup
- [ ] Stopped sessions don't continue execution
- [ ] Tool returns status with tokens used before stopping
- [ ] Cannot stop main session (only sub-agents/isolated)
- [ ] Error handling for non-existent sessions
- [ ] Logging/tracing for stopped sessions

**Edge Cases:**
- What if session is already stopped?
- What if session is in critical section (tool execution)?
- Should parent be notified when child is stopped externally?
- Can a sub-agent stop itself (self-abort)?

---

## Future Enhancements

(Add more features here as they're identified)
