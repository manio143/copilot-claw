# Copilot SDK Integration Deep Dive

**Created:** 2026-02-21  
**Goal:** Understand current integration and path to multi-turn conversations with tool execution

---

## Current Architecture

### 1. CopilotClient (SDK Wrapper)

**Location:** `src/agent/infrastructure/CopilotClient.ts`

**Key Methods:**
- `createSession()` - Creates SDK session with model config
- `sendMessage()` - Sends message and waits for response
- `closeSession()` - Destroys session

**Critical Implementation Detail:**
```typescript
const assistantMessage = await this.retryOperation(async () => {
  // Uses sendAndWait() - BLOCKING call
  const response = await session.sendAndWait({
    prompt: message.content,
  });
  return response;
});
```

**Problem:** `sendAndWait()` blocks until agent finishes thinking **including tool calls**.

---

## The Timeout Issue

### Observed Behavior
```
[2026-02-21T13:42:25.520Z] WARN: Retrying operation after 1000ms (attempt 1/3) 
  {"error":"Timeout after 60000ms waiting for session.idle"}
```

### Root Cause Analysis

The timeout happens in the SDK's `sendAndWait()` method. This is likely because:

1. **Agent wants to call tools** - SDK detects tool call request
2. **SDK waits for tool execution** - Expects us to handle tool calls
3. **We don't provide tool handlers** - SDK waits indefinitely
4. **Timeout after 60s** - SDK gives up

### Why This Happens

**Current flow:**
```
User message → sendAndWait() → [SDK: thinking...] → [SDK: wants tool!] → [SDK: waiting...] → TIMEOUT
```

**Expected flow:**
```
User message → send() → [SDK: thinking...] → [SDK: tool_call event] → 
  We execute tool → send tool result → [SDK: continues] → response
```

---

## SDK Capabilities (Based on @github/copilot-sdk docs)

### Two Approaches for Message Handling

#### 1. **sendAndWait()** - Simple, blocking (current approach)
```typescript
const response = await session.sendAndWait({ prompt: "Hello" });
// Returns when agent finishes (no tool support)
```

**Limitations:**
- Blocks until complete response
- No tool call interception
- No streaming
- **Cannot handle tool execution**

#### 2. **send() + Event Handlers** - Async, supports tools
```typescript
session.on('message', (event) => {
  if (event.type === 'tool_call') {
    // Execute tool
    const result = executeToolSync(event.toolCall);
    // Send result back
    session.send({ toolResult: result });
  } else if (event.type === 'text') {
    // Got response text
    handleResponse(event.text);
  }
});

// Start conversation
session.send({ prompt: "Hello" });
```

**Advantages:**
- Non-blocking
- Tool call interception
- Streaming support
- Multi-turn conversations

---

## Required Changes for Tool Support

### Phase 1: Switch to Event-Based API

**Current (broken):**
```typescript
// CopilotClient.sendMessage()
const response = await session.sendAndWait({ prompt });
// ❌ Times out if agent wants to call tools
```

**New (functional):**
```typescript
// CopilotClient.sendMessage()
return new Promise((resolve, reject) => {
  const messageHandler = async (event) => {
    if (event.type === 'tool_call') {
      // Execute tool via ToolExecutor
      const result = await this.toolExecutor.execute(event.toolCall);
      
      // Send result back to SDK
      session.send({ toolResult: result });
      
    } else if (event.type === 'text' && event.isComplete) {
      // Got final response
      session.off('message', messageHandler);
      resolve(event);
    } else if (event.type === 'error') {
      session.off('message', messageHandler);
      reject(event.error);
    }
  };
  
  session.on('message', messageHandler);
  session.send({ prompt });
});
```

---

## Implementation Plan

### Step 1: Research SDK Event API ✅ (in progress)

Need to answer:
- [ ] What events does the SDK emit? (`message`, `tool_call`, `error`, ?)
- [ ] What's the exact shape of tool_call events?
- [ ] How do we send tool results back?
- [ ] How do we know when the response is complete?
- [ ] Does SDK handle tool schemas automatically or do we register them?

**Research approach:**
1. Check SDK TypeScript types (`node_modules/@github/copilot-sdk/dist/index.d.ts`)
2. Look for examples in SDK docs/README
3. Check GitHub repo for examples
4. Write minimal test case to explore API

### Step 2: Update CopilotClient

**File:** `src/agent/infrastructure/CopilotClient.ts`

**Changes:**
1. Replace `sendAndWait()` with event-based `send()`
2. Add event handler for tool calls
3. Integrate with `IToolExecutor` for tool execution
4. Handle streaming/partial responses
5. Add timeout handling (don't wait forever)

**New interface:**
```typescript
class CopilotClient {
  private async handleToolCall(
    session: SDKSession,
    toolCall: ToolCall
  ): Promise<ToolResult> {
    // Execute via ToolExecutor
    const result = await this.toolExecutor.execute(
      toolCall.name,
      toolCall.parameters
    );
    
    return result;
  }
  
  async sendMessage(
    sessionId: string,
    message: Message
  ): Promise<Result<AssistantResponse, CopilotError>> {
    const session = this.sessions.get(sessionId);
    
    return new Promise((resolve, reject) => {
      let responseContent = '';
      const toolCalls: ToolCall[] = [];
      
      const eventHandler = async (event: SDKEvent) => {
        switch (event.type) {
          case 'tool_call':
            // Execute tool
            const toolResult = await this.handleToolCall(session, event.toolCall);
            // Send result back
            session.send({ toolResult });
            toolCalls.push(event.toolCall);
            break;
            
          case 'text':
            responseContent += event.text;
            break;
            
          case 'complete':
            session.off('message', eventHandler);
            resolve({
              content: responseContent,
              toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
              finishReason: event.finishReason
            });
            break;
            
          case 'error':
            session.off('message', eventHandler);
            reject(event.error);
            break;
        }
      };
      
      session.on('message', eventHandler);
      session.send({ prompt: message.content });
    });
  }
}
```

### Step 3: Add ToolExecutor Dependency

**Current:** CopilotClient doesn't know about tools

**New:** Inject IToolExecutor in constructor
```typescript
constructor(
  private readonly logger: ILogger,
  private readonly tracer: ITracer,
  private readonly toolExecutor: IToolExecutor,  // NEW
  sdkClient?: SDKClient
) {
  // ...
}
```

**Update DI container:**
```typescript
// src/composition/Container.ts
Container.register<ICopilotClient>(Tokens.ICopilotClient, {
  useFactory: (c) => new CopilotClient(
    c.resolve(Tokens.ILogger),
    c.resolve(Tokens.ITracer),
    c.resolve(Tokens.IToolExecutor)  // NEW
  )
});
```

### Step 4: Tool Schema Registration

**Question:** Does SDK need tool schemas upfront?

**If YES:**
```typescript
// When creating session
const session = await this.sdkClient.createSession({
  model: config.model,
  tools: this.getAllToolSchemas(), // Register all available tools
});
```

**If NO:**
- SDK auto-discovers tools from function calls
- We just handle `tool_call` events reactively

**Research needed:** Check SDK docs/types

### Step 5: Handle Multi-Turn Conversations

Once tool execution works, test multi-turn:

```typescript
// Turn 1: User asks question requiring tool
await session.send({ prompt: "What's the weather in London?" });
// → SDK emits tool_call: web_search
// → We execute tool
// → We send tool result back
// → SDK continues thinking

// Turn 2: Follow-up question (same session)
await session.send({ prompt: "What about Paris?" });
// → SDK has context from Turn 1
// → Can reference previous results
```

### Step 6: Test Sub-Agent Spawning

Once tools work generally, test sub-agent tools specifically:

```typescript
await session.send({ 
  prompt: "Spawn a sub-agent to analyze security issues" 
});
// → SDK calls sessions_spawn tool
// → We execute: SubAgentManager.spawn()
// → Return agent ID
// → SDK incorporates result into response
```

---

## Testing Strategy

### Unit Tests
- [ ] CopilotClient with mocked SDK (event-based flow)
- [ ] Tool call handling (execute → send result)
- [ ] Error handling (tool execution fails)
- [ ] Timeout handling (agent stuck)

### Integration Tests
- [ ] Simple tool call (no sub-agents)
- [ ] Multi-turn conversation with tools
- [ ] Sub-agent spawning via tool
- [ ] Multiple tool calls in one turn

### Manual Tests
- [ ] Interactive CLI with tool execution
- [ ] Sub-agent spawning from natural language
- [ ] Error recovery (tool fails mid-conversation)

---

## Open Questions

1. **SDK Event Types:**
   - What exact events does the SDK emit?
   - Is there a `tool_call` event or something else?

2. **Tool Schema Registration:**
   - Do we register tool schemas with SDK upfront?
   - Or does SDK infer from conversation?

3. **Streaming:**
   - Can we stream partial responses while tools execute?
   - Or must we wait for tool completion?

4. **Context Management:**
   - Does SDK preserve tool call/result in context automatically?
   - Or must we manually add to conversation history?

5. **Error Handling:**
   - What if tool execution fails?
   - Can we retry? Skip? Abort?

6. **Parallel Tool Calls:**
   - Can agent call multiple tools at once?
   - How do we handle that?

---

## Next Steps

1. **Research SDK API** (30-60 min)
   - Read TypeScript types
   - Check examples
   - Test minimal case

2. **Update CopilotClient** (2-3 hours)
   - Event-based message handling
   - Tool execution integration
   - Tests

3. **Manual Testing** (1-2 hours)
   - Simple tool calls
   - Multi-turn conversation
   - Sub-agent spawning

4. **Integration Testing** (1-2 hours)
   - Automated tests
   - Edge cases
   - Error scenarios

**Total Estimated Time:** 4-8 hours (1 day)

---

## Success Criteria

- [ ] Agent can call tools successfully
- [ ] Multi-turn conversations work
- [ ] Sub-agent spawning works via natural language
- [ ] No SDK timeouts
- [ ] Comprehensive test coverage

---

**Status:** 📋 **IN PROGRESS - Research Phase**
