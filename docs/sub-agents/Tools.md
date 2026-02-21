# Sub-Agent System Tools

Tool definitions for agent-accessible sub-agent operations.

## Overview

The sub-agent system exposes tools through the Phase 0 tool system, enabling agents to:
- Spawn sub-agents for delegation
- Fork sessions with context
- List and manage active agents
- Query agent status

## Tool Registration

Tools are registered during bootstrap in `src/agent/sub-agents/tools.ts`:

```typescript
import { ToolRegistry } from '../core/tools/ToolRegistry.js';
import { Container, Tokens } from '../composition/Container.js';

export function registerSubAgentTools(registry: ToolRegistry) {
  registry.register({
    name: 'sessions_spawn',
    description: 'Spawn a sub-agent to handle a task',
    parameters: { /* ... */ },
    handler: async (params) => { /* ... */ },
  });

  // Additional tools...
}
```

---

## Tool: sessions_spawn

Spawn a new sub-agent to handle a delegated task.

### Definition

```typescript
{
  name: 'sessions_spawn',
  description: 'Spawn a sub-agent to handle a specific task. The sub-agent runs independently with its own context.',
  parameters: {
    type: 'object',
    properties: {
      task: {
        type: 'string',
        description: 'Detailed task description for the sub-agent',
        required: true
      },
      label: {
        type: 'string',
        description: 'Optional label to identify the agent',
        required: false
      },
      model: {
        type: 'string',
        description: 'Override model selection (e.g., gpt-codex-5.3)',
        required: false
      },
      context: {
        type: 'array',
        description: 'Optional initial context messages',
        required: false
      },
      timeout: {
        type: 'number',
        description: 'Timeout in milliseconds (default: 300000)',
        required: false
      }
    }
  }
}
```

### Usage

**Basic spawn:**
```typescript
const result = await toolSystem.invoke('sessions_spawn', {
  task: 'Analyze this code for security vulnerabilities',
  label: 'security-checker'
});

console.log(result.response);
```

**With context:**
```typescript
const result = await toolSystem.invoke('sessions_spawn', {
  task: 'Review this code',
  context: [
    { role: 'system', content: 'You are a security expert' },
    { role: 'user', content: 'Code: function login(user, pass) { ... }' }
  ]
});
```

**With model override:**
```typescript
const result = await toolSystem.invoke('sessions_spawn', {
  task: 'Implement a complex algorithm',
  model: 'gpt-codex-5.3'
});
```

### Response

```typescript
{
  agentId: string;         // Unique agent identifier
  response: string;        // Agent's response
  model: string;           // Model used
  tokensUsed: number;      // Tokens consumed
  duration: number;        // Execution time (ms)
}
```

### Use Cases

- **Task Delegation**: "Please spawn an agent to research X while I work on Y"
- **Parallel Work**: "Spawn 3 agents to analyze files A, B, and C"
- **Specialized Tasks**: "Spawn a code agent to implement this feature"
- **Isolation**: "Spawn an agent with a fresh context to evaluate this objectively"

---

## Tool: sessions_spawn_multiple

Spawn multiple sub-agents in parallel.

### Definition

```typescript
{
  name: 'sessions_spawn_multiple',
  description: 'Spawn multiple sub-agents in parallel for concurrent task execution',
  parameters: {
    type: 'object',
    properties: {
      tasks: {
        type: 'array',
        description: 'Array of spawn task configurations',
        items: {
          type: 'object',
          properties: {
            task: { type: 'string', required: true },
            label: { type: 'string', required: false },
            model: { type: 'string', required: false }
          }
        },
        required: true
      }
    }
  }
}
```

### Usage

```typescript
const results = await toolSystem.invoke('sessions_spawn_multiple', {
  tasks: [
    { task: 'Analyze file A.ts', label: 'analyzer-a' },
    { task: 'Analyze file B.ts', label: 'analyzer-b' },
    { task: 'Analyze file C.ts', label: 'analyzer-c' }
  ]
});

results.forEach((result, i) => {
  console.log(`Task ${i}:`, result.response);
});
```

### Response

```typescript
Array<{
  agentId: string;
  response: string;
  model: string;
  tokensUsed: number;
  duration: number;
}>
```

---

## Tool: sessions_fork

Fork a new session from an existing session with context inheritance.

### Definition

```typescript
{
  name: 'sessions_fork',
  description: 'Fork a new sub-agent from current session, inheriting context',
  parameters: {
    type: 'object',
    properties: {
      task: {
        type: 'string',
        description: 'Task for the forked agent',
        required: true
      },
      parentSessionId: {
        type: 'string',
        description: 'Parent session ID to fork from',
        required: true
      },
      contextDepth: {
        type: 'string',
        enum: ['full', 'recent', 'summary'],
        description: 'Context inheritance strategy',
        required: false,
        default: 'recent'
      },
      recentCount: {
        type: 'number',
        description: 'Number of recent messages (for recent strategy)',
        required: false,
        default: 10
      },
      label: {
        type: 'string',
        description: 'Optional label for forked agent',
        required: false
      }
    }
  }
}
```

### Usage

**Fork with recent context:**
```typescript
const fork = await toolSystem.invoke('sessions_fork', {
  task: 'Summarize our discussion about database design',
  parentSessionId: currentSessionId,
  contextDepth: 'recent',
  recentCount: 20
});
```

**Fork with full context:**
```typescript
const fork = await toolSystem.invoke('sessions_fork', {
  task: 'Review all decisions we made today',
  parentSessionId: currentSessionId,
  contextDepth: 'full'
});
```

**Fork with summary:**
```typescript
const fork = await toolSystem.invoke('sessions_fork', {
  task: 'What are the main topics we discussed?',
  parentSessionId: currentSessionId,
  contextDepth: 'summary'
});
```

### Response

```typescript
{
  agentId: string;
  response: string;
  forkedFrom: string;
  contextStrategy: 'full' | 'recent' | 'summary';
  contextMessageCount: number;
  model: string;
}
```

### Use Cases

- **Context-Aware Analysis**: Fork to analyze conversation with full history
- **Summaries**: Fork with summary to get high-level overview
- **Branching**: Fork to explore alternative approaches
- **Incremental Work**: Fork with recent context for continuation

---

## Tool: sessions_list

List all active sub-agents.

### Definition

```typescript
{
  name: 'sessions_list',
  description: 'List all active sub-agents and their status',
  parameters: {
    type: 'object',
    properties: {}
  }
}
```

### Usage

```typescript
const agents = await toolSystem.invoke('sessions_list', {});

agents.forEach(agent => {
  console.log(`${agent.label}: ${agent.status}`);
});
```

### Response

```typescript
Array<{
  agentId: string;
  label: string;
  status: 'active' | 'completed' | 'failed';
  startTime: Date;
  model: string;
  task?: string;
}>
```

---

## Tool: sessions_destroy

Forcefully terminate a sub-agent.

### Definition

```typescript
{
  name: 'sessions_destroy',
  description: 'Terminate a specific sub-agent',
  parameters: {
    type: 'object',
    properties: {
      agentId: {
        type: 'string',
        description: 'Agent ID to terminate',
        required: true
      }
    }
  }
}
```

### Usage

```typescript
await toolSystem.invoke('sessions_destroy', {
  agentId: 'agent-123'
});
```

### Response

```typescript
{
  success: boolean;
  agentId: string;
  message: string;
}
```

---

## Tool: sessions_compact

Manually trigger context compaction for current session.

### Definition

```typescript
{
  name: 'sessions_compact',
  description: 'Manually compact the current session context',
  parameters: {
    type: 'object',
    properties: {
      sessionId: {
        type: 'string',
        description: 'Session ID to compact',
        required: true
      }
    }
  }
}
```

### Usage

```typescript
const result = await toolSystem.invoke('sessions_compact', {
  sessionId: currentSessionId
});

console.log(`Compacted: ${result.messagesBefore} → ${result.messagesAfter}`);
console.log(`Saved ${result.tokensSaved} tokens`);
```

### Response

```typescript
{
  sessionId: string;
  messagesBefore: number;
  messagesAfter: number;
  tokensSaved: number;
  memoriesExtracted: number;
  filePath?: string;
}
```

---

## Tool: sessions_checkpoint

Create a checkpoint of current session state.

### Definition

```typescript
{
  name: 'sessions_checkpoint',
  description: 'Create a checkpoint of the current session',
  parameters: {
    type: 'object',
    properties: {
      sessionId: {
        type: 'string',
        description: 'Session ID to checkpoint',
        required: true
      }
    }
  }
}
```

### Usage

```typescript
const checkpoint = await toolSystem.invoke('sessions_checkpoint', {
  sessionId: currentSessionId
});

console.log('Checkpoint created:', checkpoint.id);
```

### Response

```typescript
{
  id: string;
  sessionId: string;
  messageCount: number;
  tokenCount: number;
  timestamp: Date;
}
```

---

## Tool: sessions_restore

Restore session from a checkpoint.

### Definition

```typescript
{
  name: 'sessions_restore',
  description: 'Restore session state from a checkpoint',
  parameters: {
    type: 'object',
    properties: {
      checkpointId: {
        type: 'string',
        description: 'Checkpoint ID to restore',
        required: true
      }
    }
  }
}
```

### Usage

```typescript
const context = await toolSystem.invoke('sessions_restore', {
  checkpointId: 'checkpoint-456'
});

console.log(`Restored ${context.length} messages`);
```

---

## Tool Selection Guide

### When to use `sessions_spawn`:

✅ **Use when:**
- Need to delegate independent tasks
- Want parallel execution
- Require isolated context
- Task complexity requires different model

❌ **Don't use when:**
- Simple computation (use built-in functions)
- Need to maintain conversation flow
- Task is trivial (overhead not worth it)

### When to use `sessions_fork`:

✅ **Use when:**
- Need context-aware analysis
- Want to explore alternatives
- Summarizing conversation
- Branching discussions

❌ **Don't use when:**
- No context needed (use `spawn` instead)
- Context is irrelevant to task
- Starting fresh conversation

### When to use `sessions_compact`:

✅ **Use when:**
- Context approaching limits
- Want to save tokens
- Need to extract memories
- Performance degrading

❌ **Don't use when:**
- Context still small
- Recent messages are all important
- In middle of complex discussion

---

## Common Patterns

### Pattern: Research & Summarize

```typescript
// Step 1: Spawn researchers
const researchers = await toolSystem.invoke('sessions_spawn_multiple', {
  tasks: [
    { task: 'Research topic A', label: 'researcher-a' },
    { task: 'Research topic B', label: 'researcher-b' },
    { task: 'Research topic C', label: 'researcher-c' }
  ]
});

// Step 2: Spawn summarizer with research results
const summary = await toolSystem.invoke('sessions_spawn', {
  task: 'Summarize these research findings',
  context: [
    { role: 'user', content: `Research A: ${researchers[0].response}` },
    { role: 'user', content: `Research B: ${researchers[1].response}` },
    { role: 'user', content: `Research C: ${researchers[2].response}` }
  ]
});
```

### Pattern: Iterative Refinement

```typescript
// Step 1: Initial draft
const draft = await toolSystem.invoke('sessions_spawn', {
  task: 'Write initial draft of feature X'
});

// Step 2: Fork to review
const review = await toolSystem.invoke('sessions_fork', {
  task: 'Review and suggest improvements',
  parentSessionId: currentSessionId,
  contextDepth: 'recent'
});

// Step 3: Spawn editor with feedback
const final = await toolSystem.invoke('sessions_spawn', {
  task: 'Revise draft based on feedback',
  context: [
    { role: 'user', content: `Draft: ${draft.response}` },
    { role: 'user', content: `Feedback: ${review.response}` }
  ]
});
```

### Pattern: Code Review Pipeline

```typescript
// Spawn specialized agents
const results = await toolSystem.invoke('sessions_spawn_multiple', {
  tasks: [
    { task: 'Check security issues', label: 'security', model: 'gpt-codex-5.3' },
    { task: 'Check performance', label: 'performance', model: 'gpt-codex-5.3' },
    { task: 'Check style', label: 'style' },
    { task: 'Check tests', label: 'tests' }
  ]
});

// Aggregate findings
const report = `
Security: ${results[0].response}
Performance: ${results[1].response}
Style: ${results[2].response}
Tests: ${results[3].response}
`;
```

---

## Error Handling

All tools return errors in consistent format:

```typescript
{
  error: string;           // Error message
  code: string;            // Error code
  details?: any;           // Additional details
}
```

**Common Error Codes:**
- `VALIDATION_ERROR`: Invalid parameters
- `NOT_FOUND`: Resource not found
- `TIMEOUT`: Operation timeout
- `INTERNAL_ERROR`: Unexpected error

**Example:**
```typescript
try {
  const result = await toolSystem.invoke('sessions_spawn', {
    task: ''  // Invalid: empty task
  });
} catch (error) {
  if (error.code === 'VALIDATION_ERROR') {
    console.error('Invalid parameters:', error.message);
  }
}
```

---

## Performance Considerations

- **Parallel spawns** are faster than sequential
- **Recent context** strategy is most efficient
- **Summary strategy** best for very long contexts
- **Checkpointing** adds minimal overhead
- **Compaction** saves tokens but takes time

---

## Security

- Tools respect session boundaries
- No cross-session access without explicit fork
- Agents cannot access other agents' context
- All operations are audited via events

---

## See Also

- [API.md](./API.md) - Direct API usage (non-tool)
- [Events.md](./Events.md) - Event monitoring
- [Examples.md](./Examples.md) - More usage examples
