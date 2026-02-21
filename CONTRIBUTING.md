# Contributing to OpenClaw Lite

Thank you for your interest in contributing to OpenClaw Lite! This document provides guidelines and information for contributors.

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [Development Workflow](#development-workflow)
- [Code Standards](#code-standards)
- [Testing Requirements](#testing-requirements)
- [Pull Request Process](#pull-request-process)
- [Commit Message Guidelines](#commit-message-guidelines)
- [Documentation](#documentation)

---

## Code of Conduct

We are committed to providing a welcoming and inclusive environment. Please:
- Be respectful and considerate
- Welcome newcomers and help them learn
- Focus on constructive feedback
- Assume good intentions

---

## Getting Started

### Prerequisites

- **Node.js** 18+ (tested with Node 22)
- **npm** 9+
- **Git** 2.x+
- **VS Code** (recommended) with TypeScript/ESLint extensions

### Setup

1. **Fork** the repository on GitHub
2. **Clone** your fork:
   ```bash
   git clone https://github.com/YOUR_USERNAME/openclaw-lite.git
   cd openclaw-lite
   ```

3. **Install dependencies**:
   ```bash
   npm install
   ```

4. **Verify setup**:
   ```bash
   npm run build
   npm test
   ```

   All tests should pass ✅

5. **Create a branch**:
   ```bash
   git checkout -b feature/your-feature-name
   ```

---

## Development Workflow

### 1. Read the Documentation

Before starting, review:
- [Architecture Guide](docs/specs/CODE_ARCHITECTURE_GUIDE.md)
- [Testing Strategy](docs/specs/TESTING_STRATEGY_FCIS.md)
- [Implementation Inner Loop](docs/specs/IMPLEMENTATION_INNER_LOOP.md)
- [Error Code Conventions](docs/specs/ERROR_CODE_CONVENTIONS.md)
- [Logging Guidelines](docs/LOGGING_GUIDELINES.md)

### 2. Plan Your Change

- **Check existing issues/PRs** to avoid duplication
- **Open an issue** for discussion (for major changes)
- **Understand the architecture** before coding
- **Write tests first** (TDD approach recommended)

### 3. Implementation Loop

Follow the [Implementation Inner Loop](docs/specs/IMPLEMENTATION_INNER_LOOP.md):

1. **Write tests** (red phase)
2. **Implement** minimal code to pass (green phase)
3. **Refactor** for clarity (refactor phase)
4. **Run quality gates** (see below)
5. **Commit** with descriptive message

### 4. Quality Gates (MANDATORY)

**All quality gates must pass before committing:**

```bash
# Build (zero TypeScript errors)
npm run build

# Tests (100% passing)
npm test

# Type check (zero errors)
npm run type-check

# Lint (zero errors)
npm run lint
```

**Fix issues:**
```bash
# Auto-fix lint issues
npm run lint:fix

# Format code
npm run format
```

### 5. Commit and Push

```bash
git add .
git commit -m "feat: Add your feature description"
git push origin feature/your-feature-name
```

---

## Code Standards

### Architecture Principles

1. **Vertical Slice Architecture**  
   Organize by feature, not technical layer. See [ADR 001](docs/architecture/adr/001-vertical-slice-architecture.md).

2. **Dependency Inversion**  
   Depend on interfaces, not concrete classes. See [ADR 004](docs/architecture/adr/004-tsyringe-di.md).

3. **Functional Core, Imperative Shell**  
   Pure logic in domain, I/O in infrastructure. See [Testing Strategy](docs/specs/TESTING_STRATEGY_FCIS.md).

4. **Result Type Pattern**  
   Use `Result<T, E>` for explicit error handling. Never throw for expected errors.

### Code Style

- **TypeScript strict mode** required
- **No `any` types** (use `unknown` with type guards)
- **Prefer immutability** (readonly, const)
- **Pure functions** where possible
- **Small, focused functions** (<50 lines)

#### Good Examples

```typescript
// ✅ Good: Pure function, explicit types
export function calculateTotal(items: Item[]): number {
  return items.reduce((sum, item) => sum + item.price, 0);
}

// ✅ Good: Result type for errors
export async function loadPlugin(path: string): Promise<Result<Plugin, Error>> {
  try {
    const manifest = await readManifest(path);
    return Result.ok(Plugin.create(manifest));
  } catch (error) {
    return Result.fail(new PluginError('PLUGIN_LOAD_FAILED', error.message));
  }
}

// ✅ Good: Dependency injection
export class PluginOrchestrator {
  constructor(
    private readonly repository: IPluginRepository,
    private readonly logger: ILogger
  ) {}
}
```

#### Bad Examples

```typescript
// ❌ Bad: Using 'any'
function processData(data: any) {
  return data.map(x => x.value); // Unsafe!
}

// ❌ Bad: Throwing for expected errors
function loadPlugin(path: string): Plugin {
  if (!fs.existsSync(path)) {
    throw new Error('Not found'); // Use Result instead
  }
  // ...
}

// ❌ Bad: Hard-coded dependencies
class PluginOrchestrator {
  private repository = new FileSystemPluginRepository(); // Tightly coupled
}
```

### Naming Conventions

- **Classes/Interfaces:** PascalCase (`PluginOrchestrator`, `ILogger`)
- **Functions/Variables:** camelCase (`loadPlugin`, `pluginId`)
- **Constants:** UPPER_SNAKE_CASE (`MAX_RETRIES`, `DEFAULT_TIMEOUT`)
- **Files:** kebab-case (`plugin-orchestrator.ts`, `load-plugin-handler.ts`)

### Error Handling

Follow [Error Code Conventions](docs/specs/ERROR_CODE_CONVENTIONS.md):

```typescript
// ✅ Good: Semantic error codes
new PluginError('PLUGIN_LOAD_FAILED', 'Failed to load plugin', { path });
new ValidationError('INVALID_MANIFEST', 'Missing required field: name');
```

### Logging

Follow [Logging Guidelines](docs/LOGGING_GUIDELINES.md):

```typescript
// ✅ Good: Structured logging with context
logger.info('Plugin loaded successfully', {
  pluginId: plugin.id.value,
  name: plugin.name,
  version: plugin.version
});

// ❌ Bad: Unstructured logging
logger.info(`Loaded plugin ${plugin.name}`); // Hard to parse
```

---

## Testing Requirements

### Test Coverage

- **Unit tests:** Required for all functional core logic
- **Integration tests:** Required for imperative shell
- **E2E tests:** Required for critical user workflows

### Test Standards

1. **Test behavior, not implementation**
   ```typescript
   // ✅ Good
   it('should return validation error for invalid semver', ...)
   
   // ❌ Bad
   it('should call validateSemver with version string', ...)
   ```

2. **Real assertions**
   ```typescript
   // ✅ Good
   expect(result.isFailure()).toBe(true);
   expect(result.getError().code).toBe('INVALID_VERSION');
   
   // ❌ Bad
   expect(result).toBeDefined(); // Weak assertion
   ```

3. **No mocks in functional core**
   ```typescript
   // ✅ Good: Pure function, no mocks
   describe('PluginVersion.parse', () => {
     it('should parse valid semver', () => {
       const result = PluginVersion.parse('1.2.3');
       expect(result.isSuccess()).toBe(true);
     });
   });
   ```

4. **Mocks for imperative shell**
   ```typescript
   // ✅ Good: Mock I/O dependencies
   describe('FileSystemPluginRepository', () => {
     it('should load plugin from filesystem', async () => {
       const mockFs = { readFile: vi.fn().mockResolvedValue('...') };
       const repository = new FileSystemPluginRepository(mockFs, ...);
       // ...
     });
   });
   ```

### Running Tests

```bash
# All tests
npm test

# Unit tests only
npm run test:unit

# Integration tests only
npm run test:integration

# Watch mode (auto-rerun)
npm run test:watch

# Coverage report
npm run test:coverage
```

### Test Quality Gates

- **100% pass rate** required
- **Zero flaky tests** allowed
- **Coverage:** Aim for 85%+ on functional core

---

## Pull Request Process

### Before Opening PR

1. ✅ **All quality gates pass** (build, test, lint, type-check)
2. ✅ **Tests added** for new functionality
3. ✅ **Documentation updated** (README, JSDoc, ADRs if needed)
4. ✅ **Commits follow conventions** (see below)
5. ✅ **Branch is up-to-date** with main

### PR Template

When opening a PR, include:

```markdown
## Description
Brief description of changes

## Type of Change
- [ ] Bug fix (non-breaking)
- [ ] New feature (non-breaking)
- [ ] Breaking change
- [ ] Documentation update

## Related Issues
Closes #123

## Testing
- [ ] Unit tests added/updated
- [ ] Integration tests added/updated
- [ ] All tests passing

## Checklist
- [ ] Code follows style guidelines
- [ ] Self-review completed
- [ ] Documentation updated
- [ ] No new warnings
- [ ] All quality gates pass
```

### Review Process

1. **Automated checks** must pass (CI)
2. **At least one approval** from maintainer required
3. **Address feedback** in new commits (don't force-push during review)
4. **Squash commits** before merge (if requested)

### After Approval

- Maintainer will **squash and merge** with clean commit message
- Delete your feature branch after merge

---

## Commit Message Guidelines

We follow [Conventional Commits](https://www.conventionalcommits.org/):

### Format

```
<type>(<scope>): <subject>

<body>

<footer>
```

### Types

- **feat:** New feature
- **fix:** Bug fix
- **docs:** Documentation changes
- **refactor:** Code refactor (no behavior change)
- **test:** Test additions or fixes
- **chore:** Build/tooling changes

### Examples

```bash
# Feature
feat(plugins): Add hot-reload support for plugin changes

Implements file watching with chokidar. Plugins are automatically
reloaded when skill.json or SKILL.md changes.

Closes #42

# Bug fix
fix(mcp): Handle connection failures gracefully

Add retry logic for MCP server connections. Timeout increased to 5s.

# Documentation
docs: Update README with production readiness features

Add PBI-1.7 completion status, error handling section, and test metrics.

# Refactor
refactor(tools): Extract validation logic to pure function

Move schema validation out of ToolRegistry into separate validator.
No behavior change.
```

### Commit Message Rules

- **Subject line:** <50 characters, imperative mood
- **Body:** Wrap at 72 characters, explain *what* and *why*
- **Footer:** Reference issues (e.g., `Closes #123`)

---

## Documentation

### When to Update Docs

- **README:** For user-facing features
- **JSDoc:** For all public APIs
- **ADRs:** For architectural decisions
- **Implementation docs:** For PBI handoffs

### JSDoc Standards

```typescript
/**
 * Load a plugin from a filesystem path
 * 
 * Reads the plugin manifest, validates it, and creates a Plugin entity.
 * Does not load tools or start MCP servers.
 * 
 * @param path - Absolute path to plugin directory
 * @returns Result containing loaded Plugin or error
 * @throws Never - all errors returned as Result
 * 
 * @example
 * ```typescript
 * const result = await repository.loadByPath('/plugins/weather');
 * if (result.isSuccess()) {
 *   console.log(`Loaded: ${result.getValue().name}`);
 * }
 * ```
 */
async loadByPath(path: string): Promise<Result<Plugin, Error>> {
  // ...
}
```

### ADR Template

When making architectural decisions, document them:

```markdown
# ADR NNN: Title

## Status
Accepted | Proposed | Deprecated

## Context
What problem are we solving?

## Decision
What did we decide?

## Rationale
Why this decision?

## Alternatives Considered
What else did we consider?

## Consequences
What are the trade-offs?

## References
Links to related docs
```

---

## Need Help?

- **Questions:** Open a [Discussion](https://github.com/your-org/openclaw-lite/discussions)
- **Bugs:** Open an [Issue](https://github.com/your-org/openclaw-lite/issues)
- **Chat:** Join our Discord (link TBD)

---

## Recognition

Contributors are recognized in:
- [CONTRIBUTORS.md](CONTRIBUTORS.md) file
- Release notes
- Project README (for significant contributions)

---

Thank you for contributing to OpenClaw Lite! 🚀
