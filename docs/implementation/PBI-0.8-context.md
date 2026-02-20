# PBI-0.8: Tool Integration - Context Summary

## Feature Goal
Enable agents to discover, register, and invoke tools dynamically. Tools can be provided by plugins and executed via a tool registry + executor system. The agent session must handle tool calling loops (invoke tool → send result → continue conversation).

## Acceptance Criteria
1. Tool abstraction defined (ITool interface with execute method)
2. Tool registry implemented (register, unregister, get, list tools)
3. Tool executor validates parameters and invokes tools
4. Agent session enhanced to handle tool calls from Copilot
5. Full integration tests showing agent → tool → agent flow

## Current State Analysis

### Existing Infrastructure (PBI-0.6, PBI-0.7)
- **Plugin system** (`src/plugins/`) - Plugin discovery, loading, manifest parsing
- **Agent session** (`src/agent/`) - BasicAgentSession wraps Copilot SDK
- **Copilot client** (`src/agent/domain/interfaces/ICopilotClient.ts`):
  - `SessionConfig.tools?: ToolDefinition[]` - Tools can be registered on session creation
  - `AssistantResponse.toolCalls?: ToolCall[]` - Model can request tool execution
  - `ToolCall` interface: `{ id, name, parameters }`

### What I Need to Build

#### Domain Layer (src/tools/domain/)
- **ITool** interface - Abstract tool with execute method
- **IToolRegistry** interface - Tool storage and retrieval
- **ToolParameter** value object - Type-safe parameter wrapper
- **ToolResult** value object - Execution result wrapper
- **JSONSchema** types - Parameter validation schemas
- **Events** - ToolRegisteredEvent, ToolUnregisteredEvent

#### Infrastructure Layer (src/tools/infrastructure/)
- **InMemoryToolRegistry** - Concrete registry implementation
- Thread-safe Map-based storage
- Event publishing on register/unregister

#### Application Layer (src/tools/application/)
- **validateParameters** - Pure function using ajv for JSON schema validation
- **ToolInvoker** - Orchestrates: validate → get from registry → execute
- Full tracing and error handling

#### Integration with Agent Session
- Modify `BasicAgentSession.start()` to accept IToolRegistry (optional)
- Format tools for Copilot SDK on session start
- In `sendMessage()`: Check response for tool calls
- Tool call loop: invoke each tool → send results → continue until no more calls
- Loop protection (max 5 iterations)

## Dependencies

### External Libraries
- **ajv** (^8.12.0) - JSON schema validation (need to install)
- @github/copilot-sdk - Already installed (tool definitions)

### Internal Dependencies (DIP)
- `ILogger` - Logging tool operations
- `ITracer` - Tracing tool execution
- `IEventBus` - Publishing tool events
- `ICopilotClient` - Tool call coordination
- `PluginId` from plugins slice - For tool-plugin association

## Vertical Slice Structure

```
src/tools/
├── domain/
│   ├── interfaces/
│   │   ├── ITool.ts
│   │   └── IToolRegistry.ts
│   ├── value-objects/
│   │   ├── ToolParameter.ts
│   │   └── ToolResult.ts
│   ├── types/
│   │   └── JSONSchema.ts
│   └── events/
│       ├── ToolRegisteredEvent.ts
│       └── ToolUnregisteredEvent.ts
├── application/
│   └── ToolExecutor.ts (contains ToolInvoker + validateParameters)
├── infrastructure/
│   └── InMemoryToolRegistry.ts
└── index.ts (public API)
```

## Cross-Platform Considerations
- Tool execution is platform-agnostic (tools handle platform-specific logic)
- Registry is in-memory, thread-safe (JavaScript single-threaded, but document assumption)

## Key Design Decisions

1. **Tool interface is async** - All tools return Promise<Result<ToolResult, Error>>
2. **Tools reference plugin ID** - Track which plugin provided each tool
3. **Parameters are `unknown`** - Validated at runtime via JSON schema
4. **Result wrapper** - Consistent error handling using existing Result<T, E> type
5. **Tool registry is injectable** - Agent session has optional IToolRegistry parameter
6. **Loop protection** - Prevent infinite tool calling cycles (max 5 iterations)

## Test Strategy (FCIS Pattern)

### Functional Core (Pure Logic)
- **validateParameters** - Pure function, no I/O, 100% coverage
  - Valid schemas, invalid schemas, missing required fields
  - Type coercion, additional properties, nested objects
- **ToolParameter** value object - Construction and validation
- **ToolResult** value object - Success/error states

### Imperative Shell (I/O)
- **InMemoryToolRegistry** - Mock ILogger, IEventBus
  - Register (success, duplicate handling)
  - Unregister (success, not found)
  - Get, list, filter operations
  - Event publishing verification
- **ToolInvoker** - Mock IToolRegistry, ITool, ITracer, ILogger
  - Full invocation flow (validate → get → execute)
  - Error cases: tool not found, invalid params, execution error
- **Agent session integration** - Mock ICopilotClient returning tool calls
  - Tool call loop, multiple tools, loop protection

### Mock Tools for Testing
- **MockAddTool** - Simple calculator (add two numbers)
- **MockMultiplyTool** - Simple calculator (multiply two numbers)
- **MockEchoTool** - Returns input parameters
- **MockErrorTool** - Always fails (for error testing)

## Expected Outcomes

After implementation:
1. All tests pass (unit + integration)
2. Real mock tools can be registered and invoked
3. Agent can call tools and use results in conversation
4. Type checking passes (no `any` types)
5. Six clean commits (one per task)
6. Full JSDoc documentation
