# OpenClaw Lite

A lightweight, production-ready AI agent platform built on GitHub Copilot SDK with clean architecture and comprehensive testing.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg)](https://www.typescriptlang.org/)
[![Tests](https://img.shields.io/badge/tests-2092%2B%20passing-brightgreen.svg)]()
[![Coverage](https://img.shields.io/badge/coverage-77%25%20lines-brightgreen.svg)]()
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Status:** ✅ **Phase 5 (Advanced Features) in progress** — Phases 0–4 complete

> 📖 **New here?** Read the **[User Guide](docs/USER_GUIDE.md)** for practical setup and usage instructions.

---

## Features

- 🤖 **AI Agent** - Conversational agent powered by GitHub Copilot SDK
- 🧩 **Skills (SDK)** - Auto-discover skills via `skillDirectories` (no custom plugin system)
- 🛠️ **Dynamic Tools** - Agents can invoke tools dynamically with JSON schema validation
- 🧠 **Semantic Memory** - DuckDB + local embeddings for long-term recall
  - `all-MiniLM-L6-v2` embeddings (runs locally, no API calls)
  - Semantic search (by meaning) with keyword fallback
  - Generational garbage collection (Gen 0/1/2)
  - Explicit save + automatic compaction
- 🤝 **Sub-Agents** - Spawn, fork, and coordinate parallel agents
  - Exact fork (KV cache hit) or summary fork (structured extraction)
  - Message broker, steering, progress reporting, shared state
- 🖥️ **Shell Execution** - `execFile`-based command execution with safety guard
  - Three-tier: allow (read-only) → block (destructive) → approve (user confirms)
  - LLM fallback for ambiguous commands
- 📝 **Instruction Files** - Load personality and context from workspace markdown files
- 🌐 **MCP Integration** - Connect to Model Context Protocol servers
  - stdio transport for local MCP servers
  - HTTP transport for remote MCP servers (Streamable HTTP/SSE)
  - Multi-server orchestration
  - Global tool registry with namespacing
  - See: [MCP Module README](src/mcp/README.md)
- 📊 **OpenTelemetry Tracing** - Full observability across all operations
  - MCP operations, platform services instrumented
  - Rich span attributes following semantic conventions
  - Milestone events for debugging
  - JSONL trace export for analysis
  - See: [Span Attributes Standards](docs/architecture/SPAN_ATTRIBUTES.md)
- 🏗️ **Clean Architecture** - Vertical Slice Architecture + Dependency Inversion
- 🧪 **Comprehensive Testing** - 2092+ tests, 77% line coverage
- ⚙️ **Configuration System** - Template expansion and environment variable support
- 🌍 **Cross-Platform** - Windows and Linux ready
- 📝 **Production Ready** - Comprehensive error codes, structured logging, full JSDoc

---

## Production Readiness

OpenClaw Lite is production-ready with comprehensive operational features:

### Error Handling & Logging
- ✅ **Standardized Error Codes** - 466-line error code catalog ([ERROR_CODES.md](docs/ERROR_CODES.md))
  - 100+ unique error codes across all modules
  - Consistent naming conventions (RESOURCE_ACTION_PROBLEM)
  - Context-aware error messages
  - Troubleshooting guidance for common errors

- ✅ **Structured Logging** - Production-grade logging ([LOGGING_GUIDELINES.md](docs/LOGGING_GUIDELINES.md))
  - Semantic log levels (DEBUG/INFO/WARN/ERROR)
  - Contextual fields for correlation
  - Performance-conscious (avoid expensive operations)
  - PII/sensitive data protection
  - 684-line comprehensive guide

### Code Quality
- ✅ **Comprehensive JSDoc** - All public APIs documented
  - Class-level documentation with examples
  - Method signatures with @param, @returns, @throws
  - Usage examples for complex APIs
  - Interface contracts clearly defined

- ✅ **Type Safety** - Full TypeScript strict mode
  - Minimal `any` types in production code
  - Exhaustive type checking
  - Result<T, E> for explicit error handling

### Testing & Quality Gates
- ✅ **2092+ Passing Tests** - High coverage
  - Unit tests for functional core
  - Integration tests for imperative shell
  - E2E tests for critical workflows

- ✅ **Quality Gates** - All checks required before commit
  ```bash
  npm run build      # Zero TypeScript errors
  npm test           # 100% passing
  npm run lint       # Zero lint errors
  npm run type-check # Zero type errors
  ```

### Observability
- ✅ **OpenTelemetry Tracing** - Full distributed tracing
  - Span attributes following semantic conventions
  - Milestone events for debugging
  - JSONL export for analysis
  - Configurable sampling (10% recommended for production)
  - Low overhead (<5% with 10% sampling)
  - See [TRACING.md](docs/architecture/TRACING.md) for configuration

- ✅ **Structured Logs** - JSON-formatted logs
  - Correlation IDs for request tracking
  - Performance metrics
  - Error context capture

### Architecture
- ✅ **Clean Architecture** - SOLID principles throughout
  - Dependency Inversion (all deps are interfaces)
  - Vertical Slice Architecture (feature-based)
  - Functional Core, Imperative Shell
  - See: [Architecture Decision Records](docs/architecture/adr/)

---

## Project Status

### PBI-1.7: Production Readiness & Polish ✅ COMPLETE

**Completion Date:** 2026-02-21  
**Highlights:**
- Standardized error codes (466 lines)
- Logging guidelines (684 lines)
- Comprehensive JSDoc coverage
- Updated documentation
- 1218 tests passing (100%)

### Phase 0: MVP ✅ COMPLETE

**Completion Date:** 2026-02-20  
**Highlights:**
- 12 PBIs completed
- Clean architecture with DIP throughout
- OpenTelemetry tracing operational
- Result type pattern for error handling

See [Phase 0 Summary](docs/PHASE_0_SUMMARY.md) for detailed overview.

---

## Quick Start

### Prerequisites

- Node.js 18+ (tested with Node 22)
- npm 9+

### Installation

```bash
# Clone repository
git clone https://github.com/your-org/openclaw-lite.git
cd openclaw-lite

# Install dependencies
npm install

# Build
npm run build

# Link globally (makes `openclaw-lite` available from any directory)
npm link

# Run tests
npm test
```

### Usage

```bash
# Navigate to your workspace (where SOUL.md, AGENTS.md etc. live)
cd ~/my-project

# Start the agent
openclaw-lite start

# Or without linking:
node /path/to/openclaw-lite/dist/cli.js start
```

All runtime data lives under `.claw/` in the current directory:

```
my-project/                ← your workspace (cwd)
├── .claw/                 ← openclaw-lite runtime root
│   ├── config/            ← configuration (config.json)
│   ├── data/              ← runtime data (memory.duckdb, scheduler/, tool-outputs/)
│   ├── sessions/          ← per-session traces & logs
│   ├── skills/            ← user-installed skills
│   ├── logs/              ← application logs
│   ├── traces/            ← OpenTelemetry traces
│   └── tmp/               ← cache & temporary files
├── SOUL.md                ← agent personality
├── AGENTS.md              ← agent instructions
├── USER.md                ← user context
├── TOOLS.md               ← tool configuration
└── ...
```

> **Tip:** Add `.claw/` to your `.gitignore`.

### Project Structure

```
openclaw-lite/
├── src/
│   ├── core/           # Shared abstractions (Result, Option, ILogger, ITracer, IEventBus)
│   ├── tracing/        # OpenTelemetry tracing
│   ├── agent/          # Agent session management
│   ├── tools/          # Tool registry & execution
│   ├── cli/            # Command-line interface
│   └── composition/    # DI container & composition root
├── tests/
│   ├── unit/           # Unit tests (functional core)
│   ├── integration/    # Integration tests (imperative shell)
│   └── e2e/            # End-to-end tests (planned)
├── docs/
│   ├── specs/          # System specifications
│   ├── plans/          # Implementation plans
│   └── implementation/ # PBI handoff documents
└── config/             # Configuration files
```

---

## Platform Support

OpenClaw Lite is built with cross-platform compatibility as a core design principle.

### Supported Platforms

| Platform | Status | Notes |
|----------|--------|-------|
| **Linux** | ✅ Full support | Primary development platform |
| **Windows** | ✅ Full support | Complete path handling, tested with `path.win32` |
| **macOS** | ✅ Full support | Standard macOS directories |

### Windows Support

OpenClaw Lite fully supports Windows with proper handling of:

- **Windows paths** - Absolute paths (`C:\Users\...`), UNC paths (`\\server\share\...`)
- **Mixed separators** - Handles both `/` and `\` in paths
- **Long paths** - Support for paths >260 chars with `\\?\` prefix
- **Environment variables** - `%APPDATA%`, `%LOCALAPPDATA%`, `%USERPROFILE%`
- **Drive letters** - Case-insensitive drive handling (`C:\` vs `c:\`)
- **Path separators** - Uses platform-specific separators automatically

#### Directory Layout

All runtime data is stored under `{cwd}/.claw/`:

| Directory | Path | Purpose |
|-----------|------|---------|
| Config | `.claw/` | Configuration files |
| Data | `.claw/` | Databases, runtime data |
| Sessions | `.claw/sessions/` | Per-session traces & logs |
| Skills | `.claw/skills/` | User-installed skills |
| Logs | `.claw/logs/` | Application logs |
| Traces | `.claw/traces/` | OpenTelemetry traces |
| Temp | `.claw/tmp/` | Cache & temporary files |

No XDG directories, no `%APPDATA%` — everything in one place, portable across platforms.

---

## Architecture

OpenClaw Lite follows **Clean Architecture** principles:

### Core Principles

1. **Dependency Inversion Principle (DIP)**  
   All dependencies are interfaces. High-level modules don't depend on low-level modules.

2. **Vertical Slice Architecture**  
   Organize by feature (plugins, agent, tools) not technical layer (controllers, services, repositories).

3. **Functional Core, Imperative Shell (FCIS)**  
   Pure business logic (testable without mocks) wrapped in thin I/O shell.

4. **Result Type Pattern**  
   Explicit error handling with `Result<T, E>` (no exceptions for expected errors).

### Vertical Slices

| Slice | Responsibility |
|-------|----------------|
| **core** | Shared abstractions (types, interfaces, errors) |
| **tracing** | OpenTelemetry-based distributed tracing |
| **plugins** | Plugin discovery, validation, orchestration |
| **agent** | Agent session management with Copilot SDK |
| **tools** | Tool registry, validation, execution |
| **cli** | Command-line interface |

Each slice contains:
- `domain/` - Business logic (entities, value objects, interfaces)
- `application/` - Use cases (commands, queries, orchestrators)
- `infrastructure/` - I/O implementations (repositories, clients)
- `index.ts` - Public API

See [Architecture Guide](docs/specs/CODE_ARCHITECTURE_GUIDE.md) for details.

---

## Usage

### CLI Commands

```bash
# Show configuration
openclaw config show

# Initialize default config
openclaw config init

# Get specific config value
openclaw config get agent.model.defaultModel

# List available plugins
openclaw plugins list

# Load specific plugin
openclaw plugins load weather-plugin

# Reload a specific plugin
openclaw plugins reload /path/to/plugin

# Enable hot-reload (watch for changes)
openclaw plugins watch

# Start agent (currently stub - full REPL in Phase 1)
openclaw start
```

### Plugin Hot-Reload

OpenClaw Lite supports automatic plugin reloading during development.

#### Quick Start

Enable in configuration:

```json
{
  "plugins": {
    "hotReload": {
      "enabled": true
    }
  }
}
```

Or via CLI:

```bash
openclaw plugins watch
```

#### Features

- ✅ **Automatic reload** on file changes
- ✅ **Tool re-registration** (agent gets updated tools)
- ✅ **State preservation** (conversation continues smoothly)
- ✅ **Debouncing** (handles rapid changes)
- ✅ **Cross-platform** (Windows + Linux)
- ✅ **Error handling** (graceful failures)

#### Watched Files

- `skill.json` - Plugin manifest
- `SKILL.md` - Plugin instructions
- `*.ts`, `*.js` - Plugin scripts

#### Configuration

```json
{
  "plugins": {
    "hotReload": {
      "enabled": true,
      "debounceMs": 500,
      "watchPatterns": ["skill.json", "SKILL.md", "*.ts", "*.js"]
    }
  }
}
```

#### CLI Commands

```bash
# Enable hot-reload and watch
openclaw plugins watch

# Reload specific plugin
openclaw plugins reload ./skills/my-plugin
```

#### Events

Subscribe to reload events:

```typescript
eventBus.subscribe((event) => {
  if (event.eventName === 'plugin.reloaded') {
    console.log('Plugin reloaded:', event.payload.pluginName);
  }
});
```

Available events:
- `plugin.before_reload`
- `plugin.unloaded`
- `plugin.loaded`
- `plugin.after_reload`
- `plugin.reloaded`
- `plugin.reload_failed`

#### Development Workflow

1. Start agent with hot-reload enabled
2. Edit plugin files (skill.json, SKILL.md, scripts)
3. Save changes
4. Plugin automatically reloads
5. Agent picks up new tool definitions

No restart required! 🎉

#### Troubleshooting

**Hot-reload not working?**
- Check config: `plugins.hotReload.enabled: true`
- Verify file permissions
- Check logs for errors

**Reload failed?**
- Check `plugin.reload_failed` event
- Verify plugin manifest is valid
- See logs for error details

See: `docs/architecture/PLUGIN_STATE_PRESERVATION.md` for architecture details.

---

## Agent Session

OpenClaw Lite provides a unified agent session manager that orchestrates all components.

### Quick Start

```typescript
import { bootstrap } from './composition/bootstrap';
import { Container, Tokens } from './composition/Container';
import { IAgentSessionManager } from './agent/domain/interfaces/IAgentSessionManager';

// Initialize application
await bootstrap({
  logging: { level: 'info' },
  agent: { model: { defaultModel: 'gpt-4', temperature: 0.7 } },
  plugins: {
    searchPaths: ['./plugins'],
    autoDiscover: true,
    hotReload: { enabled: true }
  },
  tracing: { enabled: true, serviceName: 'openclaw-lite' }
});

// Get agent session manager
const manager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);

// Initialize and start
await manager.initialize({ model: 'gpt-4' });
await manager.start();

// Execute tools
const result = await manager.executeTool('my-tool', { arg: 'value' });

// Stop gracefully
await manager.stop();
```

### Features

- ✅ **Unified Orchestration:** Single API for all Phase 1 components
- ✅ **Plugin Discovery:** Automatic plugin loading from search paths
- ✅ **Hot-Reload:** Plugin changes reload without restart
- ✅ **MCP Integration:** Automatic MCP server connection and tool registration
- ✅ **Tool Execution:** Unified API for plugin and MCP tools
- ✅ **System Prompt:** Automatic aggregation from all plugins
- ✅ **Graceful Shutdown:** Proper cleanup with error tracking
- ✅ **Full Observability:** OpenTelemetry tracing and structured logging
- ✅ **Event-Driven:** Lifecycle events for coordination

### Lifecycle Events

- `agent.initialized` - Agent ready
- `agent.started` - Agent running
- `agent.stopped` - Agent stopped
- `tool.before_execute` - Pre-execution hook
- `tool.executed` - Successful execution
- `tool.execute_failed` - Execution failed
- `plugin.reloaded` - Plugin hot-reloaded

See: `docs/implementation/PBI-1.6-handoff-summary.md` for complete documentation.

---

## Development

### Development Workflow

1. Read [Implementation Inner Loop](docs/specs/IMPLEMENTATION_INNER_LOOP.md)
2. Follow [Testing Strategy](docs/specs/TESTING_STRATEGY_FCIS.md)
3. Write tests first (see [Testing Guide](docs/TESTING_GUIDE.md))
4. Implement feature
5. Run quality gates
6. Commit and document

### Quality Gates (MANDATORY)

All quality gates must pass before committing:

```bash
# Build (zero errors)
npm run build

# Tests (100% passing)
npm test

# Type check (zero errors)
npm run type-check

# Lint (zero errors)
npm run lint
```

### Scripts

| Script | Description |
|--------|-------------|
| `npm run build` | Compile TypeScript to JavaScript |
| `npm run dev` | Watch mode (auto-rebuild on changes) |
| `npm test` | Run all tests |
| `npm run test:unit` | Run unit tests only |
| `npm run test:integration` | Run integration tests only |
| `npm run test:coverage` | Run tests with coverage report |
| `npm run test:watch` | Watch mode (auto-rerun tests) |
| `npm run lint` | Check code style |
| `npm run lint:fix` | Fix code style issues |
| `npm run format` | Format code with Prettier |
| `npm run type-check` | Type check without building |

---

## Testing

### Test Philosophy

- **Test behavior, not implementation**
- **Real assertions** (not just `.toBeDefined()`)
- **Functional Core:** Pure functions tested without mocks
- **Imperative Shell:** I/O tested with mocked dependencies

### Test Metrics

| Metric | Value |
|--------|-------|
| **Total Tests** | 1100+ |
| **Test Suites** | 100+ |
| **Pass Rate** | >96% |
| **Coverage (Overall)** | High |
| **Coverage (Functional Core)** | ~85% |
| **Test Execution Time** | ~10 seconds |
| **Flaky Tests** | 0 |

See [Testing Guide](docs/TESTING_GUIDE.md) for comprehensive testing documentation.

---

## Configuration

OpenClaw Lite uses a JSON configuration file with template expansion and environment variable support.

### Default Config Location

`.claw/config.json` (in your workspace / cwd)

### Configuration Structure

```json
{
  "logging": {
    "level": "info"
  },
  "agent": {
    "model": {
      "defaultModel": "gpt-5",
      "temperature": 0.7,
      "maxTokens": 4096,
      "availableModels": ["gpt-5", "claude-sonnet-4"]
    }
  },
  "plugins": {
    "searchPaths": [
      "{CONFIG_DIR}/skills",
      "{HOME}/.openclaw/plugins"
    ]
  },
  "tracing": {
    "enabled": true,
    "outputDir": "{CONFIG_DIR}/traces",
    "serviceName": "openclaw-lite"
  }
}
```

### Template Variables

- `{CONFIG_DIR}` → `~/.openclaw-lite`
- `{DATA_DIR}` → `~/.openclaw-lite/data`
- `{HOME}` → User home directory
- `${ENV_VAR}` → Environment variable expansion

### Environment Variable Overrides

```bash
# Override model temperature
OPENCLAW_AGENT__MODEL__TEMPERATURE=0.3 openclaw start

# Override log level
OPENCLAW_LOGGING__LEVEL=debug openclaw start
```

Format: `OPENCLAW_<SECTION>__<KEY>__<SUBKEY>=value`

---

## Plugin Development

### Plugin Structure

```
weather-plugin/
├── skill.json           # Plugin manifest
├── SKILL.md             # Documentation
└── tools/               # Tool implementations
    └── get_weather.ts
```

### skill.json Example

```json
{
  "id": "weather-plugin",
  "version": "1.0.0",
  "name": "Weather Plugin",
  "description": "Get current weather information",
  "author": "Your Name",
  "tools": [
    {
      "name": "get_weather",
      "description": "Get current weather for a location",
      "type": "script",
      "schema": {
        "type": "object",
        "properties": {
          "location": {
            "type": "string",
            "description": "City name"
          }
        },
        "required": ["location"]
      }
    }
  ]
}
```

### Tool Implementation

```typescript
import { ITool, ToolResult, Result } from '@openclaw/core';

export class GetWeatherTool implements ITool {
  readonly name = 'get_weather';
  readonly description = 'Get current weather for a location';
  readonly schema = { /* JSON schema */ };

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    const { location } = parameters as { location: string };
    
    // Fetch weather data
    const weather = await fetchWeather(location);
    
    return Result.ok(ToolResult.success(weather));
  }
}
```

---

## Documentation

### For Users

- [User Guide](docs/USER_GUIDE.md) - **Start here** — installation, config, usage ⭐
- [README.md](README.md) - Project overview
- [Plugin Quick Start](docs/PLUGIN_QUICK_START.md) - Creating plugins
- **[Deployment Guide](docs/deployment/DEPLOYMENT_GUIDE.md) - Production deployment** ⭐
- **[Monitoring Guide](docs/deployment/MONITORING.md) - Production monitoring** ⭐

### For Developers

- [Phase 0 Summary](docs/PHASE_0_SUMMARY.md) - MVP overview
- [Architecture Guide](docs/specs/CODE_ARCHITECTURE_GUIDE.md) - System design
- [Testing Strategy](docs/specs/TESTING_STRATEGY_FCIS.md) - Testing approach
- [Implementation Inner Loop](docs/specs/IMPLEMENTATION_INNER_LOOP.md) - Developer workflow
- [Error Code Conventions](docs/specs/ERROR_CODE_CONVENTIONS.md) - Error handling

### For Contributors

- [CONTRIBUTING.md](CONTRIBUTING.md) - How to contribute
- [CHANGELOG.md](CHANGELOG.md) - Version history

---

## Performance

### Build Performance

- Cold build: ~2 seconds
- Incremental build: ~0.5 seconds
- Type checking: ~1.5 seconds

### Runtime Performance

- Agent session startup: ~400ms
- Plugin loading: ~50ms per plugin
- Tool invocation: ~10-50ms (validation + execution)
- LLM response: ~1-3 seconds (Copilot SDK latency)

**Tracing Overhead:**
- **100% sampling** (development): ~43% overhead
- **10% sampling** (production): ~4-5% overhead ✅ **Recommended**
- **Disabled**: 0% overhead

**⚠️ Production Configuration:** Use 10% trace sampling to reduce overhead:

```json
{
  "tracing": {
    "enabled": true,
    "samplingRate": 0.1
  }
}
```

See [TRACING.md](docs/architecture/TRACING.md) for detailed performance analysis and configuration.

### Memory Usage

- Baseline: ~60MB
- With 10 plugins: ~120MB
- After 100 messages: ~150MB (stable, no leaks)

---

## Known Limitations

### Not Yet Implemented

❌ **Plugin Sandboxing** - Plugins run with full process access  
❌ **Proper Token Counting** - Uses rough estimate (4 chars/token)  

### Current Status

✅ **Semantic Memory** - DuckDB + local embeddings, generational GC, search & save tools  
✅ **MCP Integration** - Multi-server support with stdio and HTTP transport  
✅ **Sub-Agents** - Sub-agent orchestration with forkable sessions  
✅ **Hot Reload** - Automatic plugin reloading on file changes  
✅ **Shell Exec** - `execFile` with three-tier safety guard  
✅ **Instruction Files** - SOUL.md, AGENTS.md, etc. loaded into system prompt  
✅ **Observability** - Per-session directories, structured file logging, redaction  
✅ **Interactive CLI** - REPL with readline history persistence  

See [Phase 0 Summary](docs/PHASE_0_SUMMARY.md) for complete overview.

---

## Contributing

We welcome contributions! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

### Quick Contribution Checklist

- [ ] Read [Code Architecture Guide](docs/specs/CODE_ARCHITECTURE_GUIDE.md)
- [ ] Follow [Implementation Inner Loop](docs/specs/IMPLEMENTATION_INNER_LOOP.md)
- [ ] Write tests first (behavior-focused)
- [ ] Run quality gates (build, test, lint, type-check)
- [ ] Update documentation
- [ ] Create handoff document (for PBIs)

---

## License

MIT License - see [LICENSE](LICENSE) for details.

---

## Support

- **Issues:** [GitHub Issues](https://github.com/your-org/openclaw-lite/issues)
- **Discussions:** [GitHub Discussions](https://github.com/your-org/openclaw-lite/discussions)
- **Documentation:** [docs/](docs/)

---

## Acknowledgments

- GitHub Copilot SDK for LLM integration
- OpenTelemetry for observability framework
- tsyringe for dependency injection
- Jest for testing infrastructure

---

**OpenClaw Lite** - Building production-ready AI agents with clean architecture. 🚀
