# Implementation Inner Loop - Agent Workflow

**Purpose:** Standard workflow for implementing PBIs with quality, testing, and validation.

**Audience:** Sub-agents assigned to implement specific PBIs from phase plans.

---

## Overview

Each implementation cycle follows this pattern:

```
Context Gathering → Testing Plan → Implementation → Validation → Documentation → Commit
```

**Time box:** 2-4 hours per cycle (covering 2-3 tasks from a PBI)

---

## Step 1: Context Gathering (15-30 minutes)

### What to Read

**Required:**
1. **PBI description** - Understand the feature goal and acceptance criteria
2. **Assigned tasks** - Read the 2-3 tasks you're implementing
3. **Specification documents** - Read relevant specs from `docs/specs/`:
   - For plugins: `PLUGIN_DISCOVERY_SYSTEM.md`
   - For sub-agents: `SUB_AGENTS_COPILOT_SDK.md`
   - For memory: `SEMANTIC_MEMORY_SEARCH.md`
   - etc.
4. **Architecture guide** - `docs/specs/CODE_ARCHITECTURE_GUIDE.md` (DIP, Vertical Slices)
5. **Testing strategy** - `docs/specs/TESTING_STRATEGY_FCIS.md` (Functional Core, Imperative Shell)
6. **Existing code** - Scan relevant files to understand current state

### Context Checklist

Before proceeding, answer these questions:

- [ ] What is the feature goal? (What value does it deliver?)
- [ ] What are the acceptance criteria? (How do we know it's done?)
- [ ] What vertical slice am I working in? (plugins/, sub-agents/, memory/, etc.)
- [ ] What interfaces do I need to define? (following DIP)
- [ ] What existing code/interfaces do I depend on?
- [ ] What files will I create or modify?
- [ ] Are there cross-platform considerations? (Windows vs Linux)

**Output:** Brief context summary (2-3 paragraphs) documenting your understanding.

---

## Step 2: Testing Plan (30-45 minutes)

### Critical Rule: Real Assertions Only

**❌ NEVER write tests like this:**
```typescript
it('should load plugin', async () => {
    const result = await loadPlugin('/path');
    expect(result).toBeDefined();  // ❌ Meaningless!
});
```

**✅ ALWAYS write tests with real validation:**
```typescript
it('should load plugin with correct metadata', async () => {
    const result = await loadPlugin('/test-fixtures/weather-plugin');
    
    expect(result.isSuccess()).toBe(true);
    expect(result.value.name).toBe('weather');
    expect(result.value.version).toBe('1.0.0');
    expect(result.value.tools).toHaveLength(2);
    expect(result.value.tools[0].name).toBe('get_weather');
});
```

### Testing Strategy (Functional Core, Imperative Shell)

**For each task, identify:**

1. **Functional Core** (pure logic):
   - Decision-making functions
   - Data transformations
   - Validation logic
   - Business rules
   
   **→ Test with traditional unit tests (100% coverage goal)**

2. **Imperative Shell** (I/O):
   - File system operations
   - Network calls
   - Database queries
   - LLM calls
   
   **→ Test with mocked dependencies (integration tests)**

### Test Plan Template

Create a test plan document covering:

```markdown
## Test Plan: [Feature Name]

### Functional Core Tests

**File:** `tests/unit/[slice]/[component].test.ts`

1. **Test: [Description]**
   - Input: [Specific input values]
   - Expected output: [Exact expected result]
   - Validates: [What business rule/requirement]

2. **Test: [Description]**
   ...

### Integration Tests

**File:** `tests/integration/[slice]/[component].test.ts`

1. **Test: [Description]**
   - Mocked dependencies: [List what's mocked]
   - Setup: [Mock configuration]
   - Expected behavior: [What should happen]
   - Validates: [What integration point]

### Test Fixtures Required

- [ ] Fixture 1: [Description and location]
- [ ] Fixture 2: [Description and location]

### Edge Cases to Cover

- [ ] Empty input
- [ ] Invalid input
- [ ] Missing dependencies
- [ ] Error conditions
- [ ] Platform-specific behavior (if applicable)
```

### Validation Checklist

Before proceeding to implementation:

- [ ] Every test has **specific, verifiable assertions**
- [ ] No tests with only `.toBeDefined()` or `.toBeTruthy()`
- [ ] Each test validates a **concrete requirement**
- [ ] Edge cases and error conditions are covered
- [ ] Test fixtures are realistic and complete
- [ ] Mock strategy is clear (what's mocked, what's real)

---

## Step 3: Implementation (1-2 hours)

### Architecture Principles

**1. Dependency Inversion Principle (DIP)**

```typescript
// ✅ Define interface first (in domain/)
export interface IPluginRepository {
    loadByPath(path: string): Promise<Result<Plugin, Error>>;
}

// ✅ Implement concrete class (in infrastructure/)
export class FileSystemPluginRepository implements IPluginRepository {
    async loadByPath(path: string): Promise<Result<Plugin, Error>> {
        // Implementation...
    }
}

// ✅ Inject via constructor
export class LoadPluginHandler {
    constructor(private readonly repository: IPluginRepository) {}
}
```

**2. Vertical Slice Structure**

```
src/[slice]/
├── domain/
│   ├── entities/        # Business objects
│   ├── repositories/    # Interface definitions
│   └── services/        # Domain services (interfaces)
├── application/
│   ├── commands/        # Write operations (handlers)
│   └── queries/         # Read operations (handlers)
├── infrastructure/
│   └── [concrete implementations]
└── index.ts             # Public API exports
```

**3. Result Type for Error Handling**

```typescript
// ✅ Return Result<T, E> for expected errors
async loadPlugin(path: string): Promise<Result<Plugin, Error>> {
    if (!await fileExists(path)) {
        return Result.fail(new Error('Plugin not found'));
    }
    
    const plugin = await loadFromDisk(path);
    return Result.ok(plugin);
}

// ✅ Pattern matching
result.match(
    (plugin) => console.log(`Loaded ${plugin.name}`),
    (error) => console.error(`Failed: ${error.message}`)
);
```

### Implementation Checklist

- [ ] **Interfaces defined first** (domain layer)
- [ ] **Pure functions extracted** (functional core)
- [ ] **I/O in thin shell** (imperative shell)
- [ ] **Result type for error handling** (no exceptions for expected errors)
- [ ] **TypeScript strict mode** (no `any` types)
- [ ] **Cross-platform compatibility** (use PlatformPaths for file paths)
- [ ] **Logging and tracing** (use ILogger, ITracer)
- [ ] **Comments for complex logic** (but code should be self-documenting)

### Code Quality Standards

**Naming:**
- Interfaces: `IServiceName` (e.g., `IPluginRepository`)
- Classes: `PascalCase` (e.g., `FileSystemPluginRepository`)
- Functions: `camelCase` (e.g., `loadPlugin`)
- Constants: `SCREAMING_SNAKE_CASE` (e.g., `MAX_RETRIES`)

**File organization:**
- One class per file
- File name matches class name (e.g., `PluginRepository.ts`)
- Export public API only via `index.ts`

**Error handling:**
- Use Result<T, E> for expected errors
- Throw exceptions only for programming errors
- Provide helpful error messages

---

## Step 4: Validation (30-45 minutes)

### 🚨 MANDATORY BUILD AND TEST VERIFICATION 🚨

**BEFORE PROCEEDING TO COMMIT, YOU MUST VERIFY:**

**1. BUILD SUCCEEDS:**
```bash
npm run build
```

**REQUIRED:**
- ✅ Build completes with ZERO errors
- ✅ All TypeScript compilation succeeds
- ✅ Output in `dist/` directory is complete

**❌ IF BUILD FAILS:**
- DO NOT COMMIT
- FIX ALL COMPILATION ERRORS
- RE-RUN BUILD UNTIL IT SUCCEEDS

---

**2. ALL TESTS PASS:**
```bash
npm test
```

**REQUIRED:**
- ✅ 100% of tests pass (0 failures)
- ✅ No skipped tests (unless explicitly documented as blocked)
- ✅ Test execution completes without hangs

**❌ IF TESTS FAIL:**
- DO NOT COMMIT
- FIX ALL FAILING TESTS
- RE-RUN UNTIL ALL TESTS PASS

---

**3. TYPE CHECKING (if not covered by build):**
```bash
npm run type-check
```

**REQUIRED:**
- ✅ No TypeScript errors
- ✅ No `any` types (strict mode)

---

**4. LINTING:**
```bash
npm run lint
```

**REQUIRED:**
- ✅ No ESLint errors
- ✅ Module boundary rules enforced

---

### Detailed Test Verification

**After full test suite passes, verify your specific changes:**

**1. Unit tests (functional core):**
```bash
npm test -- tests/unit/[slice]/[component].test.ts
```

**Expected:**
- ✅ All tests pass
- ✅ Coverage > 90% for functional core
- ✅ Fast execution (< 5 seconds)

**2. Integration tests (imperative shell):**
```bash
npm test -- tests/integration/[slice]/[component].test.ts
```

**Expected:**
- ✅ All tests pass
- ✅ Mocks behave correctly
- ✅ Error paths tested

### Manual Validation

**Test the feature manually:**

1. **Build the project:**
   ```bash
   npm run build
   ```

2. **Run the feature:**
   - If CLI: `node dist/cli.js [command]`
   - If API: Create a test script that exercises the API

3. **Verify behavior:**
   - [ ] Feature works as expected
   - [ ] Error messages are helpful
   - [ ] Logging output is appropriate
   - [ ] Tracing data is captured (check traces.jsonl)

### Cross-Platform Validation (if applicable)

If the feature has platform-specific code:

- [ ] Test on Windows (or WSL)
- [ ] Test on Linux
- [ ] Path handling is correct on both
- [ ] Process management works on both

### Validation Checklist

- [ ] All automated tests pass
- [ ] Manual testing confirms feature works
- [ ] Error cases produce helpful messages
- [ ] No console warnings or errors
- [ ] Performance is acceptable (no obvious bottlenecks)
- [ ] Memory leaks checked (for long-running operations)
- [ ] Cross-platform tested (if applicable)

---

## Step 5: Documentation (15-30 minutes)

### Code Documentation

**1. Public API documentation:**

```typescript
/**
 * Loads a plugin from the filesystem by path.
 * 
 * @param path - Absolute path to the plugin directory
 * @returns Result containing the loaded Plugin or an Error
 * 
 * @example
 * ```typescript
 * const result = await repository.loadByPath('/plugins/weather');
 * if (result.isSuccess()) {
 *   console.log(`Loaded ${result.value.name}`);
 * }
 * ```
 */
async loadByPath(path: string): Promise<Result<Plugin, Error>>;
```

**2. Complex logic comments:**

```typescript
// Normalize plugin path to handle both absolute and relative paths.
// On Windows, also handle drive letter case sensitivity.
const normalizedPath = PlatformPaths.normalize(pluginPath);
```

### Project Documentation

**Update relevant docs:**

1. **README.md** (if public API changed):
   - Add usage example
   - Update feature list

2. **ARCHITECTURE.md** (if new component):
   - Document new slice or component
   - Update dependency diagram

3. **CHANGELOG.md**:
   - Add entry for new feature/fix

4. **docs/specs/** (if implementation differs from spec):
   - Document deviations with rationale
   - Update spec to reflect reality

### Documentation Checklist

- [ ] All public APIs have JSDoc comments
- [ ] Complex logic has inline comments
- [ ] README updated (if needed)
- [ ] CHANGELOG updated
- [ ] Architecture docs updated (if new component)
- [ ] No outdated comments (remove stale TODOs)

---

## Step 6: Commit (5-10 minutes)

### Commit Message Format

```
[Slice] Short description (50 chars max)

Longer explanation of what changed and why (optional, wrap at 72 chars).

- Bullet point 1
- Bullet point 2

Closes: PBI-X.Y
Task: Task-X.Y.Z
```

**Example:**
```
[plugins] Add filesystem plugin repository

Implements FileSystemPluginRepository with support for loading plugins
from disk. Validates skill.json manifest and loads tool definitions.

- Added IPluginRepository interface
- Implemented FileSystemPluginRepository
- Added validation for plugin manifest schema
- Added comprehensive unit and integration tests

Closes: PBI-1.2
Task: Task-1.2.1, Task-1.2.2
```

### 🚨 MANDATORY Pre-Commit Checklist 🚨

**DO NOT COMMIT UNLESS ALL OF THESE PASS:**

- [ ] ✅ **Build succeeds:** `npm run build` completes with ZERO errors
- [ ] ✅ **All tests pass:** `npm test` shows 100% passing (0 failures, 0 hangs)
- [ ] ✅ **Type checking passes:** `npm run type-check` shows ZERO errors
- [ ] ✅ **Linting passes:** `npm run lint` shows ZERO errors
- [ ] ✅ **Documentation is updated**
- [ ] ✅ **Commit message follows format**
- [ ] ✅ **Only relevant files are staged** (no unrelated changes)

**IF ANY ITEM FAILS:**
- ❌ DO NOT COMMIT
- ❌ FIX THE ISSUE
- ❌ RE-RUN ALL CHECKS
- ❌ REPEAT UNTIL ALL PASS

**NO EXCEPTIONS. NO PARTIAL COMMITS. NO "I'll FIX IT LATER."**

### Commit and Push

```bash
# Stage files
git add [files]

# Review what's staged
git status
git diff --staged

# Commit
git commit -m "[Commit message]"

# Push
git push origin [branch]
```

---

## Step 7: Handoff (5 minutes)

### Create Handoff Summary

**Document what you completed:**

```markdown
## Implementation Summary: [Feature Name]

### Tasks Completed
- [x] Task-X.Y.1: [Description]
- [x] Task-X.Y.2: [Description]
- [x] Task-X.Y.3: [Description]

### Files Changed
- src/[slice]/domain/[file].ts (created)
- src/[slice]/infrastructure/[file].ts (created)
- tests/unit/[slice]/[file].test.ts (created)
- tests/integration/[slice]/[file].test.ts (created)

### Test Results
- Unit tests: 15/15 passing (100% coverage)
- Integration tests: 5/5 passing
- Manual validation: ✅ Passed

### Known Issues / Follow-ups
- None (or list any issues)

### Next Steps
- Ready for: Task-X.Y.4 (or next PBI)
```

### Handoff Checklist

- [ ] Summary document created
- [ ] Test results documented
- [ ] Known issues listed (if any)
- [ ] Next steps identified
- [ ] Code pushed to repository
- [ ] CI/CD pipeline passes (if set up)

---

## Common Pitfalls to Avoid

### ❌ Bad Practices

1. **Fake tests:**
   ```typescript
   expect(result).toBeTruthy(); // ❌ What does this validate?
   ```

2. **Testing implementation details:**
   ```typescript
   expect(repo['internalCache']).toHaveLength(1); // ❌ Private implementation
   ```

3. **Tight coupling:**
   ```typescript
   const repo = new FileSystemPluginRepository(); // ❌ Depends on concrete class
   ```

4. **Swallowing errors:**
   ```typescript
   try {
       await loadPlugin(path);
   } catch (e) {
       // ❌ Silent failure
   }
   ```

5. **Skipping documentation:**
   ```typescript
   // ❌ No explanation of complex logic
   const result = data.reduce((acc, x) => [...acc, ...x.map(y => y.z)], []);
   ```

### ✅ Good Practices

1. **Real assertions:**
   ```typescript
   expect(plugin.name).toBe('weather'); // ✅ Validates specific requirement
   ```

2. **Testing public API:**
   ```typescript
   expect(await repo.loadByPath('/path')).toMatchObject({ name: 'weather' });
   ```

3. **Loose coupling:**
   ```typescript
   constructor(private readonly repo: IPluginRepository) {} // ✅ Depends on interface
   ```

4. **Explicit error handling:**
   ```typescript
   const result = await loadPlugin(path);
   if (result.isFailure()) {
       return Result.fail(result.error); // ✅ Propagate with context
   }
   ```

5. **Document intent:**
   ```typescript
   // Flatten nested arrays and extract z property from each item
   const result = data.reduce((acc, x) => [...acc, ...x.map(y => y.z)], []);
   ```

---

## Quality Gates

### 🚨 MANDATORY: Before ANY Commit

**ZERO TOLERANCE POLICY:**

1. **`npm run build`** → Must complete with ZERO errors
2. **`npm test`** → Must show 100% passing (0 failures, 0 hangs)
3. **`npm run type-check`** → Must show ZERO TypeScript errors
4. **`npm run lint`** → Must show ZERO ESLint errors

**IF ANY FAIL:** Stop. Fix. Re-run. Repeat until all pass.

**NO EXCEPTIONS:**
- ❌ No "I'll fix it in the next commit"
- ❌ No "The tests were already broken"
- ❌ No "It's just a small error"
- ❌ No "It works on my machine"

### Before Starting Next Task

Ensure all quality gates are met:

- [ ] **Tests:** 100% passing, >90% coverage for functional core
- [ ] **Types:** No TypeScript errors, no `any` types
- [ ] **Lint:** No ESLint errors or warnings
- [ ] **Build:** Clean build with no errors
- [ ] **Validation:** Manual testing confirms feature works
- [ ] **Documentation:** All docs updated
- [ ] **Commit:** Pushed with clear commit message
- [ ] **Handoff:** Summary document created

**If any gate fails, fix it before proceeding.**

---

## Time Management

**Typical timeline for 2-3 tasks:**

- Context gathering: 15-30 min
- Testing plan: 30-45 min
- Implementation: 1-2 hours
- Validation: 30-45 min
- Documentation: 15-30 min
- Commit: 5-10 min
- Handoff: 5 min

**Total: 2-4 hours**

**If you exceed 4 hours:**
- Stop and reassess
- Break tasks into smaller pieces
- Ask for guidance

---

## Summary

The inner loop ensures:
- ✅ **Quality:** Real tests, real validation
- ✅ **Consistency:** Follows architecture patterns
- ✅ **Completeness:** Documentation and handoff
- ✅ **Efficiency:** Focused work in manageable chunks

**Follow this loop for every implementation cycle. No shortcuts.**

---

**Remember:** You're building a production system. Quality > speed. Do it right the first time.
