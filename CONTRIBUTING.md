# Contributing to OpenClaw Lite

Thank you for considering contributing to OpenClaw Lite! This document provides guidelines and instructions for contributing to the project.

---

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [Development Workflow](#development-workflow)
- [Quality Gates](#quality-gates)
- [Architecture Principles](#architecture-principles)
- [Code Style](#code-style)
- [Testing Guidelines](#testing-guidelines)
- [Commit Guidelines](#commit-guidelines)
- [Pull Request Process](#pull-request-process)
- [Documentation](#documentation)

---

## Code of Conduct

This project adheres to a code of conduct. By participating, you are expected to uphold this code:

- Be respectful and inclusive
- Welcome newcomers
- Focus on constructive feedback
- Assume positive intent

---

## Getting Started

### Prerequisites

- Node.js 18+ (tested with Node 22)
- npm 9+
- Git
- TypeScript knowledge
- Familiarity with clean architecture principles

### Initial Setup

```bash
# Clone the repository
git clone https://github.com/your-org/openclaw-lite.git
cd openclaw-lite

# Install dependencies
npm install

# Build the project
npm run build

# Run tests to verify setup
npm test

# Run quality gates
npm run type-check
npm run lint
```

### Read the Documentation

Before contributing, please read:

1. **[Implementation Inner Loop](docs/specs/IMPLEMENTATION_INNER_LOOP.md)** - Step-by-step development workflow
2. **[Code Architecture Guide](docs/specs/CODE_ARCHITECTURE_GUIDE.md)** - System design and patterns
3. **[Testing Strategy](docs/specs/TESTING_STRATEGY_FCIS.md)** - Testing approach (FCIS pattern)
4. **[Phase 0 Summary](docs/PHASE_0_SUMMARY.md)** - Current project state

---

## Development Workflow

OpenClaw Lite follows the **Implementation Inner Loop**:

### 1. Context Gathering

- Read relevant specifications
- Review existing code in the area
- Understand dependencies and integration points
- Check for related tests

### 2. Planning

- Break down work into testable units
- Write test plan (what will be tested, how)
- Identify edge cases
- Plan for error handling

### 3. Test-First Development

- Write tests FIRST (red phase)
- Write minimal code to pass tests (green phase)
- Refactor for clarity and performance (refactor phase)

### 4. Implementation

- Follow architecture patterns (Vertical Slices, DIP, FCIS)
- Use Result<T, E> for error handling
- Add tracing and logging
- Document with JSDoc

### 5. Validation

- Run all quality gates (see below)
- Verify tests are meaningful (real assertions, not shallow)
- Check test coverage (>80% for functional core)

### 6. Documentation

- Update relevant docs
- Add JSDoc to public APIs
- Create handoff document for PBIs

### 7. Commit

- Write clear commit message (conventional commits format)
- One logical change per commit
- Reference issue/PBI in commit message

---

## Quality Gates (MANDATORY)

All quality gates must pass before opening a pull request:

```bash
# 1. Build (zero errors)
npm run build

# 2. Tests (100% passing)
npm test

# 3. Type check (zero errors)
npm run type-check

# 4. Lint (zero errors)
npm run lint

# 5. Format (code formatted)
npm run format
```

**No exceptions.** If a quality gate fails, fix it before pushing.

---

## Architecture Principles

### Vertical Slice Architecture

Organize code by feature, not technical layer:

```
✅ Good (Vertical Slice)
src/plugins/
  ├── domain/
  ├── application/
  └── infrastructure/

❌ Bad (Horizontal Layer)
src/
  ├── controllers/
  ├── services/
  └── repositories/
```

**Benefits:**
- All related code in one place
- Easy to extract features
- Clear boundaries

### Dependency Inversion Principle (DIP)

Depend on abstractions, not implementations:

```typescript
// ✅ Good - Depend on ILogger interface
class PluginOrchestrator {
  constructor(private readonly logger: ILogger) {}
}

// ❌ Bad - Depend on ConsoleLogger implementation
class PluginOrchestrator {
  constructor(private readonly logger: ConsoleLogger) {}
}
```

**Benefits:**
- Testable (mock interfaces)
- Flexible (swap implementations)
- Loosely coupled

### Result Type Pattern

Use `Result<T, E>` for expected errors:

```typescript
// ✅ Good - Explicit error handling
async loadPlugin(id: PluginId): Promise<Result<Plugin, PluginError>> {
  // ...
}

// ❌ Bad - Exceptions for expected errors
async loadPlugin(id: PluginId): Promise<Plugin> {
  throw new Error('Plugin not found'); // Don't do this
}
```

**Benefits:**
- Explicit error handling
- Type-safe errors
- No silent failures

### Functional Core, Imperative Shell (FCIS)

Separate pure logic from I/O:

```typescript
// ✅ Functional Core (pure, no I/O)
export function validatePluginManifest(manifest: unknown): Result<PluginManifest, ValidationError> {
  // Pure validation logic
}

// ✅ Imperative Shell (I/O)
export class FileSystemPluginRepository {
  async get(id: PluginId): Promise<Result<Plugin, PluginError>> {
    const content = await fs.readFile(path); // I/O
    return validatePluginManifest(content);  // Pure logic
  }
}
```

**Benefits:**
- Testable without mocks (functional core)
- Clear separation of concerns
- Easy to reason about

---

## Code Style

### TypeScript

- **Strict mode:** Enabled (no `any` without justification)
- **Explicit types:** All function parameters and return types typed
- **No magic numbers/strings:** Use constants
- **Prefer `const`:** Only use `let` when necessary

### Naming Conventions

- **Interfaces:** Prefix with `I` (e.g., `ILogger`, `IPluginRepository`)
- **Classes:** PascalCase (e.g., `PluginOrchestrator`, `ConsoleLogger`)
- **Functions/Methods:** camelCase (e.g., `loadPlugin`, `validateManifest`)
- **Constants:** UPPER_SNAKE_CASE (e.g., `MAX_RETRIES`, `DEFAULT_TIMEOUT`)
- **Files:** Match class name (e.g., `PluginOrchestrator.ts`)

### JSDoc Documentation

All public APIs must have JSDoc:

```typescript
/**
 * Load a plugin by ID
 * 
 * @param pluginId - The unique plugin identifier
 * @returns Result containing Plugin on success, PluginError on failure
 * @example
 * ```typescript
 * const result = await orchestrator.loadPlugin(pluginId);
 * if (result.isSuccess()) {
 *   console.log('Plugin loaded:', result.getValue());
 * }
 * ```
 */
async loadPlugin(pluginId: PluginId): Promise<Result<Plugin, PluginError>> {
  // ...
}
```

**Required:**
- Description of purpose
- `@param` tags with types and descriptions
- `@returns` tag with type and description
- `@example` with usage (for complex APIs)

**Optional:**
- `@throws` if applicable (rare - use Result<T, E> instead)
- `@deprecated` if deprecating
- `@see` for related methods

---

## Testing Guidelines

### Testing Philosophy

**Test behavior, not implementation.**

```typescript
// ✅ Good - Test behavior
it('should load plugin successfully', async () => {
  const result = await orchestrator.loadPlugin(pluginId);
  expect(result.isSuccess()).toBe(true);
  expect(result.getValue().id.value).toBe('test-plugin');
});

// ❌ Bad - Test implementation
it('should call repository.get', async () => {
  await orchestrator.loadPlugin(pluginId);
  expect(mockRepository.get).toHaveBeenCalled(); // Too implementation-focused
});
```

### Test Types

1. **Unit Tests** (Functional Core)
   - Test pure functions without mocks
   - Fast (<10ms per test)
   - High coverage (>90%)

2. **Integration Tests** (Imperative Shell)
   - Test I/O with mocked dependencies
   - Moderate speed (<100ms per test)
   - Good coverage (>80%)

3. **End-to-End Tests** (Full Workflows)
   - Test complete scenarios
   - Slower (1-5s per test)
   - Focus on critical paths

### Real Assertions

**Always use specific assertions:**

```typescript
// ✅ Good - Specific assertions
expect(result.isSuccess()).toBe(true);
expect(result.getValue().id.value).toBe('test-plugin');
expect(result.getValue().version.value).toBe('1.0.0');

// ❌ Bad - Shallow assertions
expect(result).toBeDefined(); // Not specific enough
expect(result.getValue()).toBeTruthy(); // Too vague
```

### Test Coverage Requirements

| Area | Line Coverage | Branch Coverage |
|------|---------------|-----------------|
| **Functional Core** | >80% | >75% |
| **Imperative Shell** | >75% | >70% |
| **Overall** | >70% | >65% |

Check coverage:
```bash
npm run test:coverage
```

---

## Commit Guidelines

### Conventional Commits

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <subject>

<body>

<footer>
```

**Types:**
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `test`: Test changes
- `refactor`: Code refactoring (no behavior change)
- `chore`: Build, dependencies, tooling
- `perf`: Performance improvements

**Examples:**

```
feat(plugins): add plugin hot reload support

Implement file watcher to detect plugin changes and reload automatically
without requiring full system restart.

Closes #42
```

```
fix(agent): prevent infinite tool calling loops

Add loop protection (max 5 iterations) to prevent agents from calling
tools infinitely when tool results don't satisfy agent expectations.

Closes #56
```

```
test(tools): add integration tests for ToolInvoker

Add 20 integration tests covering:
- Successful tool invocation
- Parameter validation errors
- Tool execution errors
- Concurrent tool calls
```

### Commit Hygiene

- **One logical change per commit**
- **Clear, descriptive messages**
- **Reference issues/PBIs**
- **No "WIP" or "fix" commits in main branch** (squash before merging)

---

## Pull Request Process

### Before Opening PR

1. ✅ All quality gates pass
2. ✅ Tests added and passing
3. ✅ Documentation updated
4. ✅ Handoff document created (for PBIs)
5. ✅ Code reviewed locally

### PR Title

Use conventional commits format:

```
feat(plugins): add plugin hot reload support
fix(agent): prevent infinite tool calling loops
docs(readme): update installation instructions
```

### PR Description Template

```markdown
## Description
Brief description of changes.

## Type of Change
- [ ] Bug fix
- [ ] New feature
- [ ] Breaking change
- [ ] Documentation update

## Testing
- Describe testing performed
- List test files added/modified
- Current coverage: XX%

## Quality Gates
- [x] Build passes
- [x] Tests pass (100%)
- [x] Type check passes
- [x] Lint passes

## Documentation
- [ ] JSDoc updated
- [ ] README updated
- [ ] Architecture docs updated
- [ ] Handoff document created

## Related Issues
Closes #XX
```

### PR Review Process

1. **Automated Checks** - CI runs quality gates
2. **Code Review** - At least one approval required
3. **Testing Review** - Verify tests are meaningful
4. **Documentation Review** - Ensure docs are complete
5. **Merge** - Squash merge preferred

### Review Criteria

Reviewers will check:
- ✅ Quality gates pass
- ✅ Tests are meaningful (not shallow)
- ✅ Code follows architecture principles
- ✅ Documentation is complete
- ✅ No unnecessary complexity
- ✅ Error handling is proper (Result<T, E>)

---

## Documentation

### What to Document

- **Public APIs** - JSDoc on all exports
- **Architecture decisions** - Why, not just what
- **Complex logic** - Explain non-obvious code
- **Integration points** - How slices communicate
- **Error scenarios** - What can fail, how handled

### Where to Document

- **Code** - JSDoc for APIs, inline comments for complex logic
- **Specs** - High-level design (docs/specs/)
- **Handoffs** - PBI completion summaries (docs/implementation/)
- **README** - User-facing documentation
- **Architecture docs** - System design (docs/ARCHITECTURE.md)

### Documentation Standards

- **Clear and concise** - No jargon without explanation
- **Examples included** - Show don't tell
- **Up-to-date** - Update with code changes
- **Consistent format** - Follow existing patterns

---

## Getting Help

- **Questions?** Open a [GitHub Discussion](https://github.com/your-org/openclaw-lite/discussions)
- **Bug found?** Open a [GitHub Issue](https://github.com/your-org/openclaw-lite/issues)
- **Stuck?** Ask in the discussion thread
- **Documentation unclear?** Submit a PR to improve it

---

## Recognition

Contributors will be acknowledged in:
- CHANGELOG.md (per release)
- README.md (major contributors)
- GitHub contributors graph

---

Thank you for contributing to OpenClaw Lite! 🚀
