# Testing Guidelines - Token Safety

## 🔒 Preventing Accidental Token Usage

To prevent accidental token burning during automated test runs, OpenClaw Lite enforces strict safety guards:

### Safety Guard Mechanism

The `CopilotClient` constructor includes an environment check:

```typescript
if (process.env.NODE_ENV === 'test' && !sdkClient && !process.env.ALLOW_REAL_SDK) {
  throw new Error('Real CopilotClient cannot be instantiated in tests without ALLOW_REAL_SDK=true');
}
```

### Rules

1. **✅ REQUIRED:** All automated tests MUST use `MockCopilotClient`
2. **❌ BLOCKED:** Direct `CopilotClient` instantiation in tests throws an error
3. **⚠️ OVERRIDE:** Manual validation can use `ALLOW_REAL_SDK=true` (see below)

### Using MockCopilotClient (Recommended)

```typescript
import { MockCopilotClient } from '../helpers/MockCopilotClient';

const mockClient = new MockCopilotClient();
mockClient.queueResponses([
  { content: 'Response 1', finishReason: 'stop' },
  { content: 'Response 2', finishReason: 'stop' },
]);

const session = new BasicAgentSession(
  mockClient,  // ✅ Use mock
  logger,
  tracer,
  eventBus,
  { model: 'gpt-5', messageTimeout: 5000 }
);
```

### Dependency Injection (Also Safe)

When using the DI container in tests, inject a mock SDK:

```typescript
const mockSDK = {
  start: jest.fn(),
  stop: jest.fn(),
  createSession: jest.fn(),
};

// Pass mock SDK to constructor
const client = new CopilotClient(logger, tracer, toolRegistry, mockSDK);
```

### Manual Validation (Use Sparingly)

For rare cases where you need to validate with the real SDK:

```bash
# Set environment variable
ALLOW_REAL_SDK=true npm test -- tests/manual-validation.test.ts

# Or in code
process.env.ALLOW_REAL_SDK = 'true';
```

**⚠️ WARNING:** Only use this for manual validation, NEVER in CI/CD pipelines.

## Test Environment Setup

Jest automatically sets `NODE_ENV=test` via `tests/setup.ts`:

```typescript
// tests/setup.ts
process.env.NODE_ENV = 'test';
delete process.env.ALLOW_REAL_SDK;  // Ensure clean state
```

## Error Messages

If you accidentally try to use real `CopilotClient` in tests:

```
❌ BLOCKED: Real CopilotClient cannot be instantiated in tests without ALLOW_REAL_SDK=true.
   Use MockCopilotClient from tests/helpers/MockCopilotClient.ts instead.
   This prevents accidental token usage in automated test runs.
   For manual validation with real SDK, set: ALLOW_REAL_SDK=true
```

## Benefits

✅ **Zero token waste** in automated tests  
✅ **Fast tests** (<1s instead of 30-60s)  
✅ **Explicit override** required for real SDK  
✅ **Clear error messages** guide developers  
✅ **CI/CD safe** by default

## CI/CD Integration

Your CI/CD pipeline is automatically protected:

```yaml
# .github/workflows/test.yml
- name: Run tests
  run: npm test
  # ALLOW_REAL_SDK is not set, so real SDK is blocked ✅
```

## Related Files

- `src/agent/infrastructure/CopilotClient.ts` - Safety guard implementation
- `tests/helpers/MockCopilotClient.ts` - Mock implementation
- `tests/setup.ts` - Jest environment setup
- `jest.config.js` - Test configuration
- `tests/unit/agent/CopilotClientSafetyGuard.test.ts` - Safety guard tests
