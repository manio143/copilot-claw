# Phase 5: Advanced Features - Revised Project Plan

**Phase:** 5 of 6  
**Goal:** Instruction loading, shell execution, error handling, CLI polish  
**Duration:** ~1-2 weeks  
**Status:** Planning Complete (Revised 2026-02-23)  
**Date:** 2026-02-23

---

## Revision Summary (2026-02-23)

**Massive scope reduction from original plan:**

- ❌ **Removed**: NPM plugin distribution, Plugin registry, Advanced context strategies (already covered by Phase 2 compaction), Performance optimization (postpone)
- ✅ **Added**: Shell exec tool + safety guard, Large tool output handling (from backlog)
- ✅ **Simplified**: Instruction reload = load on session start + re-read on compaction (no file watching, no mid-session reload)
- ✅ **Simplified**: CLI history = built-in readline with file persistence (no external lib)

**Estimated duration**: ~7-10 days (down from 28-38 days)

---

## Phase Overview

1. **PBI-5.1: Instruction File Loading** — SystemPromptBuilder reads workspace instruction files; re-reads on compaction
2. **PBI-5.2: Shell Exec Tool** — Execute shell commands with stdout/stderr/exit code capture
3. **PBI-5.3: Shell Command Safety Guard** — AI-powered pre-screening with allow/block/approve tiers
4. **PBI-5.4: Large Tool Output Handling** — Save >2KB tool outputs to temp files, return preview + read tool
5. **PBI-5.5: Error Handling & Stability** — Graceful degradation, plugin load failures, MCP crash recovery
6. **PBI-5.6: CLI History** — Readline history persistence across sessions

**Success Criteria:**
- ✅ Agent loads instruction files (SOUL.md, AGENTS.md, USER.md, TOOLS.md) into system prompt
- ✅ Instructions re-read when compaction triggers (fresh system prompt injection)
- ✅ Agent can execute shell commands safely
- ✅ Large tool outputs don't bloat context window
- ✅ System handles errors gracefully without crashing
- ✅ CLI arrow keys recall previous prompts across sessions

---

## Product Backlog Items (PBIs)

### PBI-5.1: Instruction File Loading
**Priority:** HIGH  
**Estimated Effort:** 1-2 days  
**Dependencies:** None

**Description:**  
`SystemPromptBuilder.buildSystemPrompt()` currently uses a hardcoded base prompt. Add reading of workspace instruction files (SOUL.md, AGENTS.md, USER.md, TOOLS.md) and inject their content into the system prompt. On compaction, `SmartCompactionSession` must re-read these files to ensure the compacted session gets fresh instructions.

**Design:**
- `SystemPromptBuilder` gets a configurable `instructionFiles` list (default: `['SOUL.md', 'AGENTS.md', 'USER.md', 'TOOLS.md']`)
- Files are read relative to a configurable `workspacePath` (from `AppConfig`)
- Missing files are silently skipped (not an error)
- Files are read at `buildSystemPrompt()` time (not cached — always fresh)
- `SmartCompactionSession` calls `buildSystemPrompt()` when creating the compacted session, so instructions naturally refresh

**Acceptance Criteria:**
- [ ] SystemPromptBuilder reads instruction files from workspace
- [ ] Missing files silently skipped
- [ ] File contents injected into system prompt with section headers
- [ ] Compaction triggers re-read of instruction files
- [ ] Configurable file list and workspace path
- [ ] Unit tests for file loading, missing files, content injection
- [ ] Integration test: compaction gets fresh instructions

**Tasks:**

#### Task 5.1.1: Add workspace path to AppConfig
- Add `workspacePath: string` to `AppConfig` schema
- Add `instructionFiles: string[]` with default `['SOUL.md', 'AGENTS.md', 'USER.md', 'TOOLS.md']`

#### Task 5.1.2: Implement instruction loading in SystemPromptBuilder
- Add `loadInstructionFiles()` private method
- Read each file, skip if not found
- Format as markdown sections: `## SOUL.md\n\n{content}`
- Insert between base prompt and plugin instructions
- Add tracing span

#### Task 5.1.3: Verify compaction re-reads instructions
- Confirm `SmartCompactionSession` calls `buildSystemPrompt()` on compaction
- Add integration test: modify instruction file → compact → verify new content in system prompt

#### Task 5.1.4: Tests and documentation
- Unit tests for SystemPromptBuilder instruction loading
- Test missing files, empty files, large files
- Update architecture docs

---

### PBI-5.2: Shell Exec Tool
**Priority:** HIGH  
**Estimated Effort:** 1-2 days  
**Dependencies:** None

**Description:**  
Add a built-in `exec` tool that executes shell commands and returns stdout, stderr, and exit code. Runs commands via `child_process.execFile` (not `exec` to avoid shell injection). Working directory defaults to workspace path.

**Design:**
```typescript
interface ExecToolInput {
  command: string;      // The executable to run
  args?: string[];      // Arguments array
  cwd?: string;         // Working directory (default: workspacePath)
  timeout?: number;     // Timeout in ms (default: 30000)
  stdin?: string;       // Optional stdin input
}

interface ExecToolOutput {
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut: boolean;
}
```

**Acceptance Criteria:**
- [ ] `exec` tool registered in tool registry
- [ ] Executes commands via `child_process.execFile` (no shell)
- [ ] Captures stdout, stderr, exit code
- [ ] Supports working directory override
- [ ] Timeout kills process after configured duration
- [ ] stdin piping supported
- [ ] Tool output includes all fields (stdout, stderr, exitCode, timedOut)
- [ ] Unit tests with mocked child_process
- [ ] Integration test with real commands (`echo`, `ls`, etc.)

**Tasks:**

#### Task 5.2.1: Create ExecTool class
- `src/tools/builtin/ExecTool.ts`
- Implements `ICopilotTool` interface
- Uses `child_process.execFile` with promisified wrapper
- Returns structured output

#### Task 5.2.2: Register in composition root
- Add ExecTool to `registerTools()` or equivalent
- Ensure tool schema is correct for LLM

#### Task 5.2.3: Tests
- Unit tests: mock child_process, test all paths
- Integration tests: run real commands (echo, cat, ls)
- Edge cases: timeout, non-zero exit, stderr, large output

---

### PBI-5.3: Shell Command Safety Guard
**Priority:** HIGH  
**Estimated Effort:** 2-3 days  
**Dependencies:** PBI-5.2

**Description:**  
AI-powered pre-screening for shell commands. A fast model evaluates each command before execution and classifies it as allow/block/approve-required.

**Design:**
```typescript
interface ICommandSafetyGuard {
  evaluate(command: string, args: string[], context: CommandContext): Promise<SafetyDecision>;
}

interface CommandContext {
  workingDirectory: string;
  workspacePath: string;
}

interface SafetyDecision {
  action: 'allow' | 'block' | 'approve';
  reason: string;
  suggestedAlternative?: string;
}
```

**Safety Tiers:**

1. **Always Allow:**
   - Read-only commands within workspace (ls, cat, grep, find, head, tail, wc)
   - Git operations within workspace (git status, git log, git diff, etc.)
   - Package manager read operations (npm list, npm info)
   - Node.js script execution within workspace

2. **Always Block:**
   - Destructive commands outside workspace (rm, mv, dd on system paths)
   - System modification (chmod on /etc, modifying system files)
   - Access to sensitive dirs (/etc/shadow, /root, private keys)

3. **Require User Approval:**
   - Write operations outside workspace
   - Network commands to external targets (curl POST, wget)
   - Installing system packages (sudo, apt, brew)
   - Any `sudo` command

**Implementation approach:**
- Pattern-based rules first (fast, deterministic) for obvious allow/block
- LLM fallback for ambiguous commands (using a fast model via the existing Copilot SDK)
- User approval flow integrated into CLI REPL

**Acceptance Criteria:**
- [ ] Safety guard evaluates all commands before execution
- [ ] Pattern-based rules for common allow/block cases
- [ ] LLM evaluation for ambiguous commands
- [ ] User approval prompt in CLI for "approve" decisions
- [ ] Workspace boundary detection (resolve symlinks)
- [ ] Configurable rules (allow paths, block paths)
- [ ] Comprehensive tests for all safety tiers
- [ ] Cannot be bypassed by shell tricks (backticks, subshells, pipes)

**Tasks:**

#### Task 5.3.1: Pattern-based safety rules
- `src/tools/builtin/CommandSafetyGuard.ts`
- Allowlist of safe read-only commands
- Blocklist of dangerous patterns
- Path analysis (is target inside workspace?)

#### Task 5.3.2: LLM-based evaluation for ambiguous commands
- Use existing CopilotClient to evaluate command safety
- Small focused prompt: "Is this command safe? Context: workspace=/path"
- Parse structured response

#### Task 5.3.3: User approval flow
- Integrate with CLI REPL: display command + reason + ask y/n
- Add `IUserApprovalProvider` interface (CLI implements it)
- Timeout for approval (default 60s)

#### Task 5.3.4: Wire into ExecTool
- ExecTool calls safety guard before execution
- Blocked commands return error with reason
- Approved commands wait for user input

#### Task 5.3.5: Configuration
- `tools.shell.safetyGuard` config section
- Configurable allow/block paths
- Enable/disable LLM evaluation
- Enable/disable safety guard entirely (for trusted environments)

#### Task 5.3.6: Tests
- Unit tests for pattern rules (allow, block, approve for each tier)
- Test shell trick prevention (backticks, $(), pipes, ;, &&)
- Test symlink resolution
- Integration test with user approval mock

---

### PBI-5.4: Large Tool Output Handling
**Priority:** MEDIUM  
**Estimated Effort:** 1-2 days  
**Dependencies:** PBI-5.2

**Description:**  
When any tool returns output >2KB, save full output to a temp file and return metadata + preview to the agent. Agent can read full or partial output via a built-in `read_tool_output` tool.

**Design:**
```typescript
// When tool output > threshold:
interface LargeOutputMetadata {
  type: 'large_output';
  size: number;
  path: string;           // temp file path
  preview: string;        // first 500 chars
  contentType: string;
  truncated: boolean;
}

// Built-in tool for reading:
interface ReadToolOutputInput {
  path: string;
  offset?: number;   // byte offset
  limit?: number;    // max bytes to read (default 4096)
}
```

**Acceptance Criteria:**
- [ ] `ToolOutputFileManager` saves large outputs to `{dataDir}/tool-outputs/`
- [ ] Threshold configurable (default 2048 bytes)
- [ ] Agent receives metadata with preview (first 500 chars)
- [ ] `read_tool_output` built-in tool for full/partial reads
- [ ] Temp files cleaned up on session end or after TTL (24h)
- [ ] Works for all tools (exec, plugins, MCP)
- [ ] Unit tests for file manager, threshold logic, cleanup
- [ ] Integration test: large output → preview → full read

**Tasks:**

#### Task 5.4.1: ToolOutputFileManager
- `src/tools/infrastructure/ToolOutputFileManager.ts`
- Save output to temp file, return metadata
- Cleanup on session end + TTL-based cleanup at startup

#### Task 5.4.2: ReadToolOutputTool
- `src/tools/builtin/ReadToolOutputTool.ts`
- Read full or partial content from saved output file
- Validate path is within tool-outputs directory (no path traversal)

#### Task 5.4.3: Wire into ToolInvoker/ToolExecutor
- Check tool result size after execution
- If > threshold, delegate to ToolOutputFileManager
- Replace result with metadata

#### Task 5.4.4: Tests
- Unit tests: threshold check, file save, metadata format, cleanup
- Integration test: exec large command → preview → read full
- Edge cases: binary output, empty output, exactly at threshold

---

### PBI-5.5: Error Handling & Stability
**Priority:** HIGH  
**Estimated Effort:** 1-2 days  
**Dependencies:** None

**Description:**  
Comprehensive error handling across the system. Plugin load failures, MCP server crashes, file I/O errors — none should crash the agent.

**Acceptance Criteria:**
- [ ] Plugin load failures logged and skipped (don't crash)
- [ ] MCP server crashes detected and auto-restarted (with backoff, max 5 retries)
- [ ] File I/O errors caught and logged (permission denied, disk full, not found)
- [ ] Network errors retried with exponential backoff
- [ ] Session corruption detected → restart session
- [ ] All errors captured in tracing spans
- [ ] No unhandled promise rejections in production
- [ ] Unit tests for each error recovery path

**Tasks:**

#### Task 5.5.1: Plugin load error recovery
- Wrap plugin loads in try/catch
- Log failures, continue with remaining plugins
- Report failed plugins to user

#### Task 5.5.2: MCP server crash recovery
- `MCPServerSupervisor` — detect exit, auto-restart with exponential backoff
- Max retry limit (5), notify user after max

#### Task 5.5.3: Global error handlers
- `process.on('unhandledRejection')` — log and continue
- `process.on('uncaughtException')` — log and graceful shutdown
- Wrap all async entry points

#### Task 5.5.4: Error telemetry
- All caught errors → span events with context
- Privacy-safe (redacted via SensitiveDataRedactor)

#### Task 5.5.5: Tests
- Test plugin load failure recovery
- Test MCP crash → auto-restart
- Test file I/O error paths
- Test unhandled rejection handling

---

### PBI-5.6: CLI History
**Priority:** LOW  
**Estimated Effort:** 0.5 days  
**Dependencies:** None

**Description:**  
Persist readline history to `~/.openclaw-lite/repl-history` so arrow keys recall previous prompts across sessions.

**Design:**
- Load history file on REPL start (if exists)
- Append each input line to history file
- Cap history at 1000 entries
- Use Node.js built-in `readline` (no external libs)

**Acceptance Criteria:**
- [ ] History persisted to file
- [ ] Arrow up/down recalls previous inputs
- [ ] History cap at 1000 lines (rotate oldest)
- [ ] History file location configurable
- [ ] Works across session restarts
- [ ] Tests for load/save/cap

**Tasks:**

#### Task 5.6.1: History file management
- Load history from file into readline interface
- Save history on each input
- Rotate at cap

#### Task 5.6.2: Wire into StartCommand
- Pass history to `readline.createInterface()`
- Save on close

---

## Dependencies

```
PBI-5.1 (Instructions) ──────────────────────────────┐
PBI-5.2 (Shell Exec) ──→ PBI-5.3 (Safety Guard)      │
                    └──→ PBI-5.4 (Large Output)       ├──→ Done
PBI-5.5 (Error Handling) ────────────────────────────┤
PBI-5.6 (CLI History) ──────────────────────────────┘
```

PBI-5.1, 5.2, 5.5, 5.6 can all start in parallel.  
PBI-5.3 and 5.4 depend on PBI-5.2.

---

## Effort Summary

| PBI | Description | Estimated Days |
|-----|-------------|----------------|
| PBI-5.1 | Instruction File Loading | 1-2 |
| PBI-5.2 | Shell Exec Tool | 1-2 |
| PBI-5.3 | Shell Command Safety Guard | 2-3 |
| PBI-5.4 | Large Tool Output Handling | 1-2 |
| PBI-5.5 | Error Handling & Stability | 1-2 |
| PBI-5.6 | CLI History | 0.5 |
| **Total** | | **~7-11 days** |

---

## Definition of Done

Per PBI:
- [ ] All acceptance criteria met
- [ ] Unit tests passing with real assertions
- [ ] Build, type-check, lint all pass
- [ ] Committed to git (Conventional Commits)
- [ ] Follows Implementation Inner Loop

Phase complete when all 6 PBIs done + full test suite green.

---

**Plan Status:** ✅ Ready for implementation  
**Date:** 2026-02-23
