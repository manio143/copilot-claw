# Test Plan: PBI-0.4 - Copilot SDK Integration

**Date:** 2026-02-20  
**Feature:** Basic Copilot SDK integration with session management and model configuration

---

## Overview

This test plan covers:
- **Task-0.4.2:** Copilot client interfaces (domain abstractions)
- **Task-0.4.3:** CopilotClient wrapper implementation (imperative shell)
- **Task-0.4.4:** Model configuration support

**Testing Strategy:**
- Mock the @github/copilot-sdk completely (no real API calls)
- Test error handling thoroughly (SDK errors → CopilotError conversion)
- Test retry logic with controlled failures
- Follow FCIS pattern: interfaces are contracts, implementation has mocks

---

## Functional Core Tests

### 1. Interface Definitions (Task-0.4.2)

**File:** `tests/unit/agent/interfaces.test.ts`

| Test Case | Input | Expected Output | Validates |
|-----------|-------|----------------|-----------|
| SessionConfig type validation | Valid config object | Type compiles | Interface contract |
| Message type validation | Valid message object | Type compiles | Message structure |
| ToolCall type validation | Valid tool call | Type compiles | Tool call structure |
| AssistantResponse type validation | Valid response | Type compiles | Response structure |
| CopilotError type validation | Valid error object | Type compiles | Error structure |

**Note:** These are TypeScript compile-time tests. No runtime tests needed for pure interfaces.

---

## Integration Tests (Imperative Shell)

### 2. CopilotClient Implementation (Task-0.4.3)

**File:** `tests/unit/agent/CopilotClient.test.ts`

#### 2.1 Session Creation

| Test Case | Setup | Expected Behavior | Validation |
|-----------|-------|-------------------|------------|
| **should create session successfully** | Mock SDK returns `{ id: 'session-123' }` | Returns `Result.ok('session-123')`, session stored in map | Session management works |
| **should trace session creation** | Mock SDK succeeds | Tracer span created with `model` attribute | Tracing integration |
| **should log session creation** | Mock SDK succeeds | Logger.info called with sessionId and model | Logging integration |
| **should fail when SDK throws error** | Mock SDK throws `Error('Auth failed')` | Returns `Result.fail(CopilotError)` with code='SDK_ERROR' | Error conversion |
| **should retry on transient errors** | Mock SDK fails once, then succeeds | Returns success after 2 attempts | Retry logic works |
| **should fail after max retries** | Mock SDK fails 4 times | Returns failure after 3 retries | Max retry limit |
| **should handle rate limit errors** | Mock SDK returns 429 status | Returns `Result.fail()` with code='RATE_LIMIT' | Rate limit detection |
| **should store session in map** | Mock SDK succeeds | Session retrievable by ID | Session storage |
| **should include temperature in config** | Config with temperature=0.5 | SDK called with temperature=0.5 | Config passing |
| **should include maxTokens in config** | Config with maxTokens=2000 | SDK called with maxTokens=2000 | Config passing |

#### 2.2 Message Sending

| Test Case | Setup | Expected Behavior | Validation |
|-----------|-------|-------------------|------------|
| **should send message successfully** | Session exists, mock returns content | Returns `Result.ok(AssistantResponse)` with content | Message flow |
| **should return tool calls if present** | Mock returns toolCalls array | Response includes toolCalls | Tool call handling |
| **should handle finish reason 'stop'** | Mock returns finishReason='stop' | Response has finishReason='stop' | Finish reason passing |
| **should handle finish reason 'tool_calls'** | Mock returns finishReason='tool_calls' | Response has finishReason='tool_calls' | Tool call finish |
| **should fail when session not found** | Session doesn't exist | Returns `Result.fail()` with code='SESSION_NOT_FOUND' | Session validation |
| **should trace message sending** | Valid session | Tracer span created with sessionId | Tracing works |
| **should log message sending** | Valid session | Logger.debug called | Logging works |
| **should handle SDK errors** | Mock SDK throws error | Returns `Result.fail(CopilotError)` | Error handling |
| **should retry on transient errors** | Mock fails once, succeeds second time | Returns success after retry | Retry logic |
| **should convert unknown errors** | Mock throws non-Error object | Returns CopilotError with code='UNKNOWN_ERROR' | Error normalization |

#### 2.3 Session Closing

| Test Case | Setup | Expected Behavior | Validation |
|-----------|-------|-------------------|------------|
| **should close session successfully** | Session exists | Returns `Result.ok()`, session removed from map | Session cleanup |
| **should fail when session not found** | Session doesn't exist | Returns `Result.fail()` with code='SESSION_NOT_FOUND' | Validation |
| **should log session closure** | Session exists | Logger.info called with sessionId | Logging |
| **should remove session from map** | Session exists | Session no longer in map after close | Cleanup verification |
| **should handle SDK close errors** | Mock session.close() throws | Returns `Result.fail(CopilotError)` | Error handling |

#### 2.4 Retry Logic

| Test Case | Setup | Expected Behavior | Validation |
|-----------|-------|-------------------|------------|
| **should retry with exponential backoff** | Mock fails twice, succeeds third time | Delays are 1s, 2s between attempts | Backoff timing |
| **should not retry on non-transient errors** | Mock throws auth error | Fails immediately, no retry | Error classification |
| **should count retry attempts correctly** | Mock fails 3 times | 3 attempts total (initial + 2 retries) | Retry counting |

#### 2.5 Error Conversion

| Test Case | Setup | Expected Behavior | Validation |
|-----------|-------|-------------------|------------|
| **should convert Error to CopilotError** | SDK throws `Error('Network timeout')` | CopilotError with code='SDK_ERROR', message='Network timeout' | Error mapping |
| **should convert unknown types to CopilotError** | SDK throws string or number | CopilotError with code='UNKNOWN_ERROR' | Fallback handling |
| **should preserve status codes** | SDK throws error with statusCode=429 | CopilotError includes statusCode=429 | Status code passing |

---

### 3. Model Configuration (Task-0.4.4)

**File:** `tests/unit/core/AppConfig.test.ts`

#### 3.1 Configuration Schema

| Test Case | Input | Expected Output | Validation |
|-----------|-------|----------------|-----------|
| **should load agent config with defaults** | Empty config object | Config has defaultModel='gpt-5', temperature=0.7, maxTokens=4096 | Default values |
| **should load custom model config** | Config with model='claude-sonnet-4.5' | Config has model='claude-sonnet-4.5' | Custom model loading |
| **should load custom temperature** | Config with temperature=0.3 | Config has temperature=0.3 | Temperature override |
| **should load custom maxTokens** | Config with maxTokens=2000 | Config has maxTokens=2000 | MaxTokens override |
| **should load availableModels array** | Config with availableModels=['gpt-5', 'claude-opus-4'] | Config has both models in array | Model list loading |
| **should validate temperature range** | Config with temperature=1.5 | Validation error (must be 0-1) | Validation rules |
| **should validate maxTokens positive** | Config with maxTokens=-100 | Validation error (must be positive) | Validation rules |
| **should load systemPromptPath** | Config with systemPromptPath='/path/to/prompt.txt' | Config includes path | Optional field loading |

#### 3.2 Configuration Integration

**File:** `tests/integration/agent/CopilotClient.config.test.ts`

| Test Case | Setup | Expected Behavior | Validation |
|-----------|-------|-------------------|------------|
| **should use config defaults in CopilotClient** | Load default config, create session without model override | SDK called with model='gpt-5' | Config → Client integration |
| **should override defaults with SessionConfig** | Default model='gpt-5', but SessionConfig model='claude-opus-4' | SDK called with model='claude-opus-4' | Config precedence |
| **should pass temperature from config** | Config temperature=0.9 | SDK called with temperature=0.9 | Temperature passing |
| **should pass maxTokens from config** | Config maxTokens=8000 | SDK called with maxTokens=8000 | MaxTokens passing |

**File:** `config/default.config.json`

```json
{
  "agent": {
    "model": {
      "defaultModel": "gpt-5",
      "temperature": 0.7,
      "maxTokens": 4096,
      "availableModels": ["gpt-5", "claude-sonnet-4.5", "claude-opus-4"]
    }
  }
}
```

**File:** `src/composition/registerAgent.ts`

- Should resolve AppConfig from container
- Should pass config.agent.model to CopilotClient constructor

---

## Test Fixtures

### Mock Copilot SDK

**File:** `tests/helpers/MockCopilotSDK.ts`

```typescript
export class MockCopilotClient {
  start = jest.fn();
  stop = jest.fn();
  createSession = jest.fn();
}

export class MockCopilotSession {
  sessionId: string;
  send = jest.fn();
  sendAndWait = jest.fn();
  destroy = jest.fn();
  on = jest.fn();
}
```

### Mock Dependencies

**Logger:** Already available from `TestContainer.getMockLogger()`  
**Tracer:** Already available from `TestContainer.getMockTracer()`

---

## Edge Cases

| Edge Case | Test Strategy |
|-----------|--------------|
| Empty session map | Attempt to send message to non-existent session |
| Concurrent session creation | Create multiple sessions rapidly (should work) |
| Session cleanup on error | Ensure sessions are not leaked when operations fail |
| Very long responses | Mock large content, ensure no truncation |
| Empty tool calls array | Mock response with toolCalls=[], should handle gracefully |
| Null/undefined in config | Config parser should handle missing optional fields |

---

## Mock Strategy

### What to Mock
- **@github/copilot-sdk CopilotClient:** Complete mock with `start()`, `stop()`, `createSession()`
- **CopilotSession:** Mock instance returned by `createSession()`
- **ILogger:** Use TestContainer mock
- **ITracer:** Use TestContainer mock

### What NOT to Mock
- **Result type:** Use real Result<T, E> for error handling
- **ICopilotClient interface:** Test the real implementation

### Mocking Pattern

```typescript
// Example GOOD test
it('should retry on transient errors', async () => {
  const mockSDKClient = {
    start: jest.fn(),
    createSession: jest.fn()
      .mockRejectedValueOnce(new Error('Temporary failure'))
      .mockResolvedValueOnce({ 
        id: 'session-123',
        send: jest.fn(),
        destroy: jest.fn()
      })
  };
  
  const client = new CopilotClient(mockLogger, mockTracer, mockSDKClient);
  const result = await client.createSession(config);
  
  expect(result.isSuccess()).toBe(true);
  expect(mockSDKClient.createSession).toHaveBeenCalledTimes(2); // ✅ Verifies retry
  expect(result.getValue()).toBe('session-123');
});
```

---

## Performance Targets

| Operation | Target | Measurement |
|-----------|--------|-------------|
| Session creation (mocked) | <10ms | Average of 100 runs |
| Message sending (mocked) | <5ms | Average of 100 runs |
| Error conversion | <1ms | Single conversion |
| Retry logic (with backoff) | ~3s for 2 retries | Timing verification |

---

## Coverage Goals

| Component | Target Coverage |
|-----------|----------------|
| ICopilotClient interface | 100% (type coverage) |
| CopilotClient implementation | >90% line coverage |
| Error conversion logic | 100% branch coverage |
| Retry logic | 100% branch coverage |
| Config loading | >90% line coverage |

---

## Manual Validation

### Integration Test with Real SDK (Optional, Not in CI)

```typescript
// tests/manual/realSDK.test.ts
// Run manually with: npm run test:manual
it('should create real session and send message', async () => {
  const client = new CopilotClient(realLogger, realTracer);
  const result = await client.createSession({
    model: 'gpt-5',
    temperature: 0.7,
    maxTokens: 100
  });
  
  expect(result.isSuccess()).toBe(true);
  
  const sessionId = result.getValue();
  const messageResult = await client.sendMessage(sessionId, {
    role: 'user',
    content: 'Say hello'
  });
  
  expect(messageResult.isSuccess()).toBe(true);
  expect(messageResult.getValue().content).toBeTruthy();
  
  await client.closeSession(sessionId);
}, 30000); // 30s timeout for real API
```

**Note:** This test should be skipped in CI (requires real auth).

---

## Test Execution Plan

1. **Unit tests first:** Interfaces and pure logic
2. **Integration tests:** CopilotClient with mocked SDK
3. **Configuration tests:** Config loading and validation
4. **Manual validation:** Real SDK interaction (optional)

**Expected results:**
- All unit tests pass (>50 tests)
- All integration tests pass
- Type checking passes
- Linting passes
- Coverage >90%

---

## Validation Checklist

- [ ] All interfaces defined with JSDoc comments
- [ ] CopilotClient implements ICopilotClient
- [ ] Session management works (create, send, close)
- [ ] Retry logic with exponential backoff (3 retries, 1s/2s/4s)
- [ ] Error handling converts SDK errors to CopilotError
- [ ] Tracing captures all operations
- [ ] Logging at appropriate levels
- [ ] Model configuration loads from config
- [ ] Config validation works (Zod schemas)
- [ ] registerAgent() wires up dependencies
- [ ] All tests pass with mocked SDK
- [ ] No real API calls in tests
- [ ] Type checking passes (no `any` types)
- [ ] Coverage >90%

---

**This test plan ensures PBI-0.4 is implemented correctly with comprehensive testing and no external dependencies in tests.**
