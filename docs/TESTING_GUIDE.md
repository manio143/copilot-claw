# Testing Guide - OpenClaw Lite

## Quick Start

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage
npm run test:coverage

# Run specific test file
npm test -- tests/unit/core/Result.test.ts

# Run tests matching pattern
npm test -- --testNamePattern="should create"
```

## Test Structure

Tests are organized by slice and test type:

```
tests/
├── unit/              # Unit tests (pure logic)
│   ├── core/
│   ├── plugins/
│   ├── tools/
│   ├── agent/
│   └── cli/
├── integration/       # Integration tests (with dependencies)
│   ├── core/
│   ├── plugins/
│   ├── tools/
│   ├── agent/
│   └── composition/
├── e2e/              # End-to-end tests (full workflows)
└── helpers/          # Test utilities and mocks
```

## Testing Strategy

We follow the **Functional Core, Imperative Shell (FCIS)** pattern:

### Functional Core (Unit Tests)
- Pure functions with deterministic output
- No I/O operations
- Fast execution (milliseconds)
- **Goal:** >90% coverage

**Example:**
```typescript
// tests/unit/core/Result.test.ts
describe('Result', () => {
  it('should create successful result', () => {
    const result = Result.ok('value');
    
    expect(result.isSuccess()).toBe(true);
    expect(result.getValue()).toBe('value');
  });
});
```

### Imperative Shell (Integration Tests)
- Tests with mocked dependencies (file system, network, etc.)
- Verifies component interactions
- Uses test helpers from `tests/helpers/`

**Example:**
```typescript
// tests/integration/plugins/PluginOrchestrator.test.ts
describe('PluginOrchestrator', () => {
  it('should load plugin successfully', async () => {
    const orchestrator = new PluginOrchestrator(
      mockLoadHandler,
      mockListHandler,
      mockRepository
    );
    
    const result = await orchestrator.loadPlugin('/test/path');
    
    expect(result.isSuccess()).toBe(true);
  });
});
```

## Writing Tests

### Test Naming Convention

Use descriptive names that explain the behavior being tested:

```typescript
✅ Good:
it('should return error when plugin not found')
it('should calculate token count for multiple messages')
it('should preserve history after sendMessage failure')

❌ Bad:
it('test plugin')
it('should work')
it('should be defined')
```

### Real Assertions Only

**❌ Never write tests like this:**
```typescript
it('should load plugin', async () => {
  const result = await loadPlugin('/path');
  expect(result).toBeDefined();  // ❌ Meaningless!
});
```

**✅ Always write tests with real validation:**
```typescript
it('should load plugin with correct metadata', async () => {
  const result = await loadPlugin('/test/plugin');
  
  expect(result.isSuccess()).toBe(true);
  expect(result.value.name).toBe('test-plugin');
  expect(result.value.version).toBe('1.0.0');
  expect(result.value.tools).toHaveLength(2);
});
```

### Test Structure (AAA Pattern)

Organize tests using **Arrange-Act-Assert**:

```typescript
it('should retry on transient errors', async () => {
  // Arrange
  const strategy = new RetryStrategy(3, 100);
  mockOperation
    .mockRejectedValueOnce(new Error('Temporary failure'))
    .mockResolvedValue('success');
  
  // Act
  const result = await strategy.execute(mockOperation);
  
  // Assert
  expect(result).toBe('success');
  expect(mockOperation).toHaveBeenCalledTimes(2);
});
```

## Test Helpers

### MockTools

Pre-built mock tools for testing:

```typescript
import { MockAddTool, MockFailingTool, createMockTool } from '../helpers/MockTools';

// Use pre-built mocks
const addTool = new MockAddTool();

// Or create custom mocks
const customTool = createMockTool({
  name: 'custom',
  handler: async (params) => ToolResult.success({ result: 42 })
});
```

### TestContainer

Helper for DI container setup in tests:

```typescript
import { TestContainer } from '../helpers/TestContainer';

describe('MyTest', () => {
  beforeEach(() => {
    TestContainer.setup();
  });

  afterEach(() => {
    TestContainer.teardown();
  });

  it('should use mock logger', () => {
    const logger = TestContainer.getMockLogger();
    
    // ... test code ...
    
    expect(logger.debug).toHaveBeenCalledWith('message', context);
  });
});
```

### MockPlatformPaths

Mock platform-specific paths:

```typescript
import { MockPlatformPaths } from '../helpers/MockPlatformPaths';

const paths = new MockPlatformPaths('/test/base');
expect(paths.configDir()).toBe('/test/base');
```

## Running Tests

### Run Specific Tests

```bash
# Single file
npm test -- tests/unit/core/Result.test.ts

# All unit tests
npm test -- tests/unit

# All integration tests
npm test -- tests/integration

# By name pattern
npm test -- --testNamePattern="Result"
```

### Watch Mode

```bash
# Watch all tests
npm run test:watch

# Watch specific file
npm test -- --watch tests/unit/core/Result.test.ts
```

### Coverage

```bash
# Generate coverage report
npm run test:coverage

# Open HTML report
open coverage/index.html  # macOS
xdg-open coverage/index.html  # Linux
```

**Coverage Thresholds:**
- Functional Core: >90%
- Imperative Shell: >70%
- Overall: >80%

## Debugging Tests

### VSCode

Add to `.vscode/launch.json`:

```json
{
  "type": "node",
  "request": "launch",
  "name": "Jest: Current File",
  "program": "${workspaceFolder}/node_modules/.bin/jest",
  "args": [
    "${relativeFile}",
    "--runInBand"
  ],
  "console": "integratedTerminal",
  "internalConsoleOptions": "neverOpen"
}
```

### Command Line

```bash
# Run with node debugger
node --inspect-brk node_modules/.bin/jest --runInBand

# Increase timeout for debugging
npm test -- --testTimeout=300000
```

### Verbose Output

```bash
# Show all test names
npm test -- --verbose

# Show console output
npm test -- --silent=false
```

## Common Issues

### Module Resolution

If tests fail with "Cannot find module":

1. Check relative paths (count `../` levels correctly!)
2. Verify `tsconfig.test.json` includes test files
3. Clear Jest cache: `npx jest --clearCache`

### Test Hangs

If tests timeout:

1. Check for missing `await` keywords
2. Ensure all promises are resolved
3. Add explicit timeouts to async tests:
   ```typescript
   it('should complete', async () => {
     // test code
   }, 10000); // 10 second timeout
   ```

### DI Container Issues

If "Attempted to resolve unregistered dependency":

1. Ensure `Container.reset()` in `beforeEach`
2. Register dependencies before resolving
3. Use correct tokens (e.g., `Tokens.ILogger`, not `'ILogger'`)

## CI/CD Integration

### Pre-commit Checks

```bash
# Run all verification steps
npm run build && npm test && npm run type-check && npm run lint
```

### GitHub Actions Example

```yaml
- name: Test
  run: |
    npm run build
    npm test -- --coverage
    npm run type-check
    npm run lint
```

## Best Practices

1. **Isolate Tests**
   - Each test should be independent
   - Use `beforeEach`/`afterEach` for setup/teardown
   - Don't rely on test execution order

2. **Fast Tests**
   - Unit tests should run in milliseconds
   - Use mocks for external dependencies
   - Avoid real file system or network calls

3. **Clear Error Messages**
   - Use descriptive assertions
   - Add context to failures
   - Include expected vs actual values

4. **Test Edge Cases**
   - Empty inputs
   - Null/undefined values
   - Error conditions
   - Boundary values

5. **Maintain Tests**
   - Update tests when requirements change
   - Remove obsolete tests
   - Refactor duplicate test code

## Resources

- [Jest Documentation](https://jestjs.io/docs/getting-started)
- [Testing Best Practices](https://testingjavascript.com/)
- [FCIS Pattern](../specs/TESTING_STRATEGY_FCIS.md)

## Getting Help

If you encounter issues:

1. Check this guide
2. Review existing tests for examples
3. Search Jest documentation
4. Ask the team

---

**Last Updated:** 2026-02-20  
**Test Framework:** Jest 29.7.0  
**Current Coverage:** 97% (711/733 tests passing)
