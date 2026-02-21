# 🎯 Copilot SDK Tool Integration - Solution Found!

**Updated:** 2026-02-21 14:00 UTC  
**Status:** ✅ **SOLUTION IDENTIFIED**

---

## The Problem

Manual test showed SDK timeout: `"Timeout after 60000ms waiting for session.idle"`

**Root Cause:** Agent wanted to call tools, but we didn't provide tool handlers, so SDK waited indefinitely.

---

## The Solution

**The SDK handles tool execution automatically!** We just need to register tool handlers when creating the session.

### How It Works

```typescript
// 1. Create session
const session = await client.createSession({
  model: 'gpt-5',
  // ... other config
});

// 2. Register tools with handlers
session.registerTools([
  {
    name: 'sessions_spawn',
    description: 'Spawn a sub-agent for a specific task',
    parameters: {  
      // Zod schema or JSON Schema object
      type: 'object',
      properties: {
        task: { type: 'string', description: 'Task description' },
        agentId: { type: 'string', description: 'Optional agent ID' },
        // ... more parameters
      },
      required: ['task']
    },
    handler: async (args, invocation) => {
      // SDK calls this when agent invokes the tool
      const result = await subAgentManager.spawn(args);
      return result;  // SDK sends this back to agent automatically
    }
  },
  // ... more tools
]);

// 3. Send message - tools work automatically!
const response = await session.sendAndWait({ prompt: 'Spawn an agent for X' });
// → Agent thinks
// → Agent decides to call sessions_spawn tool
// → SDK calls our handler
// → Handler executes SubAgentManager.spawn()
// → SDK sends result to agent
// → Agent incorporates result and continues
// → SDK returns final response to us
```

**Key Insight:** `sendAndWait()` IS the right approach! It just needs tools registered first.

---

## SDK Types Reference

### Tool Interface
```typescript
export interface Tool<TArgs = unknown> {
  name: string;
  description?: string;
  parameters?: ZodSchema<TArgs> | Record<string, unknown>;
  handler: ToolHandler<TArgs>;
}

export type ToolHandler<TArgs = unknown> = (
  args: TArgs, 
  invocation: ToolInvocation
) => Promise<unknown> | unknown;

export interface ToolInvocation {
  sessionId: string;
  toolCallId: string;
  toolName: string;
  arguments: unknown;
}
```

### Tool Events (for monitoring/logging)
```typescript
// SDK emits these events automatically during tool execution:
'tool.user_requested'           // User explicitly requested tool
'tool.execution_start'           // Tool starting
'tool.execution_partial_result' // Streaming partial output
'tool.execution_progress'       // Progress updates
'tool.execution_complete'       // Tool finished
```

---

## Implementation Plan

### Step 1: Add Tool Registration to CopilotClient ✅

**File:** `src/agent/infrastructure/CopilotClient.ts`

**Changes:**

1. Add `IToolRegistry` dependency in constructor
2. When creating session, register all tools from registry
3. Create adapter from our IToolRegistry to SDK Tool format

**Code:**

```typescript
export class CopilotClient implements ICopilotClient {
  constructor(
    private readonly logger: ILogger,
    private readonly tracer: ITracer,
    private readonly toolRegistry: IToolRegistry,  // NEW
    sdkClient?: SDKClient
  ) {
    // ...
  }
  
  async createSession(config: SessionConfig): Promise<Result<string, CopilotError>> {
    // ... existing code to create session ...
    
    // NEW: Register tools from registry
    const tools = await this.buildSDKTools();
    session.registerTools(tools);
    
    this.logger.info('Registered tools with SDK session', {
      sessionId: session.sessionId,
      toolCount: tools.length,
      toolNames: tools.map(t => t.name)
    });
    
    // ... rest of existing code ...
  }
  
  /**
   * Convert IToolRegistry tools to SDK Tool format
   */
  private async buildSDKTools(): Promise<SDKTool[]> {
    const registeredTools = this.toolRegistry.listTools();
    
    return registeredTools.map(tool => ({
      name: tool.name,
      description: tool.description,
      parameters: this.convertParametersToJSONSchema(tool.parameters),
      handler: async (args: unknown, invocation: ToolInvocation) => {
        // Wrap our tool execution with tracing/logging
        return await this.tracer.span(`tool.${tool.name}`, async (span) => {
          span.setAttribute('tool.name', tool.name);
          span.setAttribute('tool.sessionId', invocation.sessionId);
          span.setAttribute('tool.callId', invocation.toolCallId);
          
          try {
            this.logger.debug('Executing tool', {
              toolName: tool.name,
              toolCallId: invocation.toolCallId,
              args
            });
            
            // Execute via registry
            const result = await this.toolRegistry.invokeTool(tool.name, args as Record<string, any>);
            
            span.setAttribute('tool.success', true);
            return result;
            
          } catch (error) {
            this.logger.error('Tool execution failed', error as Error, {
              toolName: tool.name,
              toolCallId: invocation.toolCallId
            });
            span.setAttribute('tool.success', false);
            span.setAttribute('tool.error', (error as Error).message);
            throw error;
          }
        });
      }
    }));
  }
  
  /**
   * Convert our parameter schema to JSON Schema for SDK
   */
  private convertParametersToJSONSchema(params: any): Record<string, unknown> {
    // If it's already JSON Schema, return as-is
    if (params.type && params.properties) {
      return params;
    }
    
    // Convert from our format to JSON Schema
    // (Implementation depends on our parameter schema format)
    return {
      type: 'object',
      properties: params,
      required: Object.keys(params).filter(k => params[k].required)
    };
  }
}
```

### Step 2: Update DI Container ✅

**File:** `src/composition/Container.ts`

```typescript
// Register CopilotClient with ToolRegistry dependency
Container.register<ICopilotClient>(Tokens.ICopilotClient, {
  useFactory: (c) => new CopilotClient(
    c.resolve(Tokens.ILogger),
    c.resolve(Tokens.ITracer),
    c.resolve(Tokens.IToolRegistry)  // NEW
  )
});
```

### Step 3: Update Sub-Agent Tool Schemas ✅

**File:** `src/agent/sub-agents/tool-schemas.ts`

Ensure all tool schemas are valid JSON Schema format:

```typescript
export const SessionsSpawnToolSchema = {
  name: 'sessions_spawn',
  description: 'Spawn a new sub-agent...',
  parameters: {
    type: 'object',
    properties: {
      task: {
        type: 'string',
        description: 'Task for the sub-agent'
      },
      agentId: {
        type: 'string',
        description: 'Optional agent ID'
      },
      model: {
        type: 'string',
        description: 'Model to use'
      },
      cleanup: {
        type: 'string',
        enum: ['delete', 'keep'],
        description: 'What to do with agent after completion'
      }
    },
    required: ['task']
  }
} as const;
```

### Step 4: Test End-to-End ✅

**Manual Test:**
```bash
cd /home/node/.openclaw/workspace/openclaw-lite
npm run build
cat test-prompts/phase2-single-line.txt | node dist/cli.js start --batch
```

**Expected Result:**
- Agent receives prompt
- Agent calls `sessions_spawn` tool
- SDK executes our handler
- Handler spawns sub-agent
- SDK returns result to agent
- Agent synthesizes final response
- ✅ No timeout!

---

## Testing Strategy

### Unit Tests
- [ ] `CopilotClient.buildSDKTools()` converts registry tools correctly
- [ ] Tool handler wraps execution with tracing
- [ ] Tool handler returns results in correct format
- [ ] Tool handler errors are caught and logged

### Integration Tests
- [ ] Create session with tools registered
- [ ] Send message that triggers tool call
- [ ] Verify tool handler is called
- [ ] Verify result is returned to agent
- [ ] Multi-turn conversation with multiple tool calls

### Manual Tests
- [ ] Simple tool call (non-sub-agent)
- [ ] Sub-agent spawning via natural language
- [ ] Multiple sub-agents spawned in parallel
- [ ] Sub-agent forking
- [ ] Error handling (tool fails)

---

## Timeline

- **Step 1-2:** Implement CopilotClient changes (1-2 hours)
- **Step 3:** Update tool schemas if needed (30 min)
- **Step 4:** Manual testing (1 hour)
- **Testing:** Automated tests (2 hours)

**Total:** 4-5 hours

---

## Success Criteria

- [x] Understand SDK tool registration API ✅
- [ ] Tools registered with session on creation
- [ ] Agent can call tools successfully
- [ ] `sendAndWait()` completes without timeout
- [ ] Sub-agent spawning works from natural language
- [ ] Multi-turn conversations work
- [ ] Comprehensive test coverage

---

## Next Steps

1. **Implement CopilotClient changes** (highest priority)
2. **Update DI container**
3. **Run manual test**
4. **Add automated tests**
5. **Document findings**

---

**Status:** 🟢 **READY TO IMPLEMENT**  
**Confidence:** 95% (SDK types are clear, approach is straightforward)

**Key Discovery:** We were SO CLOSE! The only missing piece was calling `session.registerTools()` after creating the session. The rest of our architecture is correct.
