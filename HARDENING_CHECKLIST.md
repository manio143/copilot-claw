# Reliability Hardening Checklist

## Phase 2 Hardening Tasks

### 1. Timeout Configuration
- [ ] Add `messageTimeout` to SessionConfig interface
- [ ] Pass timeout to sendAndWait() calls
- [ ] Add CLI flag `--timeout`
- [ ] Update tests to use reasonable timeouts
- [ ] Test: Manual test completes in <30s

### 2. System Prompt Improvements
- [ ] Update getBasePrompt() with directive language
- [ ] Add "use tools proactively" guidance
- [ ] Remove vague "when appropriate" language
- [ ] Test: Agent calls tools without delay

### 3. MockCopilotClient
- [ ] Create tests/helpers/MockCopilotClient.ts
- [ ] Implement ICopilotClient interface
- [ ] Allow configuring mock responses
- [ ] Track createSession/sendMessage calls
- [ ] Update integration tests to use mock

### 4. Better Logging
- [ ] Log sendAndWait start/end
- [ ] Log tool handler calls (info level)
- [ ] Log tool execution duration
- [ ] Log session idle events
- [ ] Change critical logs from debug to info

### 5. Block Real SDK in Tests (CRITICAL)
- [ ] Add environment guard in CopilotClient constructor
- [ ] Set NODE_ENV=test in jest.config.js
- [ ] Update all integration tests to inject MockCopilotClient
- [ ] Add test that verifies SDK is blocked
- [ ] Document ALLOW_REAL_SDK=true opt-in
- [ ] Verify: `npm test` cannot burn tokens

### 6. Integration Test Updates
- [ ] Replace real SDK with mocks in all integration tests
- [ ] Tests should run in <1s each
- [ ] No network calls during test suite
- [ ] All tests pass with mocks

### 7. Manual Validation
- [ ] Run manual test with real SDK
- [ ] Verify no timeout on first try
- [ ] Verify completes in <30s
- [ ] Document with ALLOW_REAL_SDK=true

## Success Criteria
✅ Manual test completes on first try in <30 seconds
✅ `npm test` cannot accidentally burn tokens
✅ All integration tests use mocks
✅ System prompt is directive about tool usage
✅ Timeout is configurable

## Current Status
- Started: [timestamp when agent started]
- Status: IN_PROGRESS
- Agent: 6864c647-7b4c-46f7-981c-0ff38473c534
