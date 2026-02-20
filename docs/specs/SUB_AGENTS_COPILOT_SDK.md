# Sub-Agent Support in GitHub Copilot SDK

**Date:** 2026-02-20  
**Based on:** Copilot SDK Technical Preview (Jan 2026)

## TL;DR: Yes, but Different

The Copilot SDK **supports sub-agents through multiple independent sessions**, but **not** the way OpenClaw does (isolated spawning + inter-agent communication). You build sub-agent capabilities yourself using:

1. **Multiple Sessions** - Each session = independent conversation
2. **Custom Agents** - Specialized personas/prompts per session  
3. **Manual Orchestration** - You manage task routing and result passing

---

## What the SDK Provides

### 1. Multiple Independent Sessions

```typescript
const client = new CopilotClient();

// Main session
const mainSession = await client.createSession({ 
    model: "gpt-4.1" 
});

// Sub-agent session for code review
const codeReviewSession = await client.createSession({
    model: "gpt-4.1",
    sessionId: "code-reviewer",
});

// Sub-agent session for testing
const testSession = await client.createSession({
    model: "claude-sonnet-4.5",
    sessionId: "test-writer",
});
```

**What you get:**
- ✅ Fully isolated conversation histories
- ✅ Different models per session
- ✅ Parallel execution
- ✅ Session lifecycle management

**What's missing:**
- ❌ No built-in task spawning API
- ❌ No automatic result routing back to parent
- ❌ No inter-session messaging
- ❌ You manually orchestrate everything

---

### 2. Custom Agents (Personas)

```typescript
const session = await client.createSession({
    model: "gpt-4.1",
    systemMessage: {
        content: `You are a specialized code reviewer.
        Focus on security, performance, and best practices.
        Always provide actionable feedback.`
    }
});
```

**From the docs:**
> "Define specialized AI personas for specific tasks"

**What you get:**
- ✅ Customizable system prompts per session
- ✅ Can define agent behavior/expertise
- ✅ Persistent across conversation

**What's missing:**
- ❌ No agent registry/catalog
- ❌ No pre-built agent templates
- ❌ No agent discovery

---

## Comparison to OpenClaw

| Feature | OpenClaw | Copilot SDK |
|---------|----------|-------------|
| **Sub-agent spawning** | `sessions_spawn(task)` | Manual `createSession()` |
| **Automatic result routing** | ✅ Announces to parent | ❌ You handle |
| **Inter-agent communication** | `sessions_send()` | ❌ Manual orchestration |
| **Task isolation** | ✅ Isolated sessions | ✅ Independent sessions |
| **Cleanup** | Auto (`cleanup: "delete"`) | Manual `destroy()` |
| **Status tracking** | `sessions_list()` | `listSessions()` |
| **Context inheritance** | ❌ Fresh context | ❌ Fresh context |
| **Background execution** | ✅ Fire-and-forget | ⚠️ Must await |

---

## How to Build Sub-Agent Patterns

### Pattern 1: Task Delegation (OpenClaw-style)

```typescript
class SubAgentOrchestrator {
    constructor(private client: CopilotClient) {}

    async spawnTask(
        task: string, 
        agentType: 'code-review' | 'test-writer' | 'research'
    ): Promise<string> {
        // Create specialized session
        const session = await this.client.createSession({
            sessionId: `sub-${Date.now()}`,
            model: "gpt-4.1",
            systemMessage: this.getAgentPrompt(agentType),
        });

        // Collect result
        let result = '';
        session.on('assistant.message', (event) => {
            result = event.data.content;
        });

        // Send task and wait
        await session.sendAndWait({ prompt: task });

        // Cleanup
        await session.destroy();

        return result;
    }

    private getAgentPrompt(type: string): { content: string } {
        const prompts = {
            'code-review': { content: 'You are a senior code reviewer...' },
            'test-writer': { content: 'You are a TDD expert...' },
            'research': { content: 'You are a research specialist...' },
        };
        return prompts[type];
    }
}

// Usage
const orchestrator = new SubAgentOrchestrator(client);

// Spawn sub-agent for specific task
const review = await orchestrator.spawnTask(
    'Review this code for security issues:\n' + code,
    'code-review'
);

// Use result in main agent
await mainSession.send({ 
    prompt: `Here's the security review:\n${review}\n\nPlease fix the issues.` 
});
```

---

### Pattern 2: Parallel Sub-Agents

```typescript
async function parallelResearch(topics: string[]): Promise<Record<string, string>> {
    const results: Record<string, string> = {};

    // Spawn multiple sessions
    const sessions = await Promise.all(
        topics.map(topic => 
            client.createSession({
                model: "gpt-4.1",
                systemMessage: { 
                    content: "You are a research specialist. Be concise." 
                }
            })
        )
    );

    // Execute in parallel
    const responses = await Promise.all(
        sessions.map(async (session, i) => {
            const topic = topics[i];
            
            let result = '';
            session.on('assistant.message', (event) => {
                result = event.data.content;
            });

            await session.sendAndWait({ prompt: `Research: ${topic}` });
            return { topic, result };
        })
    );

    // Cleanup
    await Promise.all(sessions.map(s => s.destroy()));

    // Return results
    responses.forEach(({ topic, result }) => {
        results[topic] = result;
    });

    return results;
}

// Usage
const research = await parallelResearch([
    'MCP integration best practices',
    'TypeScript SDK patterns',
    'Async agent orchestration'
]);
```

---

### Pattern 3: Long-Running Background Sub-Agents

```typescript
class BackgroundAgent {
    private session: CopilotSession;
    private results: string[] = [];

    async start(client: CopilotClient, agentPrompt: string) {
        this.session = await client.createSession({
            model: "gpt-4.1",
            systemMessage: { content: agentPrompt },
            streaming: true,
        });

        // Collect results as they arrive
        this.session.on('assistant.message', (event) => {
            this.results.push(event.data.content);
        });
    }

    async executeTask(task: string): Promise<void> {
        // Fire-and-forget style
        this.session.send({ prompt: task });
    }

    async getResults(): Promise<string[]> {
        return [...this.results];
    }

    async stop() {
        await this.session.destroy();
    }
}

// Usage: Long-running monitoring agent
const monitor = new BackgroundAgent();
await monitor.start(client, 'You monitor system health...');

// Periodically send tasks
setInterval(() => {
    monitor.executeTask('Check system status');
}, 60000);

// Later, get accumulated results
const status = await monitor.getResults();
```

---

## Session Lifecycle Management

```typescript
// List all active sessions
const sessions = await client.listSessions();
console.log(`Active sessions: ${sessions.length}`);

sessions.forEach(s => {
    console.log(`- ${s.sessionId} (started: ${s.startTime})`);
});

// Resume an existing session
const resumed = await client.resumeSession('sub-agent-123');
await resumed.sendAndWait({ prompt: 'Continue from where you left off' });

// Delete a completed sub-agent session
await client.deleteSession('sub-agent-123');
```

---

## What's Different from OpenClaw

### OpenClaw Approach (Opinionated, High-Level)

```typescript
// OpenClaw - fire and forget, auto-routing
const result = await sessions_spawn({
    task: "Review this code for security issues",
    agentId: "code-review",
    cleanup: "delete"  // Auto-cleanup
});
// Result automatically announces back to main session!
```

**Philosophy:**
- High-level abstraction
- Built-in orchestration
- Automatic result delivery
- Opinionated workflow

---

### Copilot SDK Approach (Flexible, Low-Level)

```typescript
// Copilot SDK - manual orchestration, full control
const session = await client.createSession({
    sessionId: "code-review",
    systemMessage: { content: "You are a code reviewer..." }
});

const result = await session.sendAndWait({ prompt: "Review this code..." });
console.log(result.data.content);  // You handle the result

await session.destroy();  // You manage lifecycle
```

**Philosophy:**
- Low-level primitives
- Full control
- Build your own orchestration
- Flexible patterns

---

## Building OpenClaw-Style Sub-Agents

Here's a complete wrapper that mimics OpenClaw's `sessions_spawn`:

```typescript
interface SpawnOptions {
    task: string;
    agentId?: string;
    model?: string;
    cleanup?: 'delete' | 'keep';
    announceBack?: boolean;
}

class OpenClawStyleOrchestrator {
    private subAgents = new Map<string, CopilotSession>();

    constructor(
        private client: CopilotClient,
        private mainSession: CopilotSession
    ) {}

    async spawn(options: SpawnOptions): Promise<string> {
        const { 
            task, 
            agentId = `sub-${Date.now()}`,
            model = "gpt-4.1",
            cleanup = "delete",
            announceBack = true
        } = options;

        // Create sub-agent session
        const subSession = await this.client.createSession({
            sessionId: agentId,
            model,
            systemMessage: this.getAgentPrompt(agentId),
        });

        this.subAgents.set(agentId, subSession);

        // Execute task
        let result = '';
        subSession.on('assistant.message', (event) => {
            result = event.data.content;
        });

        await subSession.sendAndWait({ prompt: task });

        // Announce back to main session
        if (announceBack) {
            await this.mainSession.send({
                prompt: `Sub-agent "${agentId}" completed task:\n\n${result}`
            });
        }

        // Cleanup
        if (cleanup === 'delete') {
            await subSession.destroy();
            this.subAgents.delete(agentId);
        }

        return result;
    }

    async sendToSubAgent(agentId: string, message: string): Promise<void> {
        const session = this.subAgents.get(agentId);
        if (!session) throw new Error(`Sub-agent ${agentId} not found`);
        await session.send({ prompt: message });
    }

    async listSubAgents(): Promise<string[]> {
        return Array.from(this.subAgents.keys());
    }

    private getAgentPrompt(agentId: string): { content: string } {
        // Load from config or defaults
        return { content: `You are sub-agent: ${agentId}` };
    }
}

// Usage (now looks like OpenClaw!)
const orchestrator = new OpenClawStyleOrchestrator(client, mainSession);

await orchestrator.spawn({
    task: "Research MCP integration patterns",
    agentId: "researcher",
    cleanup: "delete",
    announceBack: true
});

// Main session receives the result automatically
```

---

## Pros and Cons

### Pros of Copilot SDK Approach

✅ **Full control** - Build exactly the orchestration you need  
✅ **Flexibility** - Not locked into one pattern  
✅ **Transparency** - Know exactly what's happening  
✅ **Composability** - Combine with other patterns  

### Cons vs OpenClaw

❌ **More boilerplate** - You write orchestration code  
❌ **No conventions** - Must establish your own patterns  
❌ **Manual routing** - You handle result passing  
❌ **No built-in cleanup** - Must track and destroy sessions  

---

## Recommendation for OpenClaw Lite

**Strategy: Build a thin orchestration layer**

```
OpenClaw Lite Architecture:
┌─────────────────────────────────────┐
│   OpenClaw Lite Core                │
│   ┌─────────────────────────────┐   │
│   │ SubAgentManager             │   │  ← Your abstraction
│   │ - spawn()                   │   │
│   │ - sessions_send()           │   │
│   │ - sessions_list()           │   │
│   └─────────────┬───────────────┘   │
│                 │                    │
│   ┌─────────────▼───────────────┐   │
│   │ Copilot SDK                 │   │  ← Low-level primitive
│   │ - createSession()           │   │
│   │ - multiple sessions         │   │
│   └─────────────────────────────┘   │
└─────────────────────────────────────┘
```

**Implementation Phases:**

1. **Phase 1:** Basic multi-session support (use SDK directly)
2. **Phase 2:** Build `SubAgentManager` class (OpenClaw-style API)
3. **Phase 3:** Add auto-routing and cleanup
4. **Phase 4:** Agent registry and templates

This gives you:
- ✅ OpenClaw's ergonomics
- ✅ Copilot SDK's flexibility
- ✅ Gradual complexity curve
- ✅ Production-tested runtime

---

## Summary

**Sub-agent support in Copilot SDK:**

| Aspect | Status |
|--------|--------|
| Multiple sessions | ✅ Native support |
| Custom agent personas | ✅ Via `systemMessage` |
| Parallel execution | ✅ Async/await |
| Inter-agent communication | ⚠️ Manual (no built-in) |
| Task spawning API | ❌ Build yourself |
| Auto result routing | ❌ Build yourself |
| Session lifecycle | ✅ Full control |

**Bottom line:** The SDK provides the **primitives** for sub-agents (independent sessions, custom prompts, parallel execution), but **not the high-level orchestration** that OpenClaw has. You'll need to build a thin wrapper to get OpenClaw-style `sessions_spawn()` ergonomics.

This is actually **good for OpenClaw Lite** - you can:
1. Start simple (direct SDK usage)
2. Add orchestration gradually
3. Customize to your exact needs
4. Avoid complexity you don't need yet

The SDK gives you flexibility; you add the opinions.

---

## Advanced Pattern: Session Forking

**Use Case:** You need to execute a subtask that requires **full context** from the current conversation, but you don't want intermediate work cluttering the main thread.

### The Fork Concept

```
Main Session (lots of context)
    │
    ├─ fork() → Child Session (cloned context)
    │              │
    │              ├─ Execute focused subtask
    │              ├─ Generate intermediate artifacts
    │              └─ return result
    │
    └─ receive result, continue with enriched context
```

**Difference from Spawn:**

| Aspect | Spawn (Fresh) | Fork (Clone) |
|--------|---------------|--------------|
| **Context** | ❌ Empty (fresh start) | ✅ Full parent history |
| **Use case** | Independent task | Context-dependent subtask |
| **Cost** | Low tokens | High tokens (duplicated context) |
| **Isolation** | Complete | Shared initial state |
| **Result** | Standalone | Builds on parent knowledge |

---

### When to Fork vs Spawn

**Use Fork when:**
- ✅ Subtask needs understanding of prior conversation
- ✅ Exploring alternative approaches without polluting main thread
- ✅ Generating detailed artifacts (code, docs) without intermediate clutter
- ✅ "What if" scenarios that build on current state

**Use Spawn when:**
- ✅ Independent task (research, API calls)
- ✅ Specialized agent with different expertise
- ✅ Parallel work that doesn't need shared context
- ✅ Reducing token costs

**Examples:**

```typescript
// ❌ BAD: Spawn for context-heavy task
await spawn({
    task: "Refactor the authentication module we just discussed"
    // Sub-agent doesn't know what was discussed!
});

// ✅ GOOD: Fork for context-heavy task
const result = await fork({
    task: "Refactor the authentication module, keeping our requirements"
    // Fork has full conversation history
});

// ✅ GOOD: Spawn for independent research
await spawn({
    task: "Research OAuth2 best practices"
    // Doesn't need conversation context
});

// ✅ GOOD: Fork for exploration
const designOptions = await fork({
    task: "Explore 3 alternative API designs, considering our constraints"
    // Needs to know the constraints discussed
});
```

---

### Implementation Design

#### 1. Fork API

```typescript
interface ForkOptions {
    task: string;
    // How much context to include
    contextDepth?: 'full' | 'recent' | 'summary';
    // Whether to keep the fork alive after task
    persistent?: boolean;
    // Max messages to clone (for 'recent')
    recentCount?: number;
    // Custom system message override
    systemMessage?: string;
    // Model (defaults to parent's model)
    model?: string;
}

interface ForkResult {
    result: string;           // The task result
    forkSessionId: string;    // For debugging/inspection
    tokenUsage: {
        input: number;        // Tokens in cloned context
        output: number;       // Tokens in subtask execution
    };
}

class SessionWithFork extends CopilotSession {
    async fork(options: ForkOptions): Promise<ForkResult> {
        // Implementation below
    }
}
```

---

#### 2. Context Cloning Strategies

**Strategy A: Full Clone (Maximum Context)**

```typescript
async fork(options: ForkOptions): Promise<ForkResult> {
    // Get full message history from parent
    const parentMessages = await this.getMessages();
    
    // Create child session
    const childSession = await this.client.createSession({
        sessionId: `fork-${this.sessionId}-${Date.now()}`,
        model: options.model || this.config.model,
        systemMessage: options.systemMessage 
            ? { content: options.systemMessage }
            : this.config.systemMessage,
    });

    // Replay parent messages into child
    // (SDK doesn't expose direct history injection, so we "prime" it)
    const contextSummary = this.summarizeMessages(parentMessages);
    
    await childSession.send({
        prompt: `[Context from parent session]\n${contextSummary}\n\n` +
                `Now, execute this task:\n${options.task}`
    });

    // Wait for result
    let result = '';
    childSession.on('assistant.message', (event) => {
        result = event.data.content;
    });

    await new Promise<void>((resolve) => {
        childSession.on('session.idle', () => resolve());
    });

    // Cleanup unless persistent
    const forkSessionId = childSession.sessionId;
    if (!options.persistent) {
        await childSession.destroy();
    }

    return { result, forkSessionId, tokenUsage: { input: 0, output: 0 } };
}

private summarizeMessages(messages: SessionEvent[]): string {
    // Extract user/assistant messages only
    const relevant = messages.filter(m => 
        m.type === 'user.message' || m.type === 'assistant.message'
    );

    return relevant.map(m => {
        const role = m.type.startsWith('user') ? 'User' : 'Assistant';
        const content = m.data.content || '';
        return `${role}: ${content}`;
    }).join('\n\n');
}
```

**Pros:**
- ✅ Child has complete context
- ✅ Can reference any prior discussion

**Cons:**
- ❌ High token cost (duplicate history)
- ❌ May exceed context window for long sessions

---

**Strategy B: Recent Messages Only**

```typescript
async fork(options: ForkOptions): Promise<ForkResult> {
    const parentMessages = await this.getMessages();
    
    // Take only last N messages
    const recentCount = options.recentCount || 10;
    const recentMessages = parentMessages.slice(-recentCount);

    const contextSummary = this.summarizeMessages(recentMessages);
    
    const childSession = await this.client.createSession({
        sessionId: `fork-${this.sessionId}-${Date.now()}`,
        model: options.model || this.config.model,
    });

    await childSession.send({
        prompt: `[Recent context]\n${contextSummary}\n\n` +
                `Task: ${options.task}`
    });

    // ... rest same as Strategy A
}
```

**Pros:**
- ✅ Lower token cost
- ✅ Focused on relevant recent context

**Cons:**
- ⚠️ May miss important earlier context

---

**Strategy C: Semantic Summary (Advanced)**

```typescript
async fork(options: ForkOptions): Promise<ForkResult> {
    const parentMessages = await this.getMessages();
    
    // Use main session to summarize its own context
    const summarySession = await this.client.createSession({
        model: "gpt-4.1",
    });

    const fullHistory = this.summarizeMessages(parentMessages);
    
    summarySession.on('assistant.message', async (event) => {
        const summary = event.data.content;
        
        // Now create fork with summarized context
        const childSession = await this.client.createSession({
            sessionId: `fork-${this.sessionId}-${Date.now()}`,
            model: options.model || this.config.model,
        });

        await childSession.send({
            prompt: `[Context summary]\n${summary}\n\n` +
                    `Task: ${options.task}`
        });

        // ... continue
    });

    await summarySession.sendAndWait({
        prompt: `Summarize this conversation in 3-5 paragraphs, ` +
                `preserving key decisions and context:\n\n${fullHistory}`
    });

    await summarySession.destroy();
    
    // ... rest of implementation
}
```

**Pros:**
- ✅ Efficient token usage
- ✅ Semantic compression preserves important info
- ✅ Scales to very long conversations

**Cons:**
- ❌ More complex
- ❌ Summary quality depends on model
- ❌ Two-step process (summary + fork)

---

#### 3. Result Integration

After fork completes, integrate result back into parent:

```typescript
// In main session
const forkResult = await session.fork({
    task: "Design 3 alternative API architectures"
});

// Automatically inject result into parent context
await session.send({
    prompt: `[Fork completed]\n${forkResult.result}\n\n` +
            `Which architecture should we proceed with?`
});
```

Or make it automatic:

```typescript
class SessionWithFork extends CopilotSession {
    async fork(options: ForkOptions): Promise<ForkResult> {
        // ... fork execution ...

        // Auto-inject result back into parent
        if (options.autoIntegrate !== false) {
            await this.send({
                prompt: `[Subtask completed]\n${result}`,
                mode: 'enqueue'  // Don't block
            });
        }

        return { result, forkSessionId, tokenUsage };
    }
}
```

---

#### 4. Persistent Forks (Branching)

Keep fork alive for iterative refinement:

```typescript
// Create persistent fork
const fork = await session.fork({
    task: "Draft API documentation",
    persistent: true
});

// Get the fork session for further interaction
const forkSession = client.getSession(fork.forkSessionId);

// Refine in fork
await forkSession.sendAndWait({
    prompt: "Add more examples to the authentication section"
});

// Eventually merge back
const finalDocs = await forkSession.sendAndWait({
    prompt: "Output the final documentation"
});

await session.send({
    prompt: `Here's the final documentation:\n${finalDocs.data.content}`
});

// Clean up
await forkSession.destroy();
```

---

#### 5. Fork Tree (Advanced)

Forks can fork recursively:

```
Main Session
    │
    ├─ fork("Design API") → Design Session
    │     │
    │     ├─ fork("REST design") → REST Session
    │     ├─ fork("GraphQL design") → GraphQL Session
    │     └─ merge results
    │
    └─ receive consolidated design
```

```typescript
class ForkTree {
    private forks = new Map<string, CopilotSession>();

    async forkWithSubforks(
        parentSession: CopilotSession,
        task: string,
        subtasks: string[]
    ): Promise<string> {
        // Create parent fork
        const parentFork = await parentSession.fork({
            task: `Coordinate these subtasks: ${subtasks.join(', ')}`,
            persistent: true
        });

        const parentForkSession = client.getSession(parentFork.forkSessionId);

        // Create child forks from parent fork
        const childResults = await Promise.all(
            subtasks.map(subtask => 
                parentForkSession.fork({ task: subtask })
            )
        );

        // Parent fork synthesizes
        const synthesis = await parentForkSession.sendAndWait({
            prompt: `Synthesize these results:\n\n` +
                    childResults.map((r, i) => 
                        `${subtasks[i]}:\n${r.result}`
                    ).join('\n\n---\n\n')
        });

        await parentForkSession.destroy();

        return synthesis.data.content;
    }
}
```

---

### Complete Fork Implementation

```typescript
import { CopilotClient, CopilotSession, SessionEvent } from '@github/copilot-sdk';

interface ForkOptions {
    task: string;
    contextDepth?: 'full' | 'recent' | 'summary';
    recentCount?: number;
    persistent?: boolean;
    autoIntegrate?: boolean;
    systemMessage?: string;
    model?: string;
}

interface ForkResult {
    result: string;
    forkSessionId: string;
    tokenUsage: { input: number; output: number };
}

export class ForkableSession {
    private client: CopilotClient;
    private session: CopilotSession;

    constructor(client: CopilotClient, session: CopilotSession) {
        this.client = client;
        this.session = session;
    }

    async fork(options: ForkOptions): Promise<ForkResult> {
        const {
            task,
            contextDepth = 'recent',
            recentCount = 20,
            persistent = false,
            autoIntegrate = true,
            systemMessage,
            model
        } = options;

        // 1. Get context from parent
        const parentMessages = await this.session.getMessages();
        let contextPrompt: string;

        if (contextDepth === 'full') {
            contextPrompt = this.formatMessages(parentMessages);
        } else if (contextDepth === 'recent') {
            const recent = parentMessages.slice(-recentCount);
            contextPrompt = this.formatMessages(recent);
        } else {
            // 'summary' mode - use parent to summarize itself
            contextPrompt = await this.summarizeContext(parentMessages);
        }

        // 2. Create child session
        const childSession = await this.client.createSession({
            sessionId: `fork-${this.session.sessionId}-${Date.now()}`,
            model: model || 'gpt-4.1',
            systemMessage: systemMessage ? { content: systemMessage } : undefined,
        });

        // 3. Prime with context and execute task
        let result = '';
        let inputTokens = 0;
        let outputTokens = 0;

        childSession.on('assistant.message', (event) => {
            result = event.data.content;
        });

        const done = new Promise<void>((resolve) => {
            childSession.on('session.idle', () => resolve());
        });

        await childSession.send({
            prompt: `[Forked from parent session - context provided below]\n\n` +
                    `--- Context ---\n${contextPrompt}\n\n` +
                    `--- Task ---\n${task}\n\n` +
                    `Execute this task with the above context in mind.`
        });

        await done;

        const forkSessionId = childSession.sessionId;

        // 4. Cleanup if not persistent
        if (!persistent) {
            await childSession.destroy();
        }

        // 5. Auto-integrate result back to parent
        if (autoIntegrate) {
            await this.session.send({
                prompt: `[Fork completed: "${task}"]\n\nResult:\n${result}`,
                mode: 'enqueue'
            });
        }

        return {
            result,
            forkSessionId,
            tokenUsage: { input: inputTokens, output: outputTokens }
        };
    }

    private formatMessages(messages: SessionEvent[]): string {
        const relevant = messages.filter(m =>
            m.type === 'user.message' || m.type === 'assistant.message'
        );

        return relevant.map(m => {
            const role = m.type.startsWith('user') ? 'User' : 'Assistant';
            const content = m.data.content || '';
            return `${role}: ${content}`;
        }).join('\n\n');
    }

    private async summarizeContext(messages: SessionEvent[]): Promise<string> {
        const fullHistory = this.formatMessages(messages);
        
        const summarySession = await this.client.createSession({
            model: 'gpt-4.1',
        });

        let summary = '';
        summarySession.on('assistant.message', (event) => {
            summary = event.data.content;
        });

        await summarySession.sendAndWait({
            prompt: `Summarize this conversation in 3-5 concise paragraphs, ` +
                    `preserving key decisions, context, and requirements:\n\n` +
                    `${fullHistory}`
        });

        await summarySession.destroy();

        return summary;
    }

    // Proxy methods to underlying session
    async send(options: any) {
        return this.session.send(options);
    }

    async sendAndWait(options: any) {
        return this.session.sendAndWait(options);
    }

    on(eventType: any, handler: any) {
        return this.session.on(eventType, handler);
    }

    get sessionId() {
        return this.session.sessionId;
    }
}

// Usage
const client = new CopilotClient();
const baseSession = await client.createSession({ model: 'gpt-4.1' });
const session = new ForkableSession(client, baseSession);

// Use session normally
await session.sendAndWait({ 
    prompt: "Let's design a new API. Requirements: REST, auth, rate limiting..." 
});

// Fork for detailed exploration
const designResult = await session.fork({
    task: "Draft detailed API endpoint specifications with examples",
    contextDepth: 'full',
    autoIntegrate: true
});

// Main session now has the design and can continue
await session.sendAndWait({ 
    prompt: "Based on that design, what database schema do we need?" 
});
```

---

### Fork vs Spawn Decision Tree

```
Need to execute subtask?
    │
    ├─ Does it need current conversation context?
    │   ├─ YES → Use Fork
    │   │         ├─ Full context? → contextDepth: 'full'
    │   │         ├─ Recent only? → contextDepth: 'recent'
    │   │         └─ Long session? → contextDepth: 'summary'
    │   │
    │   └─ NO → Use Spawn
    │             ├─ Specialized agent? → Custom systemMessage
    │             ├─ Different model? → Specify model
    │             └─ Independent task → Fresh session
    │
    └─ Want to explore "what if" without polluting main?
        └─ YES → Use Fork (persistent: true for iterative refinement)
```

---

### Token Cost Analysis

**Example: Long design session with fork**

```
Main session history: 50 messages (~30k tokens)

Scenario 1: Fork with contextDepth: 'full'
- Context replication: ~30k tokens
- Task execution: ~5k tokens
- Total: ~35k tokens
- Cost: HIGH, but complete context

Scenario 2: Fork with contextDepth: 'recent' (20 messages)
- Context replication: ~12k tokens
- Task execution: ~5k tokens
- Total: ~17k tokens
- Cost: MEDIUM, recent context only

Scenario 3: Fork with contextDepth: 'summary'
- Summary generation: ~30k input + ~1k output
- Context replication: ~1k tokens (summary)
- Task execution: ~5k tokens
- Total: ~37k tokens (but saves on future forks)
- Cost: HIGH initial, LOW ongoing

Scenario 4: Spawn fresh agent
- Context replication: 0 tokens
- Task execution: ~5k tokens (+ need to re-explain context)
- Total: ~8k tokens
- Cost: LOW, but may miss important context
```

**Recommendation:**
- Short sessions (<20 messages): Use `contextDepth: 'full'`
- Medium sessions (20-50 messages): Use `contextDepth: 'recent'`
- Long sessions (>50 messages): Use `contextDepth: 'summary'`
- Independent work: Use spawn instead

---

### Real-World Fork Scenarios

**1. Code Refactoring with Context**

```typescript
// Main session: discussing architecture
await session.sendAndWait({
    prompt: "Our auth module needs to support OAuth2, JWT, and API keys..."
});

// Fork to generate implementation without cluttering main chat
const impl = await session.fork({
    task: "Generate complete implementation of the auth module " +
          "with all three methods, following our discussed requirements",
    contextDepth: 'full',
    autoIntegrate: false  // Don't inject full code into main
});

// Save implementation, summarize back to main
await fs.writeFile('auth.ts', impl.result);
await session.send({
    prompt: "I've implemented the auth module in auth.ts. Ready for review."
});
```

**2. Exploring Design Alternatives**

```typescript
// Main session: gathered requirements
await session.sendAndWait({
    prompt: "We need a caching layer. Requirements: ..."
});

// Fork to explore options
const options = await session.fork({
    task: "Compare 3 caching strategies (Redis, in-memory, CDN) " +
          "for our use case. Pros/cons of each.",
    contextDepth: 'recent'
});

// Main session reviews options
await session.sendAndWait({
    prompt: "Based on those options, I think Redis makes sense. " +
            "What's the implementation plan?"
});
```

**3. Documentation Generation**

```typescript
// Long session developing a feature
// ... many messages ...

// Fork to generate docs without interrupting flow
const docs = await session.fork({
    task: "Write comprehensive API documentation for the features " +
          "we've discussed, with examples and error codes",
    contextDepth: 'summary',  // Long session, use summary
    persistent: true
});

// Refine docs in fork
const forkSession = client.getSession(docs.forkSessionId);
await forkSession.sendAndWait({
    prompt: "Add a quickstart guide and troubleshooting section"
});

// Get final docs
const final = await forkSession.sendAndWait({
    prompt: "Output the complete documentation in markdown format"
});

await fs.writeFile('API.md', final.data.content);
await forkSession.destroy();

// Continue main session
await session.sendAndWait({
    prompt: "Docs are ready. What's next?"
});
```

---

## Summary: Sub-Agent Patterns in OpenClaw Lite

### Pattern Hierarchy

```
1. Direct Session Use
   └─ Simple, manual orchestration

2. Spawn (Fresh Agent)
   └─ Independent tasks, specialized agents

3. Fork (Context Clone)
   └─ Context-dependent subtasks

4. Fork Tree (Recursive)
   └─ Complex multi-level delegation

5. Persistent Forks (Branches)
   └─ Iterative refinement, parallel exploration
```

### Implementation Roadmap

**Phase 1: Basic Multi-Session**
- ✅ Use SDK directly
- ✅ Manual orchestration
- ✅ Simple spawn patterns

**Phase 2: Spawn Abstraction**
- ✅ `SubAgentManager` class
- ✅ Agent registry
- ✅ Result routing

**Phase 3: Fork Capability**
- ✅ `ForkableSession` wrapper
- ✅ Context cloning strategies
- ✅ Auto-integration

**Phase 4: Advanced Orchestration**
- ✅ Fork trees
- ✅ Persistent forks
- ✅ Token optimization

### Recommended Architecture

```typescript
// Core abstraction layer
class OpenClawLiteSession {
    // Basic usage
    async send(prompt: string): Promise<string>;
    
    // Spawn fresh agent
    async spawn(task: string, agentId?: string): Promise<string>;
    
    // Fork with context
    async fork(task: string, options?: ForkOptions): Promise<ForkResult>;
    
    // Agent management
    async listAgents(): Promise<AgentMetadata[]>;
    async sendToAgent(agentId: string, message: string): Promise<void>;
}
```

This gives you:
- ✅ OpenClaw's ergonomics
- ✅ Copilot SDK's flexibility
- ✅ Fork capability for context-heavy work
- ✅ Clear upgrade path from simple to complex
