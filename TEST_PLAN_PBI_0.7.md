# Test Plan: PBI-0.7 Basic Agent Session

## Feature Goal
Implement a basic agent session that wraps the Copilot SDK session lifecycle, manages conversation history, and publishes domain events for session state changes.

## Acceptance Criteria
1. Agent session can be created with configuration (model, temperature, etc.)
2. Session can send messages and receive responses
3. Session tracks conversation history
4. Session publishes events for start/end lifecycle
5. Session handles errors gracefully using Result<T, E>
6. All state transitions are tracked (idle → running → stopped)

---

## Functional Core Tests

### Test Suite: SessionId (Value Object)
**File:** `tests/unit/agent/SessionId.test.ts`

1. **Test: Should create unique session IDs**
   - Input: Call SessionId.create() multiple times
   - Expected: Each ID is unique (UUID format)
   - Validates: Uniqueness constraint

2. **Test: Should create session ID from existing value**
   - Input: SessionId.from('existing-id-123')
   - Expected: Returns SessionId with value 'existing-id-123'
   - Validates: Reconstruction from persisted value

3. **Test: Should have value equality**
   - Input: Two SessionIds with same value
   - Expected: equals() returns true
   - Validates: Value object equality semantics

4. **Test: Should convert to string**
   - Input: SessionId.create().toString()
   - Expected: Returns UUID string
   - Validates: String conversion

---

### Test Suite: ConversationHistory (Value Object)
**File:** `tests/unit/agent/ConversationHistory.test.ts`

1. **Test: Should create empty history**
   - Input: ConversationHistory.empty()
   - Expected: toMessages() returns []
   - Validates: Initial state

2. **Test: Should append message (immutable)**
   - Input: history.append({ role: 'user', content: 'Hello' })
   - Expected: Returns new history with 1 message, original unchanged
   - Validates: Immutability principle

3. **Test: Should append multiple messages**
   - Input: history.append(msg1).append(msg2).append(msg3)
   - Expected: toMessages() returns [msg1, msg2, msg3] in order
   - Validates: Message ordering

4. **Test: Should truncate to last N messages**
   - Input: history with 10 messages, truncate(5)
   - Expected: Returns new history with last 5 messages
   - Validates: Context window management

5. **Test: Should estimate token count**
   - Input: history with 3 messages totaling ~100 characters
   - Expected: getTokenCount() returns ~25 (100/4 chars per token)
   - Validates: Token counting heuristic

6. **Test: Should preserve immutability on truncate**
   - Input: const original = history; const truncated = original.truncate(5)
   - Expected: original.toMessages().length unchanged
   - Validates: Immutability

---

## Integration Tests (Imperative Shell)

### Test Suite: BasicAgentSession
**File:** `tests/unit/agent/BasicAgentSession.test.ts`

**Setup:**
- Mock ICopilotClient (complete mock, no real SDK calls)
- Mock ILogger, ITracer, IEventBus
- Create BasicAgentSession with mocked dependencies

#### Lifecycle Tests

1. **Test: Should start from idle state**
   - Input: new BasicAgentSession(...)
   - Expected: getState() returns 'idle'
   - Validates: Initial state

2. **Test: Should transition idle → running on start()**
   - Input: session.start()
   - Expected:
     - getState() returns 'running'
     - mockCopilotClient.createSession called once
     - SessionStartedEvent published
   - Validates: State transition + event publishing

3. **Test: Should fail start if already running**
   - Input: await session.start(); await session.start();
   - Expected: Second start returns Result.fail with error
   - Validates: Invalid state transition prevention

4. **Test: Should send message when running**
   - Setup: Start session, mock Copilot response
   - Input: session.sendMessage('Hello')
   - Expected:
     - Result.ok(AssistantResponse)
     - mockCopilotClient.sendMessage called
     - History includes user + assistant messages
   - Validates: Message exchange + history tracking

5. **Test: Should fail sendMessage if not running**
   - Input: session.sendMessage('Hello') without start()
   - Expected: Result.fail with "Session not running" error
   - Validates: State validation

6. **Test: Should transition running → stopped on end()**
   - Setup: Start session
   - Input: session.end()
   - Expected:
     - getState() returns 'stopped'
     - mockCopilotClient.closeSession called
     - SessionEndedEvent published
   - Validates: State transition + cleanup

7. **Test: Should fail end if not running**
   - Input: session.end() without start()
   - Expected: Result.fail
   - Validates: State validation

#### History Tests

8. **Test: Should return empty history initially**
   - Input: session.getHistory()
   - Expected: Result.ok([])
   - Validates: Initial history state

9. **Test: Should accumulate message history**
   - Setup: Start session, send 3 messages
   - Input: session.getHistory()
   - Expected: Result.ok([userMsg1, assistantMsg1, userMsg2, assistantMsg2, userMsg3, assistantMsg3])
   - Validates: History persistence

10. **Test: Should preserve history across multiple exchanges**
    - Setup: Send message, get history, send another, get history again
    - Expected: Second history includes all previous messages
    - Validates: History accumulation

#### Error Handling Tests

11. **Test: Should handle Copilot session creation failure**
    - Setup: Mock createSession to return Result.fail
    - Input: session.start()
    - Expected: Result.fail, state remains 'idle', no event published
    - Validates: Error propagation + state consistency

12. **Test: Should handle Copilot sendMessage failure**
    - Setup: Start session, mock sendMessage failure
    - Input: session.sendMessage('Hello')
    - Expected: Result.fail, history not corrupted
    - Validates: Error handling + history integrity

13. **Test: Should handle Copilot closeSession failure**
    - Setup: Start session, mock closeSession failure
    - Input: session.end()
    - Expected: Result.fail, state still transitions to stopped (cleanup best-effort)
    - Validates: Graceful degradation

#### Event Publishing Tests

14. **Test: Should publish SessionStartedEvent on start**
    - Setup: Subscribe to events
    - Input: session.start()
    - Expected: eventBus.publish called with SessionStartedEvent
    - Validates: Event publishing

15. **Test: Should publish SessionEndedEvent on end**
    - Setup: Subscribe to events, start session
    - Input: session.end()
    - Expected: eventBus.publish called with SessionEndedEvent
    - Validates: Event publishing

16. **Test: Should not publish events if operation fails**
    - Setup: Mock createSession to fail
    - Input: session.start()
    - Expected: No event published
    - Validates: Event consistency with operation result

#### Configuration Tests

17. **Test: Should use provided config**
    - Setup: SessionConfig with model='gpt-5', temperature=0.5
    - Input: session.start()
    - Expected: mockCopilotClient.createSession called with correct config
    - Validates: Config forwarding

---

### Test Suite: Agent Session Integration
**File:** `tests/integration/agent/AgentSession.test.ts`

**Setup:**
- Use real Result types
- Mock only external dependencies (Copilot SDK via ICopilotClient)

1. **Test: Full conversation flow**
   - Input: Start session → send 3 messages → get history → end session
   - Expected: All operations succeed, history accurate, events published
   - Validates: Complete user flow

2. **Test: Multiple message exchanges**
   - Input: Start → send → send → send → end
   - Expected: All messages in history, correct order
   - Validates: Multi-turn conversation

3. **Test: History persistence across messages**
   - Input: Send message, check history (1 exchange), send another, check (2 exchanges)
   - Expected: History grows correctly
   - Validates: State accumulation

4. **Test: Session cleanup on end**
   - Input: Start → send → end → attempt send
   - Expected: Final send fails (session stopped)
   - Validates: Proper cleanup

---

### Test Suite: DI Registration
**File:** `tests/integration/composition/registerAgent.test.ts`

**Setup:**
- Use real DI container (or test container)
- Bootstrap with test config

1. **Test: Should resolve IAgentSession from container**
   - Input: Container.resolve<IAgentSession>(Tokens.IAgentSession)
   - Expected: Instance of BasicAgentSession returned
   - Validates: DI registration

2. **Test: Should create new instance per resolve (transient)**
   - Input: Resolve IAgentSession twice
   - Expected: Different instances returned
   - Validates: Transient lifecycle

3. **Test: Should inject dependencies correctly**
   - Input: Resolve IAgentSession
   - Expected: Session has ICopilotClient, ILogger, ITracer, IEventBus injected
   - Validates: Dependency injection

4. **Test: Should work end-to-end after bootstrap**
   - Setup: Call bootstrap()
   - Input: Resolve IAgentSession, start(), sendMessage(), end()
   - Expected: Full flow works
   - Validates: Complete integration

---

## Test Fixtures Required

### Mock Copilot Client
```typescript
class MockCopilotClient implements ICopilotClient {
  createSession = jest.fn();
  sendMessage = jest.fn();
  closeSession = jest.fn();
}
```

### Mock Event Bus
```typescript
class MockEventBus implements IEventBus {
  publish = jest.fn();
  subscribe = jest.fn();
  unsubscribe = jest.fn();
}
```

### Sample SessionConfig
```typescript
const testConfig: SessionConfig = {
  model: 'gpt-5',
  temperature: 0.7,
  maxTokens: 4096,
  systemPrompt: 'You are a helpful assistant.',
};
```

### Sample Messages
```typescript
const userMessage: Message = {
  role: 'user',
  content: 'Hello, how are you?',
};

const assistantResponse: AssistantResponse = {
  content: 'I am doing well, thank you!',
  finishReason: 'stop',
};
```

---

## Edge Cases to Cover

- [x] Start when already running
- [x] Send message before start
- [x] End before start
- [x] End when already stopped
- [x] Multiple start calls
- [x] Get history before start (should return empty)
- [x] Copilot errors during lifecycle operations
- [x] Empty message content
- [x] Very long message content (context limits)
- [x] History truncation edge cases (truncate(0), truncate(negative), truncate(more than exists))

---

## Mock Strategy

**What's mocked:**
- ICopilotClient (entire interface)
- ILogger (all methods)
- ITracer (span method)
- IEventBus (publish, subscribe)

**What's real:**
- Result<T, E> type
- SessionId value object
- ConversationHistory value object
- BasicAgentSession logic
- State transitions
- Event creation

---

## Validation Checklist

- [x] Every test has **specific, verifiable assertions**
- [x] No tests with only `.toBeDefined()` or `.toBeTruthy()`
- [x] Each test validates a **concrete requirement**
- [x] Edge cases and error conditions covered
- [x] Test fixtures are realistic and complete
- [x] Mock strategy is clear
- [x] State transitions explicitly tested
- [x] Event publishing verified
- [x] Error propagation tested

---

## Expected Test Coverage

- **SessionId**: 100% (pure value object)
- **ConversationHistory**: 100% (pure value object)
- **BasicAgentSession**: >95% (core business logic)
- **Integration**: >90% (full flows)

---

## Test Execution Order

1. **Unit tests (fast, isolated):**
   - SessionId.test.ts (~30 seconds)
   - ConversationHistory.test.ts (~30 seconds)
   - BasicAgentSession.test.ts (~1 minute)

2. **Integration tests (slower):**
   - AgentSession.test.ts (~1 minute)
   - registerAgent.test.ts (~30 seconds)

**Total estimated time:** ~3.5 minutes

---

## Quality Gates

Before proceeding to implementation:
- [x] All test cases have real assertions (no `.toBeDefined()` without context)
- [x] State machine fully tested (idle → running → stopped)
- [x] Error paths covered
- [x] Event publishing verified
- [x] DI integration tested

**Status:** READY TO IMPLEMENT ✅
