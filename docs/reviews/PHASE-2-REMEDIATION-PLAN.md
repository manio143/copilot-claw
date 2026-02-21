# Phase 2 Gap Remediation Plan

**Date:** 2026-02-21  
**Goal:** Complete Phase 2 sub-agent system with full agent-driven capability  
**Estimated Time:** 5-7 hours total

---

## Overview

This plan addresses gaps identified in `PHASE-2-GAP-ANALYSIS.md`, prioritizing tool registration to enable agent-driven sub-agent spawning.

---

## Priority 1: Tool Registration Implementation

**Goal:** Enable main agent to spawn sub-agents via natural language commands

**Estimated Time:** 2-3 hours

### Task 1.1: Define Tool Schemas (30 min)

**File:** `src/agent/sub-agents/tool-schemas.ts` (new)

**Implementation:**
```typescript
export const SubAgentToolSchemas = {
  sessions_spawn: {
    name: 'sessions_spawn',
    description: 'Spawn a new sub-agent to handle a specific task in parallel',
    parameters: {
      type: 'object',
      properties: {
        task: {
          type: 'string',
          description: 'Detailed description of the task for the sub-agent to perform',
        },
        agentId: {
          type: 'string',
          description: 'Optional custom identifier for the sub-agent',
          optional: true,
        },
        cleanup: {
          type: 'string',
          enum: ['delete', 'keep'],
          description: 'Whether to auto-cleanup after completion (default: delete)',
          default: 'delete',
        },
        model: {
          type: 'string',
          description: 'Override model selection (otherwise auto-selected based on task complexity)',
          optional: true,
        },
        timeout: {
          type: 'number',
          description: 'Timeout in seconds (default: 600)',
          optional: true,
        },
      },
      required: ['task'],
    },
  },
  
  sessions_fork: {
    name: 'sessions_fork',
    description: 'Fork current session with context to handle a related subtask',
    parameters: {
      type: 'object',
      properties: {
        task: {
          type: 'string',
          description: 'Task for the forked session',
        },
        contextStrategy: {
          type: 'string',
          enum: ['full', 'recent', 'summary'],
          description: 'How much context to include (full=all, recent=last N, summary=AI-generated)',
          default: 'recent',
        },
        recentMessages: {
          type: 'number',
          description: 'Number of recent messages to include (for recent strategy)',
          default: 10,
          optional: true,
        },
      },
      required: ['task'],
    },
  },
  
  sessions_list: {
    name: 'sessions_list',
    description: 'List all active sub-agent sessions',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  
  sessions_send: {
    name: 'sessions_send',
    description: 'Send a message to an existing sub-agent session',
    parameters: {
      type: 'object',
      properties: {
        agentId: {
          type: 'string',
          description: 'ID of the sub-agent to send the message to',
        },
        message: {
          type: 'string',
          description: 'Message content to send',
        },
      },
      required: ['agentId', 'message'],
    },
  },
};
```

**Test:**
```typescript
// tests/unit/sub-agents/tool-schemas.test.ts
describe('SubAgentToolSchemas', () => {
  it('should have all 4 tool schemas defined', () => {
    expect(SubAgentToolSchemas.sessions_spawn).toBeDefined();
    expect(SubAgentToolSchemas.sessions_fork).toBeDefined();
    expect(SubAgentToolSchemas.sessions_list).toBeDefined();
    expect(SubAgentToolSchemas.sessions_send).toBeDefined();
  });
  
  it('should have required fields for sessions_spawn', () => {
    const schema = SubAgentToolSchemas.sessions_spawn;
    expect(schema.name).toBe('sessions_spawn');
    expect(schema.description).toBeDefined();
    expect(schema.parameters.required).toContain('task');
  });
});
```

**Commit:** `feat(sub-agents): define tool schemas for all 4 sub-agent tools`

---

### Task 1.2: Implement Tool Registration (60 min)

**File:** `src/agent/sub-agents/tools.ts` (modify)

**Implementation:**

Replace stubs with real registration:

```typescript
import { IToolRegistry } from '../../core/tools/IToolRegistry.js'; // Phase 0
import { OpenClawStyleOrchestrator } from './OpenClawStyleOrchestrator.js';
import { ForkableSession } from './ForkableSession.js';
import { SubAgentToolSchemas } from './tool-schemas.js';

/**
 * Register sub-agent tools with Phase 0 tool system
 */
export function registerSubAgentTools(
  toolRegistry: IToolRegistry,
  orchestrator: OpenClawStyleOrchestrator,
  forkable: ForkableSession
): void {
  // 1. Register sessions_spawn
  toolRegistry.register({
    ...SubAgentToolSchemas.sessions_spawn,
    handler: async (params: any) => sessionsSpawnTool(orchestrator, params),
  });
  
  // 2. Register sessions_fork
  toolRegistry.register({
    ...SubAgentToolSchemas.sessions_fork,
    handler: async (params: any) => sessionsForkTool(forkable, params),
  });
  
  // 3. Register sessions_list
  toolRegistry.register({
    ...SubAgentToolSchemas.sessions_list,
    handler: async () => sessionsListTool(orchestrator),
  });
  
  // 4. Register sessions_send
  toolRegistry.register({
    ...SubAgentToolSchemas.sessions_send,
    handler: async (params: any) => sessionsSendTool(orchestrator, params),
  });
  
  console.log('✅ Registered 4 sub-agent tools with tool system');
}

// Tool handlers (already implemented, just wire them up)
export async function sessionsSpawnTool(
  orchestrator: OpenClawStyleOrchestrator,
  params: { task: string; agentId?: string; cleanup?: 'delete' | 'keep'; model?: string; timeout?: number }
): Promise<string> {
  // Existing implementation stays the same
  // ...
}

// ... other tool handlers ...
```

**Files to modify:**
- `src/agent/sub-agents/tools.ts` - Replace stubs with real registration
- `src/composition/registerSubAgents.ts` - Wire up tool registration

**Changes to `src/composition/registerSubAgents.ts`:**
```typescript
import { registerSubAgentTools } from '../agent/sub-agents/tools.js';

export function registerSubAgents(): void {
  // ... existing SubAgentManager, ModelSelector, etc. registration ...
  
  // Register sub-agent tools with tool system
  Container.registerSingleton(Tokens.SubAgentToolsRegistrar, () => {
    const toolRegistry = Container.resolve<IToolRegistry>(Tokens.ToolRegistry);
    const orchestrator = Container.resolve<OpenClawStyleOrchestrator>(Tokens.OpenClawStyleOrchestrator);
    const forkable = Container.resolve<ForkableSession>(Tokens.ForkableSession);
    
    registerSubAgentTools(toolRegistry, orchestrator, forkable);
  });
}
```

**Test:**
```typescript
// tests/integration/tool-registration.test.ts
describe('Sub-Agent Tool Registration', () => {
  beforeEach(async () => {
    Container.reset();
    await bootstrap();
  });
  
  it('should register all 4 tools with tool registry', () => {
    const toolRegistry = Container.resolve<IToolRegistry>(Tokens.ToolRegistry);
    
    expect(toolRegistry.hasTool('sessions_spawn')).toBe(true);
    expect(toolRegistry.hasTool('sessions_fork')).toBe(true);
    expect(toolRegistry.hasTool('sessions_list')).toBe(true);
    expect(toolRegistry.hasTool('sessions_send')).toBe(true);
  });
  
  it('should allow sessions_spawn tool to spawn sub-agent', async () => {
    const toolRegistry = Container.resolve<IToolRegistry>(Tokens.ToolRegistry);
    
    const result = await toolRegistry.invokeTool('sessions_spawn', {
      task: 'Test task via tool',
    });
    
    expect(result).toBeDefined();
    expect(result.agentId).toBeDefined();
  });
});
```

**Commit:** `feat(sub-agents): implement tool registration with Phase 0 tool system`

---

### Task 1.3: Add Tools to System Prompt (30 min)

**File:** `src/agent/infrastructure/BasicAgentSession.ts` (modify)

**Implementation:**

Ensure system prompt includes tool definitions:

```typescript
private async buildSystemPrompt(): Promise<string> {
  const toolRegistry = Container.resolve<IToolRegistry>(Tokens.ToolRegistry);
  const tools = toolRegistry.getAllTools();
  
  const toolDefinitions = tools.map(tool => ({
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  }));
  
  return `
You are an AI assistant with access to the following tools:

${JSON.stringify(toolDefinitions, null, 2)}

When you need to delegate work or perform parallel analysis, use these tools.

...
  `;
}
```

**Test:**
```typescript
// tests/integration/system-prompt.test.ts
describe('System Prompt Includes Sub-Agent Tools', () => {
  it('should include sessions_spawn in system prompt', async () => {
    const session = await createTestSession();
    const systemPrompt = await session.getSystemPrompt();
    
    expect(systemPrompt).toContain('sessions_spawn');
    expect(systemPrompt).toContain('Spawn a new sub-agent');
  });
  
  it('should include all 4 sub-agent tools', async () => {
    const session = await createTestSession();
    const systemPrompt = await session.getSystemPrompt();
    
    expect(systemPrompt).toContain('sessions_spawn');
    expect(systemPrompt).toContain('sessions_fork');
    expect(systemPrompt).toContain('sessions_list');
    expect(systemPrompt).toContain('sessions_send');
  });
});
```

**Commit:** `feat(agent): include sub-agent tools in system prompt`

---

### Task 1.4: Validate with Manual Test (15 min)

**Test:**
```bash
# Create test config with DEBUG logging
cat > ~/.openclaw-lite/config.json << 'EOF'
{
  "logging": {
    "level": "debug"
  }
}
EOF

# Run manual test
cd /home/node/.openclaw/workspace/openclaw-lite
echo "Spawn 3 sub-agents in parallel to analyze the SubAgentManager code for: 1) security vulnerabilities, 2) performance bottlenecks, 3) best practices violations" | \
  node dist/cli.js start --batch 2>&1 | tee logs/tool-registration-test.log

# Verify tool calls in log
grep "sessions_spawn" logs/tool-registration-test.log
```

**Expected:** Should see 3 tool invocations for `sessions_spawn`

**Commit:** `test(sub-agents): validate tool registration with manual test`

---

## Priority 2: End-to-End Agent Workflow Tests

**Goal:** Automated tests that simulate agent-driven spawning

**Estimated Time:** 2-3 hours

### Task 2.1: Create E2E Test Suite (90 min)

**File:** `tests/integration/agent-driven-workflows.test.ts` (new)

**Scenarios:**
1. **Single spawn via natural language**
2. **Parallel spawns (3 sub-agents)**
3. **Fork with context**
4. **List agents**
5. **Send to agent**

**Implementation:**
```typescript
describe('Agent-Driven Sub-Agent Workflows', () => {
  describe('Single Spawn', () => {
    it('should spawn sub-agent when agent receives "spawn" message', async () => {
      // 1. Create agent session
      const session = await createAgentSession();
      
      // 2. Send message
      const response = await session.sendMessage(
        'Spawn a sub-agent to analyze the security of SubAgentManager.ts'
      );
      
      // 3. Verify tool call logged
      expect(response.toolCalls).toBeDefined();
      expect(response.toolCalls.length).toBe(1);
      expect(response.toolCalls[0].name).toBe('sessions_spawn');
      
      // 4. Verify sub-agent spawned
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      const agents = await manager.listAgents();
      expect(agents.length).toBe(1);
    });
  });
  
  describe('Parallel Spawns', () => {
    it('should spawn 3 sub-agents in parallel', async () => {
      const session = await createAgentSession();
      
      const response = await session.sendMessage(
        'Spawn 3 sub-agents in parallel: 1) security analysis, 2) performance analysis, 3) best practices'
      );
      
      expect(response.toolCalls.length).toBe(3);
      expect(response.toolCalls.every(tc => tc.name === 'sessions_spawn')).toBe(true);
      
      const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      const agents = await manager.listAgents();
      expect(agents.length).toBe(3);
    });
  });
  
  // ... more scenarios ...
});
```

**Commit:** `test(sub-agents): add end-to-end agent-driven workflow tests`

---

### Task 2.2: Add Tool Call Verification (30 min)

**Utility:**
```typescript
// tests/helpers/toolCallHelpers.ts
export function verifyToolCall(
  response: AgentResponse,
  toolName: string,
  params?: any
): void {
  expect(response.toolCalls).toBeDefined();
  
  const toolCall = response.toolCalls.find(tc => tc.name === toolName);
  expect(toolCall).toBeDefined();
  
  if (params) {
    expect(toolCall.parameters).toMatchObject(params);
  }
}
```

**Commit:** `test(helpers): add tool call verification utilities`

---

### Task 2.3: Run Full Test Suite (15 min)

```bash
npm test
```

**Expected:**
- All existing tests pass (1520/1521, with ProcessManager fix)
- New E2E tests pass
- **Total: 1535+ tests passing**

**Commit:** `test(sub-agents): validate all tests passing after tool registration`

---

## Priority 3: Update Integration Tests

**Goal:** Fix misleading test names, add real tool integration checks

**Estimated Time:** 1-2 hours

### Task 3.1: Rename Misleading Tests (15 min)

**File:** `tests/integration/workflows/phase-0-validation.test.ts`

**Changes:**
```typescript
// BEFORE:
describe('Tool System Integration', () => {
  it('should register sessions_spawn tool', async () => {
    const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
    expect(manager).toBeDefined();
  });
});

// AFTER:
describe('Dependency Injection Integration', () => {
  it('should resolve SubAgentManager from container', async () => {
    const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
    expect(manager).toBeDefined();
    expect(manager).toBeInstanceOf(SubAgentManager);
  });
});

describe('Tool Registry Integration', () => {
  it('should register all sub-agent tools', async () => {
    const toolRegistry = Container.resolve<IToolRegistry>(Tokens.ToolRegistry);
    
    expect(toolRegistry.hasTool('sessions_spawn')).toBe(true);
    expect(toolRegistry.hasTool('sessions_fork')).toBe(true);
    expect(toolRegistry.hasTool('sessions_list')).toBe(true);
    expect(toolRegistry.hasTool('sessions_send')).toBe(true);
  });
  
  it('should allow tool invocation via registry', async () => {
    const toolRegistry = Container.resolve<IToolRegistry>(Tokens.ToolRegistry);
    
    const result = await toolRegistry.invokeTool('sessions_spawn', {
      task: 'Test task',
    });
    
    expect(result).toBeDefined();
  });
});
```

**Commit:** `refactor(tests): rename misleading tests and add real tool integration checks`

---

### Task 3.2: Add System Prompt Validation (30 min)

**File:** `tests/integration/workflows/system-prompt-validation.test.ts` (new)

**Tests:**
```typescript
describe('System Prompt Tool Integration', () => {
  it('should include all sub-agent tools in system prompt', async () => {
    const session = await createAgentSession();
    const systemPrompt = await session.getSystemPrompt();
    
    expect(systemPrompt).toContain('sessions_spawn');
    expect(systemPrompt).toContain('sessions_fork');
    expect(systemPrompt).toContain('sessions_list');
    expect(systemPrompt).toContain('sessions_send');
  });
  
  it('should include tool parameters in system prompt', async () => {
    const session = await createAgentSession();
    const systemPrompt = await session.getSystemPrompt();
    
    expect(systemPrompt).toContain('task');
    expect(systemPrompt).toContain('agentId');
    expect(systemPrompt).toContain('cleanup');
  });
});
```

**Commit:** `test(integration): add system prompt validation tests`

---

## Priority 4: Documentation Updates

**Goal:** Update docs to reflect tool registration completion

**Estimated Time:** 30 minutes

### Task 4.1: Update README (15 min)

**File:** `README.md`

**Changes:**
```markdown
## Sub-Agent System

✅ **Fully Operational** - Main agent can spawn sub-agents via natural language

### Agent-Driven Usage

```bash
# Start interactive session
openclaw-lite start

# Example prompts:
> Spawn a sub-agent to analyze the security of this codebase
> Fork this session and research alternative approaches
> List all active sub-agents
```

### Programmatic API

```typescript
const orchestrator = Container.resolve<OpenClawStyleOrchestrator>(Tokens.OpenClawStyleOrchestrator);

const result = await orchestrator.spawn({
  task: 'Analyze security vulnerabilities',
  cleanup: 'delete',
});
```

### Available Tools

- `sessions_spawn` - Spawn new sub-agent
- `sessions_fork` - Fork with context
- `sessions_list` - List active agents
- `sessions_send` - Send message to agent
```

**Commit:** `docs(readme): update sub-agent documentation with tool registration`

---

### Task 4.2: Update API Documentation (15 min)

**File:** `docs/sub-agents/API.md`

**Add section:**
```markdown
## Tool System Integration

Sub-agent tools are registered with the Phase 0 tool system and accessible to the main agent.

### Available Tools

#### `sessions_spawn`

Spawns a new sub-agent to handle a specific task in parallel.

**Parameters:**
- `task` (required): Task description
- `agentId` (optional): Custom agent ID
- `cleanup` (optional): 'delete' | 'keep' (default: 'delete')
- `model` (optional): Model override
- `timeout` (optional): Timeout in seconds

**Returns:** Agent ID string

**Example:**
```typescript
const agentId = await agent.callTool('sessions_spawn', {
  task: 'Analyze security vulnerabilities in SubAgentManager.ts',
  cleanup: 'delete',
});
```

... (document other tools)
```

**Commit:** `docs(api): document tool system integration`

---

## Verification Checklist

After completing all tasks:

- [ ] Tool schemas defined for all 4 tools
- [ ] Tools registered with Phase 0 tool system
- [ ] System prompt includes tool definitions
- [ ] Manual test passes (spawn 3 sub-agents)
- [ ] E2E agent-driven workflow tests pass
- [ ] Integration tests updated and passing
- [ ] All 1535+ tests passing
- [ ] Documentation updated
- [ ] ProcessManager regression fixed (commit e3d5858)
- [ ] Gap analysis document reviewed

---

## Timeline

**Day 1 (5-7 hours):**
- Morning: P1 (Tool Registration) - 2-3 hours
- Afternoon: P2 (E2E Tests) - 2-3 hours
- Late afternoon: P3 (Update Integration Tests) - 1-2 hours
- End of day: P4 (Documentation) - 30 min

**Deliverable:** Fully functional agent-driven sub-agent system with comprehensive tests

---

## Success Metrics

**Before:**
- API works: ✅
- Agent can spawn: ❌
- Tests: 1520/1521 passing
- Manual test: ❌ Failed

**After:**
- API works: ✅
- Agent can spawn: ✅
- Tests: 1535+/1535+ passing (100%)
- Manual test: ✅ Pass

---

## Commit Strategy

**Atomic commits in sequence:**
1. `feat(sub-agents): define tool schemas for all 4 sub-agent tools`
2. `feat(sub-agents): implement tool registration with Phase 0 tool system`
3. `feat(agent): include sub-agent tools in system prompt`
4. `test(sub-agents): validate tool registration with manual test`
5. `test(sub-agents): add end-to-end agent-driven workflow tests`
6. `test(helpers): add tool call verification utilities`
7. `refactor(tests): rename misleading tests and add real tool integration checks`
8. `test(integration): add system prompt validation tests`
9. `docs(readme): update sub-agent documentation with tool registration`
10. `docs(api): document tool system integration`

**Final commit:**
`chore(phase-2): complete tool registration and close all Phase 2 gaps`

---

## Next Steps

1. **Review this plan** with team
2. **Start with P1** (tool registration) - highest value
3. **Validate with manual test** after P1
4. **Continue with P2-P4** - solidify with tests and docs
5. **Mark Phase 2 complete** when all criteria met

---

**Status:** 📋 **Ready to Execute**  
**Estimated Completion:** +1 day (5-7 hours)  
**Confidence:** High - well-defined tasks with clear acceptance criteria
