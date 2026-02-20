# Self-Modification & Context Reloading

**Problem:** Agent edits SOUL.md, AGENTS.md, or other instruction files during a session. How do these changes take effect?

**Date:** 2026-02-20

---

## The Challenge

```
Agent Session (running)
    ↓
Agent edits SOUL.md: "Be more concise"
    ↓
??? How does this take effect ???
```

**Without reloading:**
- ❌ Agent continues with old instructions
- ❌ Changes only take effect next session
- ❌ Frustrating UX

**With reloading:**
- ✅ Changes take effect immediately
- ⚠️ Mid-conversation reload complexity
- ⚠️ Context window implications

---

## Approaches (Ranked by Complexity)

### 1. No Reload (Simplest)

**How it works:**
- Agent edits files
- Changes take effect on next session start
- Explicit session restart required

```typescript
// Agent edits SOUL.md
await fs.writeFile('SOUL.md', updatedContent);

// Changes NOT applied yet
await session.send({ prompt: "Test new behavior" });  // Still uses old SOUL.md

// User must restart
await client.stop();
const newClient = new CopilotClient();
const newSession = await newClient.createSession();  // NOW loads new SOUL.md
```

**Pros:**
- ✅ Dead simple
- ✅ No edge cases
- ✅ Clear separation

**Cons:**
- ❌ Poor UX (manual restart)
- ❌ Breaks flow
- ❌ Agent can't iterate on its own instructions

**Verdict:** ⛔ Too limited for self-modifying agent

---

### 2. Manual Reload Command (Recommended ⭐)

**How it works:**
- Agent edits files
- Agent calls `reload()` function
- New session created with updated context

```typescript
class ReloadableSession {
    private client: CopilotClient;
    private currentSession: CopilotSession;
    private config: SessionConfig;

    async reload(): Promise<void> {
        console.log('🔄 Reloading instructions...');

        // 1. Get current conversation history
        const history = await this.currentSession.getMessages();
        
        // 2. Destroy old session
        await this.currentSession.destroy();
        
        // 3. Load updated instruction files
        const updatedInstructions = await this.loadInstructions();
        
        // 4. Create new session with updated instructions
        this.currentSession = await this.client.createSession({
            ...this.config,
            systemMessage: {
                content: updatedInstructions,
            },
        });

        // 5. Optionally: Replay recent context
        // (See strategies below)
        await this.replayRecentContext(history);

        console.log('✅ Instructions reloaded');
    }

    private async loadInstructions(): Promise<string> {
        const soulMd = await fs.readFile('SOUL.md', 'utf-8');
        const agentsMd = await fs.readFile('AGENTS.md', 'utf-8');
        const userMd = await fs.readFile('USER.md', 'utf-8');
        
        return `${soulMd}\n\n${agentsMd}\n\n${userMd}`;
    }

    private async replayRecentContext(history: SessionEvent[], count = 5): Promise<void> {
        // Replay last N messages to preserve context
        const recent = history
            .filter(m => m.type === 'user.message' || m.type === 'assistant.message')
            .slice(-count);

        for (const msg of recent) {
            // Inject as system context (not as real messages)
            await this.currentSession.send({
                prompt: `[Context from previous session]\n${msg.data.content}`,
                mode: 'enqueue'
            });
        }
    }
}
```

**Usage:**

```typescript
// Agent workflow
await session.send({ prompt: "Edit SOUL.md to be more concise" });

// Agent edits file
await fs.writeFile('SOUL.md', updatedContent);

// Agent triggers reload
await session.reload();

// New behavior takes effect
await session.send({ prompt: "Test new concise mode" });
```

**Pros:**
- ✅ Explicit, predictable
- ✅ Agent controls timing
- ✅ Can preserve context
- ✅ No surprise reloads

**Cons:**
- ⚠️ Agent must remember to call reload()
- ⚠️ Context replay adds tokens

**Verdict:** ⭐ **RECOMMENDED** - Best balance

---

### 3. Automatic File Watching (Most Seamless)

**How it works:**
- File watcher monitors instruction files
- On change detected: automatic reload
- Transparent to agent

```typescript
import chokidar from 'chokidar';

class AutoReloadSession extends ReloadableSession {
    private watcher: chokidar.FSWatcher | null = null;

    startWatching(files: string[]): void {
        this.watcher = chokidar.watch(files, {
            persistent: true,
            ignoreInitial: true,
            awaitWriteFinish: {
                stabilityThreshold: 500,  // Wait for write to complete
                pollInterval: 100
            }
        });

        this.watcher.on('change', async (path) => {
            console.log(`📝 Detected change in ${path}`);
            await this.reload();
        });
    }

    stopWatching(): void {
        if (this.watcher) {
            this.watcher.close();
            this.watcher = null;
        }
    }
}

// Usage
const session = new AutoReloadSession(client, config);
session.startWatching([
    'SOUL.md',
    'AGENTS.md',
    'USER.md',
    'TOOLS.md'
]);

// Agent edits file - reload happens automatically!
await session.send({ prompt: "Edit SOUL.md to be more humorous" });
// ... file gets edited ...
// 🔄 Reloading instructions... (automatic)
// ✅ Instructions reloaded
```

**Pros:**
- ✅ Seamless UX
- ✅ Agent doesn't need to remember
- ✅ Works for manual edits too (user edits file outside app)

**Cons:**
- ⚠️ Surprise reloads mid-conversation
- ⚠️ File system overhead
- ⚠️ Race conditions (edit while generating)
- ⚠️ More complexity

**Verdict:** ✨ **ADVANCED** - Great UX, more complexity

---

### 4. Incremental Injection (No Session Restart)

**How it works:**
- Instead of restarting session, inject updated instructions as new message
- Relies on context window to override earlier instructions

```typescript
class IncrementalReloadSession {
    async reload(): Promise<void> {
        const updatedInstructions = await this.loadInstructions();

        // Inject as high-priority system message
        await this.currentSession.send({
            prompt: `[SYSTEM INSTRUCTION UPDATE - HIGHEST PRIORITY]\n\n` +
                    `The following instructions supersede all previous instructions:\n\n` +
                    `${updatedInstructions}\n\n` +
                    `Acknowledge and apply these updated instructions immediately.`,
            mode: 'immediate'
        });

        console.log('✅ Instructions injected');
    }
}
```

**Pros:**
- ✅ No session restart
- ✅ Preserves full conversation history
- ✅ Faster than restart

**Cons:**
- ❌ Relies on model following "override" instructions
- ❌ Old instructions still in context (confusion risk)
- ❌ Context window bloat (instructions duplicated)
- ❌ Unclear which instructions are "active"

**Verdict:** ⚠️ **RISKY** - Model may not reliably override

---

### 5. Session Fork on Reload (Cleanest Separation)

**How it works:**
- On reload, fork the session with new instructions
- Old session continues with old instructions (archived)
- New session starts with updated instructions + recent context

```typescript
class ForkReloadSession extends ForkableSession {
    async reloadViaFork(): Promise<CopilotSession> {
        console.log('🔄 Reloading via fork...');

        // 1. Load updated instructions
        const updatedInstructions = await this.loadInstructions();

        // 2. Fork with updated system message
        const forkResult = await this.fork({
            task: "Continue conversation with updated instructions",
            systemMessage: updatedInstructions,
            contextDepth: 'recent',  // Bring recent context
            persistent: true,  // Keep this as new main session
        });

        // 3. Switch to forked session
        const newSession = this.client.getSession(forkResult.forkSessionId);

        // 4. Archive old session
        await this.session.destroy();

        console.log('✅ Reloaded via fork');
        return newSession;
    }
}
```

**Pros:**
- ✅ Clean separation (old vs new instructions)
- ✅ Can compare before/after behavior
- ✅ Preserves old session for debugging

**Cons:**
- ⚠️ More complex (fork + session swap)
- ⚠️ Context replay overhead

**Verdict:** 🎯 **CLEANEST** - Best for debugging/comparison

---

## Recommended Strategy: Hybrid Approach

**Combine Manual + Automatic:**

```typescript
export class SmartReloadSession extends ReloadableSession {
    private autoReload: boolean;
    private watcher: chokidar.FSWatcher | null = null;
    private reloadDebounce: NodeJS.Timeout | null = null;

    constructor(
        client: CopilotClient,
        config: SessionConfig,
        options: { autoReload?: boolean } = {}
    ) {
        super(client, config);
        this.autoReload = options.autoReload ?? false;

        if (this.autoReload) {
            this.startWatching();
        }
    }

    private startWatching(): void {
        const watchFiles = [
            path.join(PlatformPaths.getWorkspaceDir(), 'SOUL.md'),
            path.join(PlatformPaths.getWorkspaceDir(), 'AGENTS.md'),
            path.join(PlatformPaths.getWorkspaceDir(), 'USER.md'),
            path.join(PlatformPaths.getWorkspaceDir(), 'TOOLS.md'),
        ];

        this.watcher = chokidar.watch(watchFiles, {
            persistent: true,
            ignoreInitial: true,
            awaitWriteFinish: {
                stabilityThreshold: 1000,  // Wait 1s after last write
                pollInterval: 100
            }
        });

        this.watcher.on('change', (filePath) => {
            console.log(`📝 Detected change in ${path.basename(filePath)}`);
            
            // Debounce: multiple files may change at once
            if (this.reloadDebounce) {
                clearTimeout(this.reloadDebounce);
            }

            this.reloadDebounce = setTimeout(async () => {
                await this.reload();
            }, 500);
        });
    }

    async reload(): Promise<void> {
        console.log('🔄 Reloading instructions...');

        try {
            // Get current state
            const history = await this.currentSession.getMessages();
            const sessionId = this.currentSession.sessionId;

            // Load updated instructions
            const updatedInstructions = await this.loadInstructions();

            // Destroy old session
            await this.currentSession.destroy();

            // Create new session with updated instructions
            this.currentSession = await this.client.createSession({
                ...this.config,
                sessionId: `${sessionId}-reloaded-${Date.now()}`,
                systemMessage: {
                    content: updatedInstructions,
                },
            });

            // Replay recent context (last 5 messages)
            await this.replayRecentContext(history, 5);

            console.log('✅ Instructions reloaded successfully');

            // Optional: Notify agent
            await this.currentSession.send({
                prompt: '[System] Your instruction files have been reloaded. New behavior is active.',
                mode: 'enqueue'
            });

        } catch (error) {
            console.error('❌ Failed to reload instructions:', error);
            throw error;
        }
    }

    async destroy(): Promise<void> {
        // Stop watching
        if (this.watcher) {
            await this.watcher.close();
        }

        if (this.reloadDebounce) {
            clearTimeout(this.reloadDebounce);
        }

        await super.destroy();
    }
}
```

**Usage:**

```typescript
// Mode 1: Manual reload (explicit control)
const session = new SmartReloadSession(client, config, { autoReload: false });
await session.send({ prompt: "Update my instructions" });
// ... agent edits files ...
await session.reload();  // Explicit reload

// Mode 2: Auto-reload (seamless)
const session = new SmartReloadSession(client, config, { autoReload: true });
await session.send({ prompt: "Update my instructions" });
// ... agent edits files ...
// 🔄 Reloading instructions... (automatic)
```

---

## Context Replay Strategies

When reloading, you need to preserve recent context. Options:

### Strategy 1: Last N Messages

```typescript
private async replayRecentContext(history: SessionEvent[], count = 5): Promise<void> {
    const recent = history
        .filter(m => m.type === 'user.message' || m.type === 'assistant.message')
        .slice(-count);

    const contextSummary = recent
        .map(m => `${m.type.startsWith('user') ? 'User' : 'Assistant'}: ${m.data.content}`)
        .join('\n\n');

    await this.currentSession.send({
        prompt: `[Recent context before reload]\n${contextSummary}`,
        mode: 'enqueue'
    });
}
```

**Pros:** Simple, preserves exact wording  
**Cons:** Fixed count may miss important context

---

### Strategy 2: Semantic Summary

```typescript
private async replayRecentContext(history: SessionEvent[]): Promise<void> {
    // Use temporary session to summarize
    const summarySession = await this.client.createSession({
        model: 'gpt-4.1',
    });

    const fullHistory = history
        .filter(m => m.type === 'user.message' || m.type === 'assistant.message')
        .map(m => m.data.content)
        .join('\n\n');

    let summary = '';
    summarySession.on('assistant.message', (event) => {
        summary = event.data.content;
    });

    await summarySession.sendAndWait({
        prompt: `Summarize this conversation in 2-3 sentences, focusing on key context:\n\n${fullHistory}`
    });

    await summarySession.destroy();

    // Inject summary into new session
    await this.currentSession.send({
        prompt: `[Context summary before reload]\n${summary}`,
        mode: 'enqueue'
    });
}
```

**Pros:** Efficient token usage, semantic compression  
**Cons:** More complex, extra API call

---

### Strategy 3: Sliding Window

```typescript
private async replayRecentContext(
    history: SessionEvent[],
    tokenLimit = 2000
): Promise<void> {
    const messages = history
        .filter(m => m.type === 'user.message' || m.type === 'assistant.message')
        .reverse();  // Start from most recent

    let context = '';
    let estimatedTokens = 0;

    for (const msg of messages) {
        const content = msg.data.content;
        const msgTokens = content.length / 4;  // Rough estimate

        if (estimatedTokens + msgTokens > tokenLimit) {
            break;  // Stop before exceeding limit
        }

        context = `${msg.type}: ${content}\n\n${context}`;
        estimatedTokens += msgTokens;
    }

    await this.currentSession.send({
        prompt: `[Recent context (last ~${Math.round(estimatedTokens)} tokens)]\n${context}`,
        mode: 'enqueue'
    });
}
```

**Pros:** Respects token budget  
**Cons:** Rough estimation, may cut mid-conversation

---

## Special Case: Mid-Generation Reload

**Problem:** Agent is generating a response when reload happens

```
Agent: "Let me update SOUL.md to be more..."
    [File watcher triggers reload]
    [Session destroyed mid-generation]
❌ Response cut off
```

**Solution: Defer Reload**

```typescript
class SafeReloadSession extends SmartReloadSession {
    private isGenerating = false;
    private pendingReload = false;

    async send(options: any): Promise<string> {
        this.isGenerating = true;
        
        try {
            return await super.send(options);
        } finally {
            this.isGenerating = false;

            // Process pending reload
            if (this.pendingReload) {
                this.pendingReload = false;
                await this.reload();
            }
        }
    }

    async reload(): Promise<void> {
        if (this.isGenerating) {
            console.log('⏳ Deferring reload until generation completes...');
            this.pendingReload = true;
            return;
        }

        await super.reload();
    }
}
```

---

## Configuration

**User-facing config:**

```json
{
  "instructionReload": {
    "mode": "auto",
    "watchFiles": [
      "SOUL.md",
      "AGENTS.md",
      "USER.md",
      "TOOLS.md"
    ],
    "debounceMs": 500,
    "contextReplay": {
      "enabled": true,
      "strategy": "recent",
      "recentCount": 5,
      "tokenLimit": 2000
    },
    "notifyAgent": true
  }
}
```

**Modes:**
- `"manual"` - Agent must call `reload()`
- `"auto"` - Automatic file watching
- `"prompt"` - Ask before reloading (interactive)

---

## Cross-Platform File Watching

**chokidar works on Windows + Linux:**

```typescript
import chokidar from 'chokidar';

// Works identically on both platforms
const watcher = chokidar.watch([
    path.join(workspace, 'SOUL.md'),
    path.join(workspace, 'AGENTS.md')
], {
    persistent: true,
    ignoreInitial: true,
    // Windows-specific: use polling as fallback
    usePolling: process.platform === 'win32',
    interval: 100,
    awaitWriteFinish: {
        stabilityThreshold: 1000,
        pollInterval: 100
    }
});

watcher.on('change', (path) => {
    console.log(`File changed: ${path}`);
});
```

**Platform differences:**
- Linux: Uses inotify (native FS events)
- Windows: Uses polling (less efficient but reliable)

---

## Edge Cases

### 1. Malformed File After Edit

**Problem:** Agent edits SOUL.md with syntax errors

**Solution: Validation + Rollback**

```typescript
async reload(): Promise<void> {
    try {
        // Load and validate
        const newInstructions = await this.loadInstructions();
        this.validateInstructions(newInstructions);

        // If valid, proceed with reload
        await this.performReload(newInstructions);

    } catch (error) {
        console.error('❌ Invalid instructions after reload:', error);
        
        // Rollback to last known good
        console.log('🔄 Rolling back to previous instructions...');
        await this.loadBackup();
    }
}

private validateInstructions(content: string): void {
    // Basic validation
    if (!content || content.trim().length === 0) {
        throw new Error('Instructions are empty');
    }

    if (content.length < 100) {
        throw new Error('Instructions suspiciously short');
    }

    // Check for required sections
    if (!content.includes('SOUL.md') && !content.includes('AGENTS.md')) {
        throw new Error('Missing expected instruction sections');
    }
}

private async loadBackup(): Promise<void> {
    // Load from backup file
    const backupPath = path.join(PlatformPaths.getCacheDir(), 'instructions-backup.txt');
    const backup = await fs.readFile(backupPath, 'utf-8');
    await this.performReload(backup);
}
```

### 2. Concurrent Edits

**Problem:** Multiple files edited simultaneously

**Solution: Debouncing (already implemented above)**

### 3. Circular Reload

**Problem:** Reload triggers another reload

**Solution: Lock mechanism**

```typescript
private reloadLock = false;

async reload(): Promise<void> {
    if (this.reloadLock) {
        console.log('⏭️ Reload already in progress, skipping...');
        return;
    }

    this.reloadLock = true;

    try {
        await this.performReload();
    } finally {
        this.reloadLock = false;
    }
}
```

---

## Performance Considerations

**Reload Cost:**
- Session destruction: ~100ms
- File reading: ~10ms
- New session creation: ~500ms
- Context replay: ~1000ms (depends on size)
- **Total: ~1.6s per reload**

**Optimization:**
- ✅ Debounce file changes (wait for write to finish)
- ✅ Replay only recent context (not full history)
- ✅ Use semantic summary for long sessions
- ✅ Defer reload if generating

---

## Implementation Checklist

- [ ] `ReloadableSession` class with manual reload
- [ ] File watcher integration (chokidar)
- [ ] Auto-reload mode
- [ ] Context replay strategies (recent/summary/sliding)
- [ ] Reload debouncing
- [ ] Mid-generation deferral
- [ ] Validation + rollback
- [ ] Config options (manual/auto/prompt)
- [ ] Cross-platform testing (Linux + Windows)
- [ ] Performance benchmarking

---

## Recommended Implementation

**Start with Manual, Add Auto Later:**

**Phase 1:** Manual reload only
```typescript
const session = new ReloadableSession(client, config);
// Agent explicitly triggers reload
```

**Phase 2:** Add auto-reload option
```typescript
const session = new SmartReloadSession(client, config, { autoReload: true });
// Automatic, transparent reloading
```

**Phase 3:** Advanced features
- Validation + rollback
- Smart deferral
- Semantic summary replay

---

## Summary

**Recommended Approach: Hybrid Manual + Auto**

| Mode | Use Case | Complexity |
|------|----------|------------|
| Manual | Explicit control, debugging | Low |
| Auto | Seamless UX, production use | Medium |
| Fork | Cleanest separation, comparison | High |

**Implementation:**
1. Start with manual reload (simple, reliable)
2. Add file watching for auto-reload (better UX)
3. Add context replay (preserve conversation flow)
4. Add validation/rollback (safety)

**Key Design Principles:**
- ✅ Cross-platform file watching (chokidar)
- ✅ Debounce to handle burst edits
- ✅ Defer reload during generation
- ✅ Replay recent context to preserve flow
- ✅ Validate before applying changes

Next: Implement `ReloadableSession` with manual reload first, then add auto-reload.
