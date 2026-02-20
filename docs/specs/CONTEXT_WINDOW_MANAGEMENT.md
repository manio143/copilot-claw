# Context Window Management & Compaction

**Problem:** Agent sessions grow unbounded, eventually hitting model context limits. How do we manage this gracefully?

**Date:** 2026-02-20

---

## The Problem

```
Agent Session Lifecycle:
    
Start: 0 tokens
    ↓
After 10 messages: 5k tokens
    ↓
After 50 messages: 30k tokens
    ↓
After 200 messages: 150k tokens
    ↓
Model context limit (200k): ⚠️ Near limit
    ↓
??? What happens next ???
```

**Without management:**
- ❌ Context window exhausted → errors
- ❌ Lost conversation history
- ❌ Agent becomes confused
- ❌ Session must restart (losing context)

**With management:**
- ✅ Graceful compaction before limit
- ✅ Preserve important context
- ✅ Continuous operation
- ✅ Semantic memory retained

---

## Copilot SDK's Built-in Solution

### Infinite Sessions Feature

**The SDK has this built-in!** 🎉

From the Node.js SDK docs:

```typescript
// Default: infinite sessions enabled with default thresholds
const session = await client.createSession({ model: "gpt-5" });

// Access the workspace path for checkpoints and files
console.log(session.workspacePath);
// => ~/.copilot/session-state/{sessionId}/

// Custom thresholds
const session = await client.createSession({
    model: "gpt-5",
    infiniteSessions: {
        enabled: true,
        backgroundCompactionThreshold: 0.80,  // Start at 80% usage
        bufferExhaustionThreshold: 0.95,      // Block at 95% until done
    },
});

// Disable infinite sessions
const session = await client.createSession({
    model: "gpt-5",
    infiniteSessions: { enabled: false },
});
```

**How it works:**
1. SDK monitors context window usage
2. At 80% (default): Starts background compaction
3. At 95%: Blocks new messages until compaction completes
4. Stores checkpoints in workspace directory
5. Continues operation seamlessly

**Events emitted:**
- `session.compaction_start` - Background compaction started
- `session.compaction_complete` - Compaction finished (includes token counts)

---

## Strategy: Use SDK + Custom Layer

**Best approach:** Leverage SDK's infinite sessions, add our own intelligence on top.

```
┌─────────────────────────────────────────────────┐
│   OpenClaw Lite Semantic Memory Layer          │
│   - Extract important facts before compact     │
│   - Write to MEMORY.md / daily files           │
│   - Decide what to preserve vs forget          │
└────────────────┬────────────────────────────────┘
                 ↓
┌─────────────────────────────────────────────────┐
│   Copilot SDK Infinite Sessions                 │
│   - Automatic token tracking                    │
│   - Background compaction                       │
│   - Checkpoint management                       │
└────────────────┬────────────────────────────────┘
                 ↓
┌─────────────────────────────────────────────────┐
│   Model Context Window                          │
│   (200k tokens for Claude Sonnet 4.5)          │
└─────────────────────────────────────────────────┘
```

---

## Implementation: Semantic Compaction Layer

```typescript
import { CopilotClient, CopilotSession } from '@github/copilot-sdk';
import fs from 'fs/promises';
import path from 'path';

interface CompactionConfig {
    enabled: boolean;
    backgroundThreshold: number;  // 0.0-1.0 (% of context used)
    urgentThreshold: number;      // 0.0-1.0
    preserveRecentCount: number;  // Always keep last N messages
    extractMemories: boolean;     // Write to MEMORY.md before compact
}

export class SmartCompactionSession {
    private client: CopilotClient;
    private session: CopilotSession;
    private config: CompactionConfig;
    private isCompacting = false;

    constructor(
        client: CopilotClient,
        config: CompactionConfig = {
            enabled: true,
            backgroundThreshold: 0.75,
            urgentThreshold: 0.90,
            preserveRecentCount: 20,
            extractMemories: true,
        }
    ) {
        this.client = client;
        this.config = config;
    }

    async createSession(sessionConfig: any): Promise<CopilotSession> {
        // Create session with infinite sessions enabled
        this.session = await this.client.createSession({
            ...sessionConfig,
            infiniteSessions: {
                enabled: this.config.enabled,
                backgroundCompactionThreshold: this.config.backgroundThreshold,
                bufferExhaustionThreshold: this.config.urgentThreshold,
            },
        });

        // Listen for compaction events
        this.session.on('session.compaction_start', (event) => {
            console.log('🗜️ Background compaction started');
            this.isCompacting = true;
            this.onCompactionStart(event);
        });

        this.session.on('session.compaction_complete', (event) => {
            console.log('✅ Compaction complete');
            console.log(`   Before: ${event.data.tokensBefore} tokens`);
            console.log(`   After: ${event.data.tokensAfter} tokens`);
            console.log(`   Saved: ${event.data.tokensBefore - event.data.tokensAfter} tokens`);
            this.isCompacting = false;
            this.onCompactionComplete(event);
        });

        return this.session;
    }

    private async onCompactionStart(event: any): Promise<void> {
        if (!this.config.extractMemories) return;

        try {
            // Extract important information before compaction
            console.log('📝 Extracting memories before compaction...');
            
            const history = await this.session.getMessages();
            const memories = await this.extractMemories(history);
            
            if (memories.length > 0) {
                await this.writeMemories(memories);
                console.log(`✅ Extracted ${memories.length} memories`);
            }
        } catch (error) {
            console.error('❌ Failed to extract memories:', error);
        }
    }

    private async onCompactionComplete(event: any): Promise<void> {
        // Optional: Log compaction stats
        const stats = {
            timestamp: new Date().toISOString(),
            tokensBefore: event.data.tokensBefore,
            tokensAfter: event.data.tokensAfter,
            tokensSaved: event.data.tokensBefore - event.data.tokensAfter,
        };

        // Append to compaction log
        const logPath = path.join(
            PlatformPaths.getDataDir(),
            'compaction-log.jsonl'
        );
        
        await fs.appendFile(
            logPath,
            JSON.stringify(stats) + '\n'
        );
    }

    private async extractMemories(history: any[]): Promise<Memory[]> {
        // Use AI to identify important facts/decisions
        const relevant = history
            .filter(m => m.type === 'user.message' || m.type === 'assistant.message')
            .slice(-50);  // Last 50 messages to analyze

        if (relevant.length === 0) return [];

        const conversationText = relevant
            .map(m => `${m.type.startsWith('user') ? 'User' : 'Assistant'}: ${m.data.content}`)
            .join('\n\n');

        // Create temporary session for memory extraction
        const extractorSession = await this.client.createSession({
            model: 'gpt-4.1',
        });

        let extractedMemories = '';
        extractorSession.on('assistant.message', (event) => {
            extractedMemories = event.data.content;
        });

        await extractorSession.sendAndWait({
            prompt: `Analyze this conversation and extract important information worth remembering long-term.

Focus on:
- Key decisions made
- Important facts learned
- User preferences revealed
- Action items or TODOs
- Significant events

Format as a list of concise bullet points (one per line).
Skip small talk and temporary context.

Conversation:
${conversationText}

Extracted memories (bullet points):`
        });

        await extractorSession.destroy();

        // Parse bullets into Memory objects
        const bullets = extractedMemories
            .split('\n')
            .filter(line => line.trim().startsWith('-') || line.trim().startsWith('•'))
            .map(line => line.replace(/^[-•]\s*/, '').trim())
            .filter(line => line.length > 0);

        return bullets.map(text => ({
            text,
            timestamp: new Date().toISOString(),
            source: 'compaction',
        }));
    }

    private async writeMemories(memories: Memory[]): Promise<void> {
        const today = new Date().toISOString().split('T')[0];
        
        // Write to daily memory file
        const dailyPath = path.join(
            PlatformPaths.getWorkspaceDir(),
            'memory',
            `${today}.md`
        );

        await fs.mkdir(path.dirname(dailyPath), { recursive: true });

        const memoryText = memories
            .map(m => `- ${m.text} _(extracted during compaction)_`)
            .join('\n');

        await fs.appendFile(
            dailyPath,
            `\n## Compaction Extract (${new Date().toLocaleTimeString()})\n\n${memoryText}\n`
        );
    }

    getCompactionStatus(): {
        enabled: boolean;
        isCompacting: boolean;
        workspacePath?: string;
    } {
        return {
            enabled: this.config.enabled,
            isCompacting: this.isCompacting,
            workspacePath: this.session.workspacePath,
        };
    }
}

interface Memory {
    text: string;
    timestamp: string;
    source: string;
}
```

---

## Memory Extraction Strategy

**What to preserve before compaction:**

### 1. High-Priority Information

```typescript
const HIGH_PRIORITY_PATTERNS = [
    // Decisions
    /decided to/i,
    /we'll use/i,
    /going with/i,
    
    // User preferences
    /prefer/i,
    /like/i,
    /don't like/i,
    /hate/i,
    
    // Action items
    /todo/i,
    /need to/i,
    /must/i,
    /should/i,
    
    // Important facts
    /email.*:/i,        // Email addresses
    /phone.*:/i,        // Phone numbers
    /password/i,        // Credentials (to remind user to save)
    /API key/i,
];

function isHighPriority(message: string): boolean {
    return HIGH_PRIORITY_PATTERNS.some(pattern => pattern.test(message));
}
```

### 2. Semantic Clustering

```typescript
async function extractSemanticClusters(
    messages: Message[]
): Promise<{ topic: string; summary: string }[]> {
    // Group messages by topic
    // Summarize each cluster
    // Return condensed version
    
    const clusters = await clusterByTopic(messages);
    
    return clusters.map(cluster => ({
        topic: cluster.topic,
        summary: summarizeCluster(cluster.messages),
    }));
}
```

### 3. File-Based Memory

```typescript
// Before compaction: snapshot important files to memory/
async function snapshotContext(): Promise<void> {
    const today = new Date().toISOString().split('T')[0];
    const snapshotDir = path.join(
        PlatformPaths.getWorkspaceDir(),
        'memory',
        'snapshots',
        today
    );

    await fs.mkdir(snapshotDir, { recursive: true });

    // Copy important files
    const filesToSnapshot = [
        'SOUL.md',
        'USER.md',
        'TOOLS.md',
        'project-status.md',
    ];

    for (const file of filesToSnapshot) {
        const src = path.join(PlatformPaths.getWorkspaceDir(), file);
        const dest = path.join(snapshotDir, file);
        
        if (await fs.exists(src)) {
            await fs.copyFile(src, dest);
        }
    }
}
```

---

## Compaction Strategies

### Strategy 1: Rolling Window (SDK Default)

**What SDK does:**
- Keeps recent messages in full
- Compacts older messages into summary
- Preserves system instructions

**How we enhance:**
```typescript
// Before SDK compacts, extract memories
session.on('session.compaction_start', async () => {
    await extractAndSaveMemories();
});
```

### Strategy 2: Semantic Preservation

**Identify what matters:**
```typescript
interface MessageImportance {
    message: Message;
    score: number;  // 0.0-1.0
    reasons: string[];
}

async function scoreMessageImportance(msg: Message): Promise<MessageImportance> {
    let score = 0.0;
    const reasons: string[] = [];

    // Recency (more recent = more important)
    const ageMinutes = (Date.now() - msg.timestamp) / 60000;
    const recencyScore = Math.max(0, 1 - ageMinutes / 1440);  // Decay over 24h
    score += recencyScore * 0.3;
    reasons.push(`recency: ${recencyScore.toFixed(2)}`);

    // Contains high-priority patterns
    if (isHighPriority(msg.content)) {
        score += 0.4;
        reasons.push('high-priority pattern');
    }

    // Length (longer = potentially more important)
    const lengthScore = Math.min(1, msg.content.length / 500);
    score += lengthScore * 0.1;
    reasons.push(`length: ${lengthScore.toFixed(2)}`);

    // User message vs assistant (user input more important)
    if (msg.type === 'user.message') {
        score += 0.2;
        reasons.push('user message');
    }

    return { message: msg, score, reasons };
}
```

### Strategy 3: Checkpoint-Based

**Save full state periodically:**
```typescript
class CheckpointManager {
    private checkpointInterval = 50;  // Every 50 messages
    private messageCount = 0;

    async onMessage(message: Message): Promise<void> {
        this.messageCount++;

        if (this.messageCount % this.checkpointInterval === 0) {
            await this.createCheckpoint();
        }
    }

    private async createCheckpoint(): Promise<void> {
        const checkpoint = {
            timestamp: new Date().toISOString(),
            messageCount: this.messageCount,
            history: await this.session.getMessages(),
            workspaceState: await this.snapshotWorkspace(),
        };

        const checkpointPath = path.join(
            PlatformPaths.getDataDir(),
            'checkpoints',
            `checkpoint-${this.messageCount}.json`
        );

        await fs.mkdir(path.dirname(checkpointPath), { recursive: true });
        await fs.writeFile(checkpointPath, JSON.stringify(checkpoint, null, 2));

        console.log(`💾 Checkpoint created at message ${this.messageCount}`);
    }
}
```

---

## Compaction vs Fork Decision Tree

```
Context window filling up...
    │
    ├─ Is this a long, continuous conversation?
    │   └─ YES → Use compaction (preserve flow)
    │
    ├─ Need to switch context significantly?
    │   └─ YES → Fork new session (clean slate with summary)
    │
    ├─ Exploring alternatives?
    │   └─ YES → Fork (parallel exploration)
    │
    └─ General long-term operation?
        └─ YES → Use SDK infinite sessions (automatic)
```

**When to compact vs fork:**

| Scenario | Compact | Fork |
|----------|---------|------|
| Long continuous work session | ✅ | ❌ |
| Switch to new project | ❌ | ✅ |
| Explore design alternatives | ❌ | ✅ |
| Background monitoring | ✅ | ❌ |
| Heavy context dependency | ✅ | ❌ |
| Want fresh perspective | ❌ | ✅ |

---

## Manual Compaction (When SDK isn't enough)

**Sometimes you want control:**

```typescript
class ManualCompactionSession extends SmartCompactionSession {
    async compactNow(): Promise<void> {
        console.log('🗜️ Manual compaction requested...');

        // 1. Get full history
        const history = await this.session.getMessages();
        const current = await this.session.sessionId;

        console.log(`Current session: ${history.length} messages`);

        // 2. Extract memories
        const memories = await this.extractMemories(history);
        await this.writeMemories(memories);

        // 3. Create summary of conversation
        const summary = await this.summarizeHistory(history);

        // 4. Create new session with summary as context
        const newSession = await this.client.createSession({
            model: this.session.config.model,
            systemMessage: {
                content: `[Previous session summary]\n${summary}\n\n` +
                         `[Continue from here]`
            },
        });

        // 5. Destroy old session
        await this.session.destroy();
        this.session = newSession;

        console.log('✅ Manual compaction complete');
    }

    private async summarizeHistory(history: any[]): Promise<string> {
        // Use AI to create semantic summary
        const conversationText = history
            .filter(m => m.type === 'user.message' || m.type === 'assistant.message')
            .map(m => m.data.content)
            .join('\n\n');

        const summarySession = await this.client.createSession({
            model: 'gpt-4.1',
        });

        let summary = '';
        summarySession.on('assistant.message', (event) => {
            summary = event.data.content;
        });

        await summarySession.sendAndWait({
            prompt: `Summarize this conversation in 3-5 paragraphs, preserving:\n` +
                    `- Key context and background\n` +
                    `- Important decisions\n` +
                    `- Current state/progress\n` +
                    `- Any open questions or next steps\n\n` +
                    `Conversation:\n${conversationText}`
        });

        await summarySession.destroy();
        return summary;
    }
}
```

---

## Monitoring & Metrics

**Track context usage:**

```typescript
class ContextMonitor {
    private session: CopilotSession;
    private stats = {
        messagesTotal: 0,
        compactionsTotal: 0,
        tokensTotal: 0,
        tokensSaved: 0,
    };

    monitorSession(session: CopilotSession): void {
        this.session = session;

        session.on('user.message', () => {
            this.stats.messagesTotal++;
            this.checkUsage();
        });

        session.on('assistant.message', () => {
            this.stats.messagesTotal++;
            this.checkUsage();
        });

        session.on('session.compaction_complete', (event) => {
            this.stats.compactionsTotal++;
            this.stats.tokensSaved += event.data.tokensBefore - event.data.tokensAfter;
            this.stats.tokensTotal = event.data.tokensAfter;
        });
    }

    private async checkUsage(): Promise<void> {
        // Estimate current token usage (rough)
        const history = await this.session.getMessages();
        const estimatedTokens = history.reduce((sum, msg) => {
            return sum + (msg.data.content?.length || 0) / 4;  // Rough estimate
        }, 0);

        const contextLimit = this.getContextLimit();
        const usage = estimatedTokens / contextLimit;

        if (usage > 0.9) {
            console.warn(`⚠️ Context usage: ${(usage * 100).toFixed(1)}%`);
        }

        if (usage > 0.95) {
            console.error(`🚨 Context nearly full: ${(usage * 100).toFixed(1)}%`);
        }
    }

    private getContextLimit(): number {
        // Model-specific limits
        const limits: Record<string, number> = {
            'gpt-4.1': 128000,
            'gpt-5': 200000,
            'claude-sonnet-4.5': 200000,
            'claude-opus-4': 200000,
        };

        return limits[this.session.config.model] || 100000;
    }

    getStats() {
        return { ...this.stats };
    }
}
```

---

## Integration with Memory System

**Memory files serve as long-term context:**

```
Conversation History (Short-term)
    ↓
    [Compaction]
    ↓
Extracted Memories → Daily Files (Medium-term)
    ↓
    [Review & Consolidation]
    ↓
MEMORY.md (Long-term)
```

**Flow:**

1. **During conversation:** Full history in session
2. **Before compaction:** Extract important facts → `memory/YYYY-MM-DD.md`
3. **Periodically (daily/weekly):** Review daily files → Consolidate into `MEMORY.md`
4. **On session start:** Load `MEMORY.md` + recent daily files as context

**Implementation:**

```typescript
class MemoryIntegratedSession extends SmartCompactionSession {
    async loadMemoryContext(): Promise<string> {
        // Load MEMORY.md (long-term)
        const memoryPath = path.join(PlatformPaths.getWorkspaceDir(), 'MEMORY.md');
        let context = '';

        if (await fs.exists(memoryPath)) {
            context += await fs.readFile(memoryPath, 'utf-8');
            context += '\n\n---\n\n';
        }

        // Load recent daily memory files
        const today = new Date();
        const recentDays = [0, 1, 2];  // Today, yesterday, day before

        for (const daysAgo of recentDays) {
            const date = new Date(today);
            date.setDate(date.getDate() - daysAgo);
            const dateStr = date.toISOString().split('T')[0];

            const dailyPath = path.join(
                PlatformPaths.getWorkspaceDir(),
                'memory',
                `${dateStr}.md`
            );

            if (await fs.exists(dailyPath)) {
                const dailyContent = await fs.readFile(dailyPath, 'utf-8');
                context += `## ${dateStr}\n${dailyContent}\n\n`;
            }
        }

        return context;
    }

    async createSessionWithMemory(config: any): Promise<CopilotSession> {
        // Load memory context
        const memoryContext = await this.loadMemoryContext();

        // Create session with memory in system message
        return await this.createSession({
            ...config,
            systemMessage: {
                content: `${config.systemMessage?.content || ''}\n\n` +
                         `--- Memory Context ---\n${memoryContext}`
            },
        });
    }
}
```

---

## Advanced: Semantic Compaction with Embeddings

**For even smarter compaction:**

```typescript
import { embed } from 'some-embedding-library';

class EmbeddingBasedCompaction {
    async compactBySimilarity(messages: Message[]): Promise<Message[]> {
        // 1. Generate embeddings for all messages
        const embeddings = await Promise.all(
            messages.map(m => embed(m.content))
        );

        // 2. Cluster similar messages
        const clusters = await clusterBySimilarity(embeddings, messages);

        // 3. Summarize each cluster
        const summaries = await Promise.all(
            clusters.map(cluster => this.summarizeCluster(cluster))
        );

        // 4. Keep recent messages + cluster summaries
        const recent = messages.slice(-20);  // Last 20 messages in full
        const historical = summaries;  // Older messages as summaries

        return [...historical, ...recent];
    }

    private async summarizeCluster(cluster: Message[]): Promise<Message> {
        // Summarize a group of similar messages into one
        const combined = cluster.map(m => m.content).join('\n\n');
        const summary = await this.summarize(combined);

        return {
            type: 'system.message',
            content: `[Cluster summary: ${cluster.length} messages]\n${summary}`,
            timestamp: cluster[0].timestamp,
        };
    }
}
```

---

## Configuration

**User-facing config:**

```json
{
  "contextManagement": {
    "infiniteSessions": {
      "enabled": true,
      "backgroundThreshold": 0.75,
      "urgentThreshold": 0.90
    },
    "memoryExtraction": {
      "enabled": true,
      "extractOnCompaction": true,
      "writeToDailyFiles": true,
      "minImportanceScore": 0.6
    },
    "checkpoints": {
      "enabled": true,
      "intervalMessages": 50,
      "keepLast": 5
    },
    "monitoring": {
      "logCompactions": true,
      "warnAt": 0.85,
      "alertAt": 0.95
    }
  }
}
```

---

## Testing Strategy

**Test scenarios:**

```typescript
describe('Context Management', () => {
    it('should compact at 75% threshold', async () => {
        const session = new SmartCompactionSession(client, {
            backgroundThreshold: 0.75,
        });

        // Fill context to ~75%
        for (let i = 0; i < 100; i++) {
            await session.send({ prompt: 'Test message...' });
        }

        // Verify compaction was triggered
        expect(session.getCompactionStatus().isCompacting).toBe(true);
    });

    it('should extract memories before compaction', async () => {
        // ... test memory extraction
    });

    it('should preserve recent messages', async () => {
        // ... test that recent messages not lost
    });
});
```

---

## Edge Cases & Solutions

### 1. Compaction During Generation

**Problem:** Model is generating when compaction triggers

**Solution:** Defer compaction
```typescript
if (isGenerating) {
    console.log('⏳ Deferring compaction until generation complete...');
    pendingCompaction = true;
    return;
}
```

### 2. Rapid Message Bursts

**Problem:** Many messages sent quickly, multiple compactions

**Solution:** Debounce
```typescript
if (lastCompactionTime && Date.now() - lastCompactionTime < 60000) {
    console.log('⏭️ Skipping compaction (too soon after last one)');
    return;
}
```

### 3. Compaction Failure

**Problem:** Compaction fails, session stuck

**Solution:** Fallback to fork
```typescript
try {
    await performCompaction();
} catch (error) {
    console.error('❌ Compaction failed, forking instead...');
    await this.forkToNewSession();
}
```

---

## Performance Considerations

**Compaction cost:**
- SDK compaction: ~2-3 seconds (automatic)
- Memory extraction: ~5-10 seconds (AI call)
- Manual compaction: ~10-15 seconds (full summarization)

**Optimization:**
- ✅ Use SDK's background compaction (non-blocking)
- ✅ Extract memories asynchronously
- ✅ Batch memory writes
- ✅ Cache embeddings if using similarity-based compaction

---

## Recommended Implementation

**Phase 1: Use SDK Defaults** (Week 1)
```typescript
const session = await client.createSession({
    model: 'gpt-4.1',
    infiniteSessions: { enabled: true },
});
```

**Phase 2: Add Memory Extraction** (Week 2)
```typescript
session.on('session.compaction_start', async () => {
    await extractAndSaveMemories();
});
```

**Phase 3: Advanced Features** (Week 3+)
- Custom importance scoring
- Semantic clustering
- Checkpoint system
- Context monitoring dashboard

---

## Summary

**Strategy: SDK Infinite Sessions + Semantic Memory Layer**

| Component | Responsibility |
|-----------|----------------|
| Copilot SDK | Token tracking, automatic compaction, checkpoints |
| OpenClaw Lite | Memory extraction, importance scoring, file-based persistence |
| Memory Files | Long-term knowledge storage (MEMORY.md, daily files) |

**Key Design Principles:**
1. ✅ Let SDK handle automatic compaction (battle-tested)
2. ✅ Extract important facts before compaction (semantic memory)
3. ✅ Write to daily memory files (medium-term storage)
4. ✅ Consolidate into MEMORY.md (long-term storage)
5. ✅ Monitor context usage (warn before limit)
6. ✅ Graceful degradation (fork if compaction fails)

**Result:** Agent can run indefinitely without hitting context limits, while preserving important knowledge in persistent memory files.

Next: Implement `SmartCompactionSession` with SDK integration + memory extraction.
