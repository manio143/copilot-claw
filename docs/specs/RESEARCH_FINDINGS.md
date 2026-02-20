# OpenClaw Lite Research Findings

**Research Date:** 2026-02-19  
**Status:** ✅ Complete

## 🎯 Executive Summary

**Key Finding:** Building "OpenClaw Lite" is **highly feasible** using existing tools. The **GitHub Copilot SDK** (official, 7.2k stars, Technical Preview) provides the most promising foundation.

**Recommendation:** Pursue **Option B: Copilot SDK** as primary path, with **Option C: Claude API** as fallback.

---

## 📊 Major Discoveries

### 1. GitHub Copilot SDK (NEW!)

**Repository:** https://github.com/github/copilot-sdk  
**Stars:** 7,226 | **Status:** Technical Preview (Jan 2026)

#### Key Capabilities

✅ **Multi-platform:** Node.js/TypeScript, Python, Go, .NET  
✅ **Agent runtime:** Production-tested orchestration built-in  
✅ **Tool calling:** File system, Git, web requests (all first-party tools enabled)  
✅ **Custom agents/skills/tools:** Fully supported  
✅ **Architecture:** SDK → JSON-RPC → Copilot CLI (server mode)  
✅ **Authentication:** GitHub OAuth, BYOK (Bring Your Own Key), environment variables  
✅ **Models:** All Copilot CLI models supported

#### Critical Features for OpenClaw Lite

| Feature | Copilot SDK | OpenClaw Lite Need | Status |
|---------|-------------|-------------------|--------|
| Persistent conversation | ⚠️ DIY (JSON history) | ✅ Required | ✅ Implementable |
| Self-modifying files | ✅ Tool calling | ✅ Required | ✅ Native |
| Cron jobs | ⚠️ External (system cron) | ✅ Required | ✅ Feasible |
| Sub-agents | ✅ Separate conversations | ✅ Required | ✅ Native |
| Inter-agent comm | ⚠️ DIY (file/queue) | ⚠️ Desired | ⚠️ Custom implementation |
| User notifications | ⚠️ DIY | ⚠️ Desired | ⚠️ Custom implementation |

#### Installation

```bash
# Node.js/TypeScript
npm install @github/copilot-sdk

# Python
pip install github-copilot-sdk

# Go
go get github.com/github/copilot-sdk/go

# .NET
dotnet add package GitHub.Copilot.SDK
```

#### Pricing

- Requires GitHub Copilot subscription (OR BYOK mode)
- Billing: Same model as Copilot CLI (per premium request)
- Free tier available with limited usage
- BYOK: Use own API keys (OpenAI, Azure, Anthropic) - no GitHub auth required

---

### 2. Claude API Tool Use

**Documentation:** https://docs.anthropic.com/en/docs/build-with-claude/tool-use

#### Capabilities

✅ **Tool calling:** Client tools (custom) + Server tools (web search, web fetch)  
✅ **Structured outputs:** Strict schema validation  
✅ **MCP compatibility:** Model Context Protocol support  
✅ **200k token context:** Extended context window  
✅ **Streaming:** Real-time responses

#### Implementation Pattern

```python
import anthropic
import json
from pathlib import Path

class OpenClawLite:
    def __init__(self, workspace=".openclaw-lite"):
        self.workspace = Path(workspace)
        self.client = anthropic.Anthropic()
        self.tools = self._load_tools()
    
    def _load_soul(self):
        return (self.workspace / "SOUL.md").read_text()
    
    def turn(self, message, conv_id="main"):
        history = self._load_conversation(conv_id)
        history.append({"role": "user", "content": message})
        
        response = self.client.messages.create(
            model="claude-3-5-sonnet-20241022",
            max_tokens=4096,
            system=self._load_soul(),
            tools=self.tools,
            messages=history
        )
        
        # Handle tool calls...
        return response
```

#### Cost Estimate

- **Sonnet:** $3/M input, $15/M output
- **Daily cron checks:** ~10k tokens/day ≈ $0.03/day
- **Active conversations:** Variable
- **Sub-agents:** Multiplier effect

---

### 3. Emergent Learning Framework (ELF)

**Repository:** https://github.com/Spacehunterz/Emergent-Learning-Framework_ELF  
**Status:** ⚠️ ARCHIVED (discontinued, but code available)  
**Stars:** 197

#### Key Innovations (Inspirational)

✅ **Persistent memory:** SQLite-based knowledge storage  
✅ **Pattern tracking:** Heuristics with confidence scores (0.0 → 1.0)  
✅ **Cross-session continuity:** `/search` command for history  
✅ **Golden Rules:** High-confidence patterns promoted to principles  
✅ **Local dashboard:** Visual monitoring (no API usage)  
✅ **Multi-agent swarms:** 100 specialized agents  
✅ **Works WITHOUT API keys:** Uses Claude Code hooks system

#### Architecture Lessons

```
┌─────────────────────────────────────┐
│ Claude Code Session                 │
├─────────────────────────────────────┤
│ Hooks: pre-tool / post-tool         │
│   ↓                                  │
│ ELF Python Scripts                   │
│   ↓                                  │
│ SQLite Database (persistent)        │
│   ↓                                  │
│ Dashboard (React, localhost:3001)   │
└─────────────────────────────────────┘
```

**Key Insight:** File-based hooks + SQLite = persistent memory without API overhead

---

### 4. Other Notable Projects

#### a) ClawSwarm (The-Swarm-Corporation)
- "Smaller, lighter-weight version of OpenClaw"
- Natively multi-agent
- Built on Swarms framework
- Status: Active (4 stars)

#### b) hybrid-agent-framework (cogniolab)
- Combines OpenAI + Claude Agent SDKs
- Intelligent routing, hybrid workflows
- Python-based
- Status: Active (1 star)

#### c) agent-zero-claude (MaximPro)
- Modified Agent-Zero framework for Claude 3.5 API
- Python-based
- Status: Older (Aug 2024)

---

## 🏗️ Proposed Architectures

### Option A: Copilot CLI Wrapper (Simplest)

**Pros:**
- Uses existing CLI
- Minimal code
- Free (with Copilot subscription)

**Cons:**
- Limited conversation persistence
- Must prepend context every turn
- Unclear scriptability
- Sub-agents = parallel script invocations

**Structure:**
```bash
openclaw-lite/
├── .openclaw-lite/
│   ├── SOUL.md
│   ├── USER.md
│   ├── memory/
│   └── conversations/main.json
├── openclaw-lite.sh        # Wrapper script
└── cron-check.sh           # Scheduled tasks
```

**Verdict:** ❌ Too limited - **NOT RECOMMENDED**

---

### Option B: Copilot SDK (RECOMMENDED)

**Pros:**
- Official SDK with 7.2k stars
- Production-tested agent runtime
- Native tool calling (file system, Git, web)
- Custom agents/skills/tools support
- Multi-language support
- BYOK mode available

**Cons:**
- Technical Preview (not production-ready)
- Requires Copilot CLI installation
- Must implement conversation persistence
- Must implement message passing

**Structure:**
```typescript
// openclaw-lite (Node.js/TypeScript)
openclaw-lite/
├── .openclaw-lite/
│   ├── SOUL.md
│   ├── USER.md
│   ├── AGENTS.md
│   ├── memory/
│   │   └── YYYY-MM-DD.md
│   └── conversations/
│       ├── main.json
│       └── sub-agent-*.json
├── src/
│   ├── agent.ts            # Main agent wrapper
│   ├── conversation.ts     # History management
│   ├── tools.ts            # File system tools
│   ├── scheduler.ts        # Cron integration
│   └── messaging.ts        # Inter-agent comm
├── cli.ts                  # CLI entry point
├── package.json
└── .env                    # GITHUB_TOKEN
```

**Key Implementation:**
```typescript
import { CopilotClient } from '@github/copilot-sdk';

class OpenClawLite {
  private client: CopilotClient;
  
  constructor() {
    this.client = new CopilotClient({
      token: process.env.GITHUB_TOKEN,
      tools: this.fileSystemTools
    });
  }
  
  async turn(message: string, convId = 'main') {
    const history = await this.loadConversation(convId);
    const soul = await this.loadSoul();
    
    const response = await this.client.chat({
      system: soul,
      messages: [...history, { role: 'user', content: message }]
    });
    
    await this.saveConversation(convId, response);
    return response;
  }
  
  async spawnSubAgent(task: string, agentId: string) {
    return this.turn(task, `sub-agent-${agentId}`);
  }
}
```

**Cron Integration:**
```bash
# crontab entry
0 */2 * * * cd /path/to/openclaw-lite && ./openclaw-lite "$(cat .openclaw-lite/HEARTBEAT.md)"
```

**Verdict:** ✅ **RECOMMENDED** - Best balance of features and simplicity

---

### Option C: Claude API Wrapper (Fallback)

**Pros:**
- Full API control
- Native tool calling
- 200k context window
- Streaming responses
- Well-documented

**Cons:**
- Requires API key (cost)
- More code to write
- Must manage conversation state
- Must implement tool registry

**Structure:**
```python
# openclaw-lite (Python)
openclaw-lite/
├── .openclaw-lite/
│   ├── SOUL.md
│   ├── USER.md
│   ├── memory/
│   └── conversations/
├── core/
│   ├── agent.py
│   ├── conversation.py
│   ├── tools.py
│   └── scheduler.py
├── openclaw-lite           # CLI entry
├── requirements.txt
└── .env                    # ANTHROPIC_API_KEY
```

**Verdict:** ✅ **SOLID FALLBACK** - More work, but flexible

---

## 📈 Feature Comparison Matrix

| Feature | Copilot CLI | Copilot SDK | Claude API | OpenClaw |
|---------|-------------|-------------|------------|----------|
| **Conversation persistence** | ❌ | ⚠️ DIY | ⚠️ DIY | ✅ |
| **File system access** | ❓ | ✅ Native | ✅ Tools | ✅ |
| **Custom instructions** | ❓ | ✅ | ✅ | ✅ |
| **Cron scheduling** | ❌ | ⚠️ External | ⚠️ External | ✅ |
| **Sub-agents** | ❌ | ✅ | ⚠️ DIY | ✅ |
| **Inter-agent comm** | ❌ | ⚠️ DIY | ❌ | ✅ |
| **Setup complexity** | Low | Medium | Medium | High |
| **Cost** | Copilot | Copilot | API | Self-hosted |
| **Production ready** | ✅ | ⚠️ Preview | ✅ | ✅ |

**Legend:**
- ✅ Native support
- ⚠️ Possible with workarounds / DIY
- ❌ Not available / very difficult
- ❓ Unknown / unclear

---

## 🎓 Key Learnings from ELF

Even though ELF is archived, it provides valuable patterns:

### 1. Persistent Memory Pattern

```python
# SQLite for knowledge persistence
class KnowledgeStore:
    def __init__(self, db_path=".openclaw-lite/knowledge.db"):
        self.conn = sqlite3.connect(db_path)
        self.init_schema()
    
    def record_pattern(self, domain, pattern, confidence=0.5):
        # Store patterns with confidence scores
        pass
    
    def query_relevant(self, context, limit=10):
        # Semantic search for relevant patterns
        pass
```

### 2. Cross-Session Continuity

```bash
# Natural language search over history
./openclaw-lite search "what was I working on yesterday?"
./openclaw-lite search "find prompts about git"
```

### 3. Hooks System (Claude Code specific)

```json
{
  "hooks": {
    "pre-tool": "python hooks/pre_tool.py",
    "post-tool": "python hooks/post_tool.py"
  }
}
```

### 4. Golden Rules Promotion

```python
# High-confidence patterns become principles
if heuristic.confidence > 0.9:
    promote_to_golden_rule(heuristic)
    inject_into_system_prompt(heuristic)
```

---

## 🚀 Implementation Roadmap

### Phase 1: Minimal Viable (Weeks 1-2)

**Goal:** Basic conversation + self-modification

1. Install Copilot SDK
2. Build conversation wrapper (JSON history)
3. Implement file read/write tools
4. Test self-modifying SOUL.md
5. Basic CLI interface

**Deliverable:** `openclaw-lite "your message"` works with persistence

### Phase 2: Scheduling (Week 3)

**Goal:** Automated periodic checks

1. Create HEARTBEAT.md pattern
2. Set up cron integration
3. Test scheduled runs
4. Implement HEARTBEAT_OK pattern

**Deliverable:** Agent checks in automatically

### Phase 3: Sub-Agents (Week 4)

**Goal:** Parallel isolated sessions

1. Spawn sub-agent function
2. Separate conversation IDs
3. Result collection mechanism
4. Test parallel execution

**Deliverable:** `spawn_sub_agent(task)` works

### Phase 4: Communication (Week 5)

**Goal:** Message passing

1. File-based message queue
2. Sub-agent → main messaging
3. Result notification
4. (Optional) Telegram/Discord integration

**Deliverable:** Agents can communicate

---

## 💰 Cost Analysis

### Copilot SDK

**Subscription Required:**
- GitHub Copilot: ~$10-20/month
- OR BYOK mode (no subscription needed)

**Usage:**
- Per premium request billing
- Similar to Copilot CLI pricing
- Free tier available

**Estimated Monthly:**
- Light usage: $10-20
- Heavy usage: $50-100
- BYOK: Variable (your API keys)

### Claude API

**Per Token:**
- Sonnet: $3 input / $15 output per million tokens
- Haiku: $0.25 input / $1.25 output per million tokens

**Estimated Monthly:**
- Daily cron: ~$1/month
- Active conversations: $5-20/month
- Sub-agents: $10-50/month
- **Total: $15-70/month**

### OpenClaw (Comparison)

- Self-hosted infrastructure
- Higher setup complexity
- Full feature set
- Complete control

---

## ⚠️ Limitations & Blockers

### Copilot SDK Limitations

1. **Technical Preview** - Not production-ready yet
2. **Copilot CLI dependency** - Must be installed separately
3. **Conversation state** - Must implement yourself (JSON files)
4. **Message passing** - No native inter-agent communication
5. **Documentation** - Still evolving

### Claude API Limitations

1. **Cost** - Per-token pricing can add up
2. **No native sub-agents** - Must implement orchestration
3. **Message passing** - DIY implementation
4. **Conversation management** - All manual

### General Limitations

1. **Not feature-complete with OpenClaw**
   - No browser automation
   - No device pairing
   - No multi-channel messaging (built-in)

2. **More DIY work required**
   - Persistence layer
   - Message queues
   - Notification system

---

## 🎯 Final Recommendation

### Primary Path: Copilot SDK (Option B)

**Rationale:**
1. Official GitHub SDK with strong community
2. Production-tested agent runtime
3. Native tool calling for file operations
4. Custom agents/skills support
5. Multiple language options
6. BYOK mode for flexibility

**Starting Point:**
```bash
mkdir openclaw-lite
cd openclaw-lite
npm init -y
npm install @github/copilot-sdk typescript @types/node
npx tsc --init
```

### Fallback Path: Claude API (Option C)

**When to use:**
- If Copilot SDK proves too limited
- If you need more control
- If you prefer Python
- If you want streaming responses

**Starting Point:**
```bash
mkdir openclaw-lite
cd openclaw-lite
python3 -m venv venv
source venv/bin/activate
pip install anthropic
```

---

## 📚 Resources

### Copilot SDK

- **Repository:** https://github.com/github/copilot-sdk
- **Getting Started:** https://github.com/github/copilot-sdk/blob/main/docs/getting-started.md
- **Node.js Cookbook:** https://github.com/github/awesome-copilot/blob/main/cookbook/copilot-sdk/nodejs/README.md
- **Python Cookbook:** https://github.com/github/awesome-copilot/blob/main/cookbook/copilot-sdk/python/README.md

### Claude API

- **Documentation:** https://docs.anthropic.com/en/docs/build-with-claude/tool-use
- **Python SDK:** https://github.com/anthropics/anthropic-sdk-python
- **TypeScript SDK:** https://github.com/anthropics/anthropic-sdk-typescript

### Inspirational Projects

- **ELF:** https://github.com/Spacehunterz/Emergent-Learning-Framework_ELF
- **ClawSwarm:** https://github.com/The-Swarm-Corporation/ClawSwarm
- **Hybrid Agent Framework:** https://github.com/cogniolab/hybrid-agent-framework

### Related

- **OpenClaw:** https://github.com/openclaw/openclaw
- **OpenClaw Docs:** https://docs.openclaw.ai
- **MCP Protocol:** https://modelcontextprotocol.io

---

## 🤔 Next Steps

1. **Validate assumptions** - Test Copilot SDK basic functionality
2. **Prototype minimal wrapper** - Get conversation working
3. **Test self-modification** - Verify file write capabilities
4. **Evaluate feasibility** - Document any blockers discovered
5. **Decision point** - Commit to Copilot SDK or switch to Claude API

**Estimated Time:** 1-2 weeks for prototype + evaluation

---

**Research completed:** 2026-02-19 19:00 UTC  
**Researcher:** M Bot 🤓  
**Next:** Begin Phase 1 prototyping when approved
