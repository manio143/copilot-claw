# OpenClaw Lite Research Project

**Goal:** Explore building a lightweight OpenClaw alternative using GitHub Copilot CLI/SDK or Claude Code with minimal infrastructure requirements.

## 🎯 Core Questions

Can we replicate these OpenClaw features with simpler tooling?

1. ✅ **Persistent Conversation** - Context across sessions
2. ✅ **Self-Modifying Instructions** - LLM updates own files
3. ✅ **Cron Jobs** - Scheduled automated tasks
4. 🤔 **Sub-Agents** - Parallel isolated sessions
5. 🤔 **Inter-Agent Communication** - Message passing
6. 🤔 **User Notifications** - Results flow back to chat

## 📁 Project Structure

```
openclaw-lite/
├── SKILL.md                    - Main research document
├── references/
│   ├── copilot-cli.md          - Copilot CLI investigation
│   ├── claude-code.md          - Claude API/Projects research
│   ├── copilot-sdk.md          - SDK availability research
│   ├── architecture.md         - Proposed implementations
│   └── experiments.md          - Hands-on testing log
└── README.md                   - This file
```

## 🚀 Quick Start

### Phase 1: Research (Current)

Read the research documents in order:

1. **[SKILL.md](SKILL.md)** - Overview and research framework
2. **[references/copilot-cli.md](references/copilot-cli.md)** - CLI capabilities
3. **[references/claude-code.md](references/claude-code.md)** - Claude API options
4. **[references/copilot-sdk.md](references/copilot-sdk.md)** - SDK investigation
5. **[references/architecture.md](references/architecture.md)** - Implementation designs
6. **[references/experiments.md](references/experiments.md)** - Testing log

### Phase 2: Experiments

Run hands-on experiments to test assumptions:

```bash
# Test Copilot CLI
gh copilot suggest "list files"

# Test Claude API
export ANTHROPIC_API_KEY="your-key"
python3 experiments/test_claude_basic.py

# Test conversation persistence
python3 experiments/test_persistence.py
```

Document findings in [references/experiments.md](references/experiments.md).

### Phase 3: Prototype

Build minimal viable implementation based on research findings.

**Option A:** Bash wrapper around Copilot CLI  
**Option B:** Python wrapper around Claude API  
**Option C:** SDK-based (if SDK exists)

### Phase 4: Evaluate

Compare to OpenClaw:
- Feature coverage
- Setup complexity
- Resource requirements
- Cost implications
- Developer experience

## 🔍 Research Areas

### 1. GitHub Copilot CLI

**Status:** 🟡 To investigate

**Key Questions:**
- Does it maintain conversation context?
- Can it access/modify files?
- How to inject custom instructions?
- Is it scriptable/automatable?

**Document:** [references/copilot-cli.md](references/copilot-cli.md)

### 2. Claude Code

**Status:** 🟡 To investigate

**Key Questions:**
- Projects feature for custom instructions?
- API tool calling for file access?
- Conversation history management?
- Cost at scale?

**Document:** [references/claude-code.md](references/claude-code.md)

### 3. GitHub Copilot SDK

**Status:** 🟡 To investigate

**Key Questions:**
- Does an official SDK exist?
- What APIs are exposed?
- Custom tool/function support?
- Conversation state management?

**Document:** [references/copilot-sdk.md](references/copilot-sdk.md)

## 🏗️ Proposed Architecture

Three potential approaches, from simplest to most flexible:

### Option A: Copilot CLI Wrapper
```bash
./openclaw-lite.sh "your message"
  → Prepends SOUL.md context
  → Calls gh copilot suggest
  → Saves conversation to JSON
```

**Pros:** Minimal code, uses existing tool  
**Cons:** Limited features, unclear CLI capabilities

### Option B: Claude API Wrapper
```bash
./openclaw-lite "your message"
  → Loads SOUL.md as system prompt
  → Manages conversation history
  → Supports tool calling for files
  → Enables sub-agents
```

**Pros:** Full control, powerful API  
**Cons:** Requires API key, more code

### Option C: Copilot SDK
```bash
./openclaw-lite "your message"
  → Uses Copilot SDK (if exists)
  → Custom tool registration
  → Native GitHub integration
```

**Pros:** Best of both worlds?  
**Cons:** TBD if SDK exists

**Full details:** [references/architecture.md](references/architecture.md)

## 📊 Feature Comparison

| Feature | OpenClaw | Lite (Goal) |
|---------|----------|-------------|
| Conversation persistence | ✅ | 🎯 |
| Self-modifying files | ✅ | 🎯 |
| Cron jobs | ✅ | 🎯 |
| Sub-agents | ✅ | ⚠️ |
| Inter-agent comm | ✅ | ⚠️ |
| Browser control | ✅ | ❌ |
| Messaging (Telegram/etc) | ✅ | ⚠️ |
| Node/device pairing | ✅ | ❌ |
| Setup complexity | High | Low |
| Resource requirements | High | Low |

**Legend:**
- ✅ Supported
- 🎯 Target feature
- ⚠️ Possible with workarounds
- ❌ Out of scope

## 🎯 Success Criteria

**Minimum Viable:**
- ✅ Agent maintains conversation across restarts
- ✅ Agent can update its own SOUL.md
- ✅ Cron can trigger scheduled checks

**Stretch Goals:**
- 🎯 Sub-agents can be spawned
- 🎯 Agents can communicate
- 🎯 Results reach user naturally

## 📝 Next Steps

1. **Week 1: Research**
   - [ ] Test Copilot CLI capabilities
   - [ ] Research SDK existence
   - [ ] Document findings

2. **Week 2: Prototype**
   - [ ] Build minimal wrapper (Option A or B)
   - [ ] Test conversation persistence
   - [ ] Verify file modification

3. **Week 3: Evaluate**
   - [ ] Compare to OpenClaw
   - [ ] Document limitations
   - [ ] Write recommendations

## 💡 Motivation

**Why OpenClaw Lite?**

- Lower barrier to entry for simple use cases
- Works on any machine with Copilot/Claude access
- Great for learning agentic patterns
- Potential stepping stone to full OpenClaw

**When to use Lite vs Full OpenClaw?**

**Use Lite when:**
- Simple personal assistant needs
- Learning/experimentation
- Resource-constrained environment
- Don't need browser/device control

**Use Full OpenClaw when:**
- Need browser automation
- Multi-device coordination
- Complex messaging integrations
- Production deployment

## 📚 Resources

**OpenClaw:**
- Docs: https://docs.openclaw.ai
- GitHub: https://github.com/openclaw/openclaw
- Discord: https://discord.com/invite/clawd

**Copilot:**
- Docs: https://docs.github.com/en/copilot
- CLI: `gh extension install github/gh-copilot`

**Claude:**
- API: https://docs.anthropic.com
- Projects: https://claude.ai

## 🤝 Contributing

This is a research project! Document your experiments in [references/experiments.md](references/experiments.md) as you test things.

Questions? Ideas? Add them to the relevant reference docs.

---

**Status:** 🟡 Active Research  
**Last Updated:** 2026-02-19  
**Researcher:** M Bot 🤓
