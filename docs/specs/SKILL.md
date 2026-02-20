---
name: openclaw-lite
description: Research project exploring feasibility of building a lightweight OpenClaw alternative using GitHub Copilot CLI/SDK or Claude Code. Investigates conversation persistence, LLM-updatable instruction files, cron scheduling, sub-agents, and inter-agent communication.
---

# OpenClaw Lite Research

**Research Goal:** Determine if a simplified OpenClaw-like system can be built using GitHub Copilot CLI (or Claude Code) as the foundation, with minimal infrastructure.

## Core Questions

Can we replicate these OpenClaw primitives with simpler tooling?

1. **Persistent Conversation** - Maintain context across sessions
2. **Self-Modifying Instructions** - LLM can update its own instruction files and skills
3. **Scheduled Tasks (Cron)** - Periodic automated tasks
4. **Sub-Agents** - Spawn isolated agent sessions for parallel work
5. **Inter-Agent Communication** - Agents can message each other
6. **User Thread Communication** - Sub-agents can report back to main conversation

## Research Areas

### 1. GitHub Copilot CLI

**Documentation:** [references/copilot-cli.md](references/copilot-cli.md)

Questions to investigate:
- What is the conversation model? Session-based? Ephemeral?
- Can it read/write files autonomously?
- Can it be scripted/automated?
- Does it support custom instructions or persona files?
- Can multiple instances communicate?

### 2. Claude Code (via claude.ai or API)

**Documentation:** [references/claude-code.md](references/claude-code.md)

Questions to investigate:
- How does it handle conversation history?
- What file system access does it have?
- Can it be invoked programmatically?
- Does it support Projects with custom instructions?
- How would multi-agent communication work?

### 3. GitHub Copilot SDK

**Documentation:** [references/copilot-sdk.md](references/copilot-sdk.md)

Questions to investigate:
- What APIs does the SDK expose?
- Can we build custom conversation wrappers?
- What about tool calling / function execution?
- Can we implement custom persistence layers?
- Does it support streaming responses?

## Implementation Approach

### Phase 1: Basic Conversation + Self-Modification

**Goal:** Single agent that can:
- Maintain conversation history across sessions
- Read/update its own instruction files (SOUL.md, USER.md, etc.)

**Prototype Path:**
```bash
# Simple wrapper script
./openclaw-lite.sh
  → Loads instructions from .openclaw-lite/
  → Invokes copilot/claude with context
  → Saves conversation history
  → Agent can write to .openclaw-lite/ directory
```

### Phase 2: Scheduled Tasks

**Goal:** Periodic automated checks (email, calendar, etc.)

**Options:**
- System cron calling agent script
- Node.js scheduler (node-cron)
- GitHub Actions (for hosted version)

### Phase 3: Sub-Agents

**Goal:** Spawn isolated agent sessions for parallel work

**Challenges:**
- How do sub-agents run? Separate processes?
- How do they access shared context (files, memory)?
- How do they report completion?

### Phase 4: Communication

**Goal:** Agents can message each other and user

**Options:**
- File-based message queue
- Simple HTTP server for message relay
- Telegram/Discord bot for user communication

## Success Criteria

**Minimal Viable:**
- ✅ Persistent conversation (file-based history)
- ✅ Self-modifying instructions (agent can edit its own files)
- ✅ Basic cron scheduling

**Stretch Goals:**
- 🎯 Sub-agent spawning with isolation
- 🎯 Message passing between agents
- 🎯 User notification system

## Next Steps

1. **Research Phase**
   - Read Copilot CLI documentation
   - Experiment with conversation persistence
   - Test file modification capabilities

2. **Prototype Phase**
   - Build minimal wrapper script
   - Test instruction file self-modification
   - Implement basic cron integration

3. **Evaluation Phase**
   - Compare to OpenClaw feature set
   - Document limitations and workarounds
   - Assess development effort vs. value

## Reference Files

- [copilot-cli.md](references/copilot-cli.md) - GitHub Copilot CLI research and experiments
- [claude-code.md](references/claude-code.md) - Claude Code capabilities and limitations
- [copilot-sdk.md](references/copilot-sdk.md) - GitHub Copilot SDK API exploration
- [architecture.md](references/architecture.md) - Proposed OpenClaw Lite architecture
- [experiments.md](references/experiments.md) - Hands-on testing log and findings

## Research Log

Track research progress and findings in [references/experiments.md](references/experiments.md).
