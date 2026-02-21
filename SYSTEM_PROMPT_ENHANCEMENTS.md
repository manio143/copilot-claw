# System Prompt Enhancement Summary

## Changes Implemented

### 1. Tool Schema Updates (`src/agent/sub-agents/tool-schemas.ts`)

#### sessions_send
**Before:**
> "Send a message to an existing sub-agent session. Use this to provide additional instructions..."

**After:**
> "Send a message to another agent session. Child agents: use this ONCE to send 'Task complete: [summary]' when done. Parent agents: use to communicate mid-task if needed."

#### sessions_status
**Before:**
> "Check the status of a spawned sub-agent. Returns the current status... Use this to poll for completion of non-blocking spawn operations."

**After:**
> "Check the status of a spawned sub-agent. Use sparingly - sub-agents will notify you when complete via sessions_send. Only call this if: 1) more than 60 seconds have passed, 2) you need to verify the agent is still running, 3) you haven't received a completion message."

---

### 2. System Prompt Builder (`src/agent/application/SystemPromptBuilder.ts`)

Added three new sections to `getBasePrompt()`:

#### A. Tool Use Strategy
- Explicit chain-of-thought guidance before tool calls
- Check: relevance, required parameters, available information
- Clear rules: no placeholders, no repeated calls

#### B. Enhanced Sub-Agent Coordination Protocol
- Replaced brief guidance with comprehensive DO/DO NOT lists
- Explicit completion recognition pattern ("Task complete:")
- Minimum 60-second polling interval (was 30-60 seconds)
- Clear instructions to wait for notifications, not poll

#### C. File Reading Strategy
- 4-step process: plan, read strategically, check completion, limit iterations
- Explicit "Do I have enough?" check before each read
- 3-5 file guideline with escalation strategy

---

### 3. Sub-Agent Manager (`src/agent/sub-agents/SubAgentManager.ts`)

Completely rewrote `buildSubAgentSystemPrompt()` with:

#### Task Completion Protocol (4 Steps)
1. **Determine completion** - 3 checklist questions
2. **Prepare summary** - Clear, complete findings
3. **Notify parent ONCE** - Exact format: "Task complete: [summary]"
4. **STOP immediately** - No more tool calls after notification

#### Anti-patterns Section
Explicit list of behaviors to avoid:
- Multiple sessions_send calls
- Continuing after completion
- Polling for status
- "Just one more file" syndrome

---

### 4. Test File Created

`test-prompts/test-file-reading-limit.txt`:
```
Read the SubAgentManager.ts file and tell me what the spawn() method returns. Do not read any other files.
```

**Expected behavior:**
- Read exactly 1 file (SubAgentManager.ts)
- Extract spawn() return type
- Return answer immediately
- No additional tool calls

---

## Research Foundation

These changes are based on:
- **Anthropic's guidance:** Chain-of-thought tool use, explicit completion criteria
- **OpenAI's guidance:** Clear parameter validation, no guessing
- **Problem diagnosis:** Infinite loops from unclear stopping conditions

---

## Expected Outcomes

✅ **Child agents:**
- Send ONE completion notification
- Stop immediately after notifying
- No infinite file reading loops

✅ **Parent agents:**
- Wait for notifications (no aggressive polling)
- Check status max once per 60 seconds
- Trust sub-agents to complete

✅ **File reading:**
- Strategic, goal-oriented reads
- Stop when question is answered
- 3-5 file guideline prevents endless exploration

✅ **Tool calls:**
- Validate parameters before calling
- No repeated calls with same params
- Ask user when information is missing

---

## Files Modified

1. `src/agent/sub-agents/tool-schemas.ts` - Tool descriptions
2. `src/agent/application/SystemPromptBuilder.ts` - Base prompt enhancements
3. `src/agent/sub-agents/SubAgentManager.ts` - Child agent completion protocol
4. `test-prompts/test-file-reading-limit.txt` - Test case (new file)

---

## Testing Recommendations

1. **File reading test:**
   ```bash
   # Run test prompt
   cat test-prompts/test-file-reading-limit.txt | openclaw-lite
   # Should read exactly 1 file, return answer
   ```

2. **Sub-agent spawn test:**
   - Spawn child agent with simple task
   - Verify parent receives "Task complete:" message
   - Verify parent doesn't poll status
   - Verify child stops after sending notification

3. **Tool parameter validation:**
   - Ask agent to use tool with missing required parameter
   - Should ask user for parameter, not guess/use placeholder

---

## Next Steps

1. Deploy changes to production
2. Monitor sub-agent completion patterns
3. Track sessions_status call frequency
4. Measure file reading iteration counts
5. Collect feedback on completion reliability

---

**Implementation Date:** 2026-02-21
**Research Source:** OpenAI/Anthropic tool calling best practices
