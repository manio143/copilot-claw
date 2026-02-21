# Phase 2 Manual Test - Quick Start Guide

## Overview
Test the Phase 2 sub-agent system with a real-world code review scenario.

## Prerequisites
- openclaw-lite built and configured
- GitHub Copilot authenticated (`copilot login`)
- Phase 2 complete (PBI-2.1 through PBI-2.7)

## Step 1: Run the Test

```bash
cd /home/node/.openclaw/workspace/openclaw-lite

# Enable DEBUG logging to see full system prompt
export LOG_LEVEL=DEBUG

# Run with the test prompt
npm run start -- < test-prompts/phase2-code-review.txt

# Or if using REPL mode:
npm run start
# Then paste the contents of test-prompts/phase2-code-review.txt
```

**Note:** DEBUG level is required to see the full system prompt content. INFO level only shows the prompt length.

## Step 2: Capture Logs

The logs will contain evidence of:
- Model selection decisions
- Sub-agent spawning
- Parallel execution
- Context management
- Event bus activity
- Distributed tracing

Save the output to a file for analysis:
```bash
export LOG_LEVEL=DEBUG
npm run start < test-prompts/phase2-code-review.txt 2>&1 | tee logs/phase2-test-run.log
```

## Step 3: Analyze Logs

Feed the logs to an agent with the analysis instructions:

```bash
# Option A: Use main OpenClaw agent
cat logs/phase2-test-run.log | openclaw-lite analyze --prompt-file test-prompts/phase2-log-analysis-instructions.md

# Option B: Manual analysis
# 1. Open test-prompts/phase2-log-analysis-instructions.md
# 2. Give it to any AI agent along with the log file
# 3. Ask: "Analyze these logs according to the checklist"
```

## What to Look For (Quick Checklist)

During the test run, you should see:

1. **System prompt built** - with sub-agent tool definitions
2. **3 sub-agents spawned** - for security, performance, best practices
3. **Different models selected** - based on task complexity
4. **Parallel execution** - timestamps within milliseconds
5. **Event publications** - SpawnedEvent, CompletedEvent (6+ total)
6. **Tracing spans** - parent-child hierarchy
7. **Session creation** - 3 sessions for sub-agents
8. **Cleanup** - agents removed after completion

## Expected Duration
- Test run: 1-3 minutes
- Log analysis: 1-2 minutes

## Success Criteria
- ✅ All 3 sub-agents spawn successfully
- ✅ Parallel execution demonstrated (timing evidence)
- ✅ Phase 0 integrations visible (events, tracing, config)
- ✅ Model selection working
- ✅ Comprehensive code review delivered

## Troubleshooting

**No sub-agents spawned:**
- Check if agent has access to sessions_spawn tool (look for tool definitions in system prompt at DEBUG level)
- Verify system prompt includes tool definitions
- Check LOG_LEVEL is DEBUG to see full system prompt

**Sequential instead of parallel:**
- Look for spawnMultiple() in logs
- Check if prompt strongly encouraged parallel execution

**Missing Phase 0 integration:**
- Verify EventBus, Tracer registered in DI
- Check logs for "EventBus", "Tracer" keywords

## Files Created
- `test-prompts/phase2-code-review.txt` - User prompt
- `test-prompts/phase2-log-analysis-instructions.md` - Analysis checklist
- `test-prompts/phase2-manual-test-guide.md` - This file
