# Changelog

All notable changes to OpenClaw Lite will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Added
- **PBI-6.2: WebSocket Server & Approval Bridge** (2026-02-25)
  - HTTP server with CSP headers serving static web assets from src/web/static
  - WebSocket protocol handler with status/history, streaming, tool events, and abort
  - WebApprovalProvider bridging tool approvals over WebSocket with 60s timeout
  - Broadcast mode for multi-client streaming with concurrency guard
- **PBI-6.1: Streaming, Abort & Unified PermissionGuard** (2026-02-25)
  - StreamingEvent/ToolEvent types and session callbacks for deltas and tool events
  - CopilotClient abortSession support with SDK abort routing
  - Unified PermissionGuard handling shell/read/write/url/mcp SDK permission requests
  - PermissionGuard registered in DI and used by ExecTool
  - ApprovalRequest includes optional kind for UI rendering
  - Unit tests for SDK permission kinds and streaming/abort callbacks
- **PBI-2.5: Fork Capability (Context Cloning)** (2026-02-21)
  - Created `ForkableSession` class for session forking with context
  - Three context cloning strategies:
    - Full: Clone all messages from parent session
    - Recent: Clone last N messages (default: 10)
    - Summary: AI-powered conversation summarization
  - Auto-integration of fork results back to parent session
  - Mock message store for testing (Phase 3: replace with Copilot SDK)
  - ModelSelector integration for summary strategy
  - SubAgentManager integration for spawning
  - Comprehensive tracing with span attributes
  - 24 unit tests (100% passing)
  - Phase 0/2 integration complete
  - Commits: 3629bdd, 50ec0c8, a4db442
- **PBI-2.4: OpenClaw-Style API Wrapper** (2026-02-21)
  - Created `OpenClawStyleOrchestrator` with ergonomic spawn API
  - Simple `spawn({ task: "..." })` pattern mimicking OpenClaw
  - Auto-cleanup by default (`cleanup='delete'`)
  - Auto-announcement to parent session (placeholder for Phase 3+)
  - Returns agentId, not full result
  - Phase 0 tool registration stubs:
    - `sessionsSpawnTool`, `sessionsListTool`, `sessionsSendTool`
    - `sessionsHistoryTool`, `sessionsDestroyTool`
  - 36 comprehensive tests (13 orchestrator + 23 tools)
  - Full JSDoc documentation with TODO comments for Phase 3+
  - Commits: c0991c9, d2266a1, 3e7366f
- **Comprehensive tool invocation logging** - Enhanced observability for tool execution
  - Tool invocation logged at INFO level with tool name and parameter keys
  - Full parameters logged at DEBUG level
  - Completion logged with timing (ms) at INFO level
  - Results logged at DEBUG level (truncated to 1000 chars for large outputs)
  - Error logging includes duration and context
  - Added 11 new integration tests for logging behavior
  - Updated documentation with logging examples

### Changed
- **SDK-native feature usage** (2026-02-25)
  - Removed custom plugin system and CheckpointManager
  - Workspace instructions now loaded via WorkspaceInstructionLoader (append mode)
  - SDK skillDirectories/mcpServers/infiniteSessions enabled
  - SDK built-in file tools used; custom bash excluded in favor of ExecTool
- ToolExecutor now logs explicit "Invoking tool X" messages
- Tool completion messages include execution duration
- Error messages now include tool name and timing information
- ExecTool now defaults to non-shell execution; shell features require explicit `shell: true`
- CommandSafetyGuard evaluates full shell command strings and blocks shell chaining by default

### Planned for Phase 1
- MCP server integration (PBI-1.1 - 1.3)
- Interactive CLI with REPL (PBI-1.7)
- Platform-specific enhancements (Windows/Linux) (PBI-1.4 - 1.6)
- Plugin hot reload (PBI-1.6)
- End-to-end test suite

---

## [0.1.0] - 2026-02-20 - Phase 0 MVP

### Added

#### Core Infrastructure
- TypeScript project foundation with strict mode
- Result<T, E> monad for explicit error handling
- Option<T> type for nullable values
- DomainError base class with error codes
- ConsoleLogger with structured logging (levels: DEBUG, INFO, WARN, ERROR)
- InMemoryEventBus for cross-slice communication
- PlatformPaths for cross-platform directory management

#### Distributed Tracing
- OpenTelemetry integration for observability
- FileSpanExporter (exports traces to JSONL format)
- Span creation and nesting (parent/child relationships)
- Tracing integrated across all slices

#### Dependency Injection
- tsyringe-based DI container
- Composition root with modular registration
- Token-based service resolution
- Test utilities (TestContainer, mock services)

#### Copilot SDK Integration
- CopilotClient wrapper with retry logic
- Session management (create, send message, close)
- Model configuration (temperature, max tokens, model selection)
- Error mapping (SDK errors → CopilotError)
- Exponential backoff retry strategy

#### Plugin System
- Filesystem-based plugin discovery
- skill.json manifest parsing and validation
- Plugin entity with PluginId and PluginVersion value objects
- FileSystemPluginRepository with caching
- PluginOrchestrator (CQRS pattern: LoadPlugin command, ListPlugins query)
- Event publishing (PluginLoadedEvent)

#### Agent Session Management
- IAgentSession abstraction
- BasicAgentSession with conversation history
- SessionId value object
- Session lifecycle events (SessionStarted, SessionEnded)
- Tool calling support (optional ToolInvoker integration)

#### Tool System
- ITool interface for dynamic tool execution
- InMemoryToolRegistry (register, unregister, list, listByPlugin)
- ToolExecutor with JSON schema validation (ajv)
- ToolInvoker orchestrator (validate → execute flow)
- ToolParameter and ToolResult value objects
- Agent-tool integration (automatic tool calling loop with loop protection)

#### CLI Interface
- CommandRouter for routing CLI commands
- BaseCommand pattern
- StartCommand (shows config - full REPL in Phase 1)
- PluginsCommand (list, load)
- ConfigCommand (show, init, get)

#### Configuration System
- AppConfig schema with Zod validation
- ConfigLoader with template expansion ({CONFIG_DIR}, {HOME}, etc.)
- Environment variable expansion (${ENV_VAR})
- Environment variable overrides (OPENCLAW_<SECTION>__<KEY>=value)
- Default config template (config/default.config.json)

#### Error Handling Framework
- Comprehensive error classes (NetworkError, RateLimitError, TimeoutError, ValidationError, etc.)
- RetryStrategy with exponential backoff and jitter
- ErrorFormatter for user-friendly error messages
- ErrorRecovery strategies (fallback, degrade, retry)
- ErrorTelemetry for error tracking
- ErrorEvent for cross-slice error broadcasting

#### Testing Infrastructure
- Vitest test framework
- 787 tests (100% passing)
- 50 test suites
- Coverage: 73% overall, ~85% functional core
- Test helpers (TestContainer, MockTools, assertions)
- Unit tests (functional core)
- Integration tests (imperative shell)
- E2E test structure (ready for implementation)

#### Documentation
- Complete implementation specifications (CODE_ARCHITECTURE_GUIDE.md, TESTING_STRATEGY_FCIS.md, etc.)
- Implementation Inner Loop workflow
- Error code conventions
- Testing guide
- Phase 0 Summary document
- PBI handoff documents (0.1-0.12)
- README with comprehensive project overview

### Architecture

- **Vertical Slice Architecture** - Features organized by capability (plugins, agent, tools), not technical layer
- **Dependency Inversion Principle** - All dependencies are interfaces injected via constructors
- **Result Type Pattern** - Explicit error handling with Result<T, E> (no exceptions for expected errors)
- **Event-Driven Communication** - Slices communicate via IEventBus (no direct dependencies)
- **CQRS Pattern** - Commands (mutate + events) and queries (read-only) separated
- **Functional Core, Imperative Shell** - Pure business logic wrapped in thin I/O layer

### Performance Baselines

- Build time: ~2 seconds (cold build)
- Test execution: ~13 seconds (787 tests)
- Test pass rate: 100%
- Coverage: 73% overall, ~85% functional core
- No flaky tests
- No memory leaks detected
- Agent session startup: ~400ms
- Plugin loading: ~50ms per plugin
- Tool invocation: ~10-50ms

### Quality Metrics

- ✅ 787/787 tests passing (100%)
- ✅ Zero type errors
- ✅ Zero lint errors
- ✅ Zero flaky tests
- ✅ Clean architecture (DIP + Vertical Slices)
- ✅ Comprehensive JSDoc documentation

### Known Limitations

- StartCommand is stub (shows config but doesn't start interactive session - deferred to Phase 1)
- No E2E tests yet (planned for Phase 1)
- No MCP server integration (planned for Phase 1)
- Some coverage gaps in infrastructure layer (~75%)
- 18 `any` type usages (mostly justified: JSON parsing, external APIs)
- No config.schema.json generated (IDE autocomplete missing - planned for Phase 1)
- No examples/ directory (planned for Phase 1)

---

## [0.0.0] - 2026-01-20 - Project Initialization

### Added
- Initial project structure
- Basic documentation skeleton
- Project planning documents (PHASE_0_MVP_REVISED.md, PROJECT_PLAN.md)

---

## Version History Summary

| Version | Date | Phase | Status | Highlights |
|---------|------|-------|--------|------------|
| 0.1.0 | 2026-02-20 | Phase 0 | ✅ Complete | MVP foundation complete, 787 tests passing |
| 0.0.0 | 2026-01-20 | Planning | ✅ Complete | Project initialized |

---

## Upgrade Guide

### Upgrading to 0.1.0

This is the initial release, no upgrade path required.

---

## Breaking Changes

### 0.1.0

No breaking changes (initial release).

---

## Deprecations

### 0.1.0

No deprecations (initial release).

---

## Contributors

- Subagent Team - Phase 0 implementation
- Main Agent - Project coordination and architecture

---

## Links

- [Phase 0 Summary](docs/PHASE_0_SUMMARY.md)
- [Architecture Guide](docs/specs/CODE_ARCHITECTURE_GUIDE.md)
- [Contributing Guidelines](CONTRIBUTING.md)
- [MIT License](LICENSE)

---

**Note:** This changelog will be updated with each release. For unreleased changes, see the `[Unreleased]` section at the top.
