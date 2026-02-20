# Test Plan: PBI-0.8 Tool Integration

## Overview

This test plan covers comprehensive testing for the tool integration system. Tests follow the Functional Core, Imperative Shell (FCIS) pattern with real assertions validating concrete behavior.

---

## Functional Core Tests

### 1. ToolParameter Value Object

**File:** `tests/unit/tools/ToolParameter.test.ts`

#### Test: Create valid ToolParameter
- **Input:** `{ name: 'location', value: 'London', type: 'string' }`
- **Expected:** ToolParameter created successfully
- **Validates:** Value object construction

#### Test: Create ToolParameter with complex types
- **Input:** `{ name: 'options', value: { nested: true, count: 5 }, type: 'object' }`
- **Expected:** ToolParameter accepts object values
- **Validates:** Complex type handling

#### Test: Reject invalid parameter name
- **Input:** Empty string name
- **Expected:** Throws error "Parameter name cannot be empty"
- **Validates:** Name validation

---

### 2. ToolResult Value Object

**File:** `tests/unit/tools/ToolResult.test.ts`

#### Test: Create success result
- **Input:** `ToolResult.success({ temperature: 20, condition: 'sunny' })`
- **Expected:** 
  - `result.isSuccess() === true`
  - `result.getData() === { temperature: 20, condition: 'sunny' }`
- **Validates:** Success state

#### Test: Create error result
- **Input:** `ToolResult.error(new Error('API rate limit exceeded'))`
- **Expected:**
  - `result.isSuccess() === false`
  - `result.getError().message === 'API rate limit exceeded'`
- **Validates:** Error state

#### Test: Cannot get data from error result
- **Input:** Error result
- **Action:** Call `result.getData()`
- **Expected:** Throws error "Cannot get data from error result"
- **Validates:** State invariants

#### Test: Cannot get error from success result
- **Input:** Success result
- **Action:** Call `result.getError()`
- **Expected:** Throws error "Cannot get error from success result"
- **Validates:** State invariants

---

### 3. Parameter Validation (Pure Function)

**File:** `tests/unit/tools/ToolExecutor.test.ts`

#### Test: Validate parameters matching schema
- **Input:**
  - Schema: `{ type: 'object', properties: { name: { type: 'string' }, age: { type: 'number' } }, required: ['name'] }`
  - Params: `{ name: 'Alice', age: 30 }`
- **Expected:** Validation succeeds
- **Validates:** Happy path validation

#### Test: Reject missing required parameter
- **Input:**
  - Schema: `{ type: 'object', properties: { name: { type: 'string' } }, required: ['name'] }`
  - Params: `{}`
- **Expected:** Validation fails with message "Missing required property: name"
- **Validates:** Required field validation

#### Test: Reject wrong type
- **Input:**
  - Schema: `{ type: 'object', properties: { age: { type: 'number' } } }`
  - Params: `{ age: '30' }`
- **Expected:** Validation fails with message "Property 'age' must be number"
- **Validates:** Type checking

#### Test: Allow additional properties by default
- **Input:**
  - Schema: `{ type: 'object', properties: { name: { type: 'string' } } }`
  - Params: `{ name: 'Alice', extra: 'data' }`
- **Expected:** Validation succeeds (ajv allows additional properties by default)
- **Validates:** Schema flexibility

#### Test: Nested object validation
- **Input:**
  - Schema: `{ type: 'object', properties: { address: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] } } }`
  - Params: `{ address: { city: 'London' } }`
- **Expected:** Validation succeeds
- **Validates:** Complex schema support

#### Test: Array validation
- **Input:**
  - Schema: `{ type: 'object', properties: { tags: { type: 'array', items: { type: 'string' } } } }`
  - Params: `{ tags: ['urgent', 'important'] }`
- **Expected:** Validation succeeds
- **Validates:** Array type support

---

## Integration Tests

### 4. InMemoryToolRegistry

**File:** `tests/unit/tools/InMemoryToolRegistry.test.ts`

**Mocked Dependencies:**
- ILogger (silent mock)
- IEventBus (capture events)

#### Test: Register tool successfully
- **Setup:** Create MockAddTool
- **Action:** `await registry.register(addTool)`
- **Expected:**
  - Returns `Result.ok()`
  - Tool appears in `registry.list()`
  - ToolRegisteredEvent published with correct tool name
- **Validates:** Registration flow

#### Test: Reject duplicate tool registration
- **Setup:** Register MockAddTool
- **Action:** Register MockAddTool again
- **Expected:**
  - Returns `Result.fail(error)`
  - Error message: "Tool 'add' already registered"
  - No duplicate event published
- **Validates:** Duplicate handling

#### Test: Get tool by name
- **Setup:** Register MockAddTool
- **Action:** `await registry.get('add')`
- **Expected:**
  - Returns `Result.ok(tool)`
  - `tool.name === 'add'`
- **Validates:** Retrieval by name

#### Test: Get nonexistent tool returns None
- **Action:** `await registry.get('nonexistent')`
- **Expected:**
  - Returns `Result.ok(null)` (Option pattern)
- **Validates:** Missing tool handling

#### Test: List all tools
- **Setup:** Register MockAddTool, MockMultiplyTool, MockEchoTool
- **Action:** `await registry.list()`
- **Expected:**
  - Returns array with 3 tools
  - Tool names: ['add', 'multiply', 'echo']
- **Validates:** List operation

#### Test: List tools by plugin
- **Setup:** Register 3 tools (2 from pluginA, 1 from pluginB)
- **Action:** `await registry.listByPlugin(pluginA)`
- **Expected:**
  - Returns array with 2 tools from pluginA only
- **Validates:** Plugin filtering

#### Test: Unregister tool
- **Setup:** Register MockAddTool
- **Action:** `await registry.unregister('add')`
- **Expected:**
  - Returns `Result.ok()`
  - Tool no longer in `registry.list()`
  - ToolUnregisteredEvent published
- **Validates:** Unregistration flow

#### Test: Unregister nonexistent tool
- **Action:** `await registry.unregister('nonexistent')`
- **Expected:**
  - Returns `Result.fail(error)`
  - Error message: "Tool 'nonexistent' not found"
- **Validates:** Error handling

---

### 5. ToolInvoker

**File:** `tests/integration/tools/ToolInvoker.test.ts`

**Mocked Dependencies:**
- IToolRegistry (with pre-registered mock tools)
- ITracer (verify spans created)
- ILogger (verify logging)

#### Test: Invoke tool successfully
- **Setup:** Register MockAddTool in registry
- **Action:** `await invoker.invoke('add', { a: 5, b: 3 })`
- **Expected:**
  - Returns `Result.ok(toolResult)`
  - `toolResult.getData() === { result: 8 }`
  - Tracer span created with name 'tool.invoke'
  - Logger info message: "Tool invoked successfully"
- **Validates:** Full invocation flow

#### Test: Fail when tool not found
- **Action:** `await invoker.invoke('nonexistent', {})`
- **Expected:**
  - Returns `Result.fail(error)`
  - Error message: "Tool 'nonexistent' not found"
  - Logger error message logged
- **Validates:** Tool not found error path

#### Test: Fail when parameters invalid
- **Setup:** MockAddTool requires { a: number, b: number }
- **Action:** `await invoker.invoke('add', { a: 'invalid' })`
- **Expected:**
  - Returns `Result.fail(error)`
  - Error message contains "Parameter validation failed"
  - Tool execute() never called
- **Validates:** Parameter validation

#### Test: Propagate tool execution error
- **Setup:** Register MockErrorTool (always fails)
- **Action:** `await invoker.invoke('error_tool', {})`
- **Expected:**
  - Returns `Result.fail(error)`
  - Error message from tool: "Tool execution failed"
  - Tracer span marked as error
- **Validates:** Error propagation

#### Test: Invoke tool with complex parameters
- **Setup:** Register MockEchoTool
- **Action:** `await invoker.invoke('echo', { nested: { data: 'test', count: 5 }, tags: ['a', 'b'] })`
- **Expected:**
  - Returns success with echoed parameters
  - Validates complex parameter types work
- **Validates:** Complex parameter handling

---

### 6. Agent Session with Tools

**File:** `tests/integration/agent/AgentSessionWithTools.test.ts`

**Mocked Dependencies:**
- ICopilotClient (programmed to return tool calls)
- IToolRegistry (with pre-registered tools)
- ILogger, ITracer, IEventBus

#### Test: Agent calls tool and uses result
- **Setup:**
  - Register MockAddTool
  - Mock Copilot to return tool call: `{ id: 'call_1', name: 'add', parameters: { a: 5, b: 3 } }`
  - Then return assistant message: "The result is 8"
- **Action:**
  1. `await session.start()`
  2. `await session.sendMessage('What is 5 + 3?')`
- **Expected:**
  - First Copilot response has tool call
  - Tool is invoked with parameters { a: 5, b: 3 }
  - Tool result sent back to Copilot
  - Second Copilot response: "The result is 8"
  - Final response content contains "8"
- **Validates:** End-to-end tool calling

#### Test: Agent calls multiple tools in sequence
- **Setup:**
  - Register MockAddTool, MockMultiplyTool
  - Mock Copilot to return 2 tool calls, then final answer
- **Action:** `await session.sendMessage('Calculate (5 + 3) * 2')`
- **Expected:**
  - First tool call: add(5, 3) → 8
  - Second tool call: multiply(8, 2) → 16
  - Final response mentions "16"
- **Validates:** Multi-tool workflow

#### Test: Tool call loop protection
- **Setup:**
  - Mock Copilot to always return tool calls (infinite loop)
- **Action:** `await session.sendMessage('Test loop')`
- **Expected:**
  - After 5 iterations, session stops
  - Returns `Result.fail(error)`
  - Error message: "Tool call loop limit exceeded (max 5 iterations)"
  - Logger warning logged
- **Validates:** Loop protection

#### Test: Tool execution error handled gracefully
- **Setup:**
  - Register MockErrorTool
  - Mock Copilot to request error_tool
- **Action:** `await session.sendMessage('Call error tool')`
- **Expected:**
  - Tool fails with error
  - Error sent back to Copilot as tool result
  - Copilot returns message about error
  - Session continues (doesn't crash)
- **Validates:** Error resilience

#### Test: Session works without tools
- **Setup:** No tool registry provided
- **Action:** `await session.sendMessage('Hello')`
- **Expected:**
  - Normal conversation works
  - No tool calls attempted
- **Validates:** Tool registry is optional

---

### 7. Tool System Integration

**File:** `tests/integration/tools/ToolSystem.test.ts`

**Real components:** ToolInvoker, InMemoryToolRegistry
**Mocked:** ILogger, ITracer, IEventBus

#### Test: Full flow: register → invoke → verify result
- **Action:**
  1. Create registry
  2. Register MockAddTool
  3. Create invoker
  4. Invoke tool
  5. Verify result
- **Expected:**
  - Tool registered successfully
  - Tool executed with correct parameters
  - Result contains expected data
- **Validates:** Complete integration

#### Test: Tool registry isolation between tests
- **Setup:** Register tools in one test
- **Action:** Create new registry in another test
- **Expected:**
  - Each test has clean registry
  - No state leakage
- **Validates:** Test isolation

---

## Test Fixtures

### Mock Tools

**Location:** `tests/helpers/MockTools.ts`

#### MockAddTool
```typescript
name: 'add'
description: 'Add two numbers'
schema: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } }, required: ['a', 'b'] }
execute: (params) => Result.ok(ToolResult.success({ result: params.a + params.b }))
```

#### MockMultiplyTool
```typescript
name: 'multiply'
description: 'Multiply two numbers'
schema: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } }, required: ['a', 'b'] }
execute: (params) => Result.ok(ToolResult.success({ result: params.a * params.b }))
```

#### MockEchoTool
```typescript
name: 'echo'
description: 'Echo input parameters'
schema: { type: 'object' }
execute: (params) => Result.ok(ToolResult.success(params))
```

#### MockErrorTool
```typescript
name: 'error_tool'
description: 'Always fails'
schema: { type: 'object' }
execute: (params) => Result.fail(new Error('Tool execution failed'))
```

---

## Edge Cases to Cover

### Parameter Validation
- [x] Empty parameters object
- [x] Invalid parameter types
- [x] Missing required fields
- [x] Extra properties (should be allowed by default)
- [x] Nested object validation
- [x] Array validation
- [x] Null/undefined values

### Tool Registry
- [x] Empty registry (list returns [])
- [x] Duplicate registration
- [x] Unregister nonexistent tool
- [x] Get nonexistent tool
- [x] Filter by plugin (no matching tools)
- [x] Register tool with same name from different plugin (should reject)

### Tool Invocation
- [x] Tool not found
- [x] Invalid parameters
- [x] Tool execution error
- [x] Tool returns non-serializable result (should fail gracefully)

### Agent Session
- [x] Session without tools (null registry)
- [x] Tool call loop protection
- [x] Multiple tool calls in one response
- [x] Tool error in middle of conversation
- [x] Session state validation (cannot call tools if session not running)

---

## Coverage Goals

- **Functional Core:** 100% line and branch coverage
  - validateParameters function
  - ToolParameter value object
  - ToolResult value object

- **Imperative Shell:** >90% coverage
  - InMemoryToolRegistry
  - ToolInvoker
  - BasicAgentSession modifications

---

## Test Execution Plan

### Phase 1: Unit Tests (Functional Core)
```bash
npm test -- tests/unit/tools/ToolParameter.test.ts
npm test -- tests/unit/tools/ToolResult.test.ts
npm test -- tests/unit/tools/ToolExecutor.test.ts
```

### Phase 2: Registry Tests
```bash
npm test -- tests/unit/tools/InMemoryToolRegistry.test.ts
```

### Phase 3: Integration Tests
```bash
npm test -- tests/integration/tools/ToolInvoker.test.ts
npm test -- tests/integration/tools/ToolSystem.test.ts
npm test -- tests/integration/agent/AgentSessionWithTools.test.ts
```

### Phase 4: Full Test Suite
```bash
npm test
npm run test:coverage
```

---

## Quality Gates

Before proceeding to next task:
- [ ] All tests pass
- [ ] Every test has specific, verifiable assertions (no `.toBeDefined()` only)
- [ ] Each test validates a concrete requirement
- [ ] Edge cases and error conditions covered
- [ ] Test fixtures are realistic and complete
- [ ] Mock strategy is clear (what's mocked, what's real)
- [ ] Coverage >90% for functional core

---

## Validation Criteria

Each test must:
1. Have a clear description of what it tests
2. Specify exact input values
3. Define exact expected output
4. Validate a specific behavior or requirement
5. Run in isolation (no dependencies on other tests)
6. Be deterministic (same input → same output)

**Example GOOD test:**
```typescript
it('should add two numbers correctly', async () => {
  const tool = new MockAddTool();
  const result = await tool.execute({ a: 5, b: 3 });
  
  expect(result.isSuccess()).toBe(true);
  const toolResult = result.getValue();
  expect(toolResult.isSuccess()).toBe(true);
  expect(toolResult.getData()).toEqual({ result: 8 }); // ✅ Specific assertion
});
```

**Example BAD test:**
```typescript
it('should execute tool', async () => {
  const result = await tool.execute({});
  expect(result).toBeDefined(); // ❌ What does this validate?
});
```

---

## Summary

This test plan ensures comprehensive coverage of:
- ✅ Tool domain model (value objects, interfaces)
- ✅ Tool registry (CRUD operations, events)
- ✅ Tool invocation (validation, execution, errors)
- ✅ Agent integration (tool calling loop)
- ✅ Edge cases and error scenarios
- ✅ Real mock tools (not just stubs)

All tests follow FCIS pattern and have real, specific assertions.
