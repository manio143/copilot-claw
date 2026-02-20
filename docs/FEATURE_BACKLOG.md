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

## Future Enhancements

(Add more features here as they're identified)
