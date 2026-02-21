# Additional Requirement: Block Real SDK in Tests

**CRITICAL:** Prevent automated tests from burning tokens by calling real Copilot SDK.

## Implementation Options

### Option A: Jest Module Mapping (Recommended)
Add to `jest.config.js`:
```js
moduleNameMapper: {
  '^@github/copilot-sdk$': '<rootDir>/tests/helpers/MockCopilotSDK.ts'
}
```
- Pros: Automatic, no code changes needed
- Cons: Harder to opt-in for manual validation

### Option B: Environment Guard (Safer)
Add to CopilotClient constructor:
```typescript
constructor(...) {
  if (process.env.NODE_ENV === 'test' && !process.env.ALLOW_REAL_SDK) {
    throw new Error(
      'CopilotClient cannot be instantiated in tests without ALLOW_REAL_SDK=true. ' +
      'Use MockCopilotClient instead via dependency injection.'
    );
  }
  // ... rest of constructor
}
```
- Pros: Explicit, fails fast with clear error
- Cons: Requires updating bootstrap/DI for tests

### Option C: Both (Belt and Suspenders)
Use Option A for automated tests + Option B for safety net.

## Requirements

1. **All integration tests must use MockCopilotClient**
   - Update DI container in test setup
   - Inject mock instead of real client
   - No tests should import real SDK

2. **Set NODE_ENV=test in jest.config.js**
   ```js
   setupFiles: ['<rootDir>/tests/setup.ts']
   ```
   
   In `tests/setup.ts`:
   ```typescript
   process.env.NODE_ENV = 'test';
   ```

3. **Document opt-in for manual validation**
   Add to README:
   ```
   ## Manual Validation (Real SDK)
   
   To run manual tests with real Copilot SDK:
   ```bash
   ALLOW_REAL_SDK=true npm run test:manual
   ```
   
   ⚠️ Warning: This will consume API tokens!
   ```

4. **Verify with test**
   Create test that ensures real SDK can't be instantiated:
   ```typescript
   it('should block real CopilotClient in test environment', () => {
     expect(() => new CopilotClient(...)).toThrow(/cannot be instantiated in tests/);
   });
   ```

## Goal
Make it **impossible** to accidentally burn tokens in `npm test`.
