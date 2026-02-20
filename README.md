# OpenClaw Lite

A lightweight, self-modifying AI agent platform built on GitHub Copilot SDK.

## Features

- 🤖 AI agent with GitHub Copilot SDK integration
- 🔌 Extensible plugin system
- 🧠 Semantic memory with DuckDB
- 🎯 Sub-agent orchestration
- 🔍 Full observability with OpenTelemetry
- 🏗️ Clean architecture (DIP + Vertical Slices)
- 🧪 Comprehensive testing strategy
- 🌍 Cross-platform (Windows + Linux)

## Project Status

🚧 **Under active development** - Following Phase 0: MVP

See `docs/plans/` for detailed implementation plans.

## Documentation

- **Specifications:** `docs/specs/` - Complete system design
- **Implementation Plans:** `docs/plans/` - Phase-by-phase development plan
- **Inner Loop:** `docs/specs/IMPLEMENTATION_INNER_LOOP.md` - Developer workflow

## Quick Start

```bash
# Install dependencies
npm install

# Build
npm run build

# Run tests
npm test

# Start agent
npm start
```

## Architecture

OpenClaw Lite follows Clean Architecture principles:

- **Dependency Inversion Principle (DIP):** Depend on abstractions, not implementations
- **Vertical Slice Architecture:** Organize by feature, not technical layer
- **Functional Core, Imperative Shell:** Pure logic testable, I/O thin
- **Result Type:** Explicit error handling without exceptions

See `docs/specs/CODE_ARCHITECTURE_GUIDE.md` for details.

## Development

### Project Structure

```
src/
├── core/           # Shared abstractions
├── plugins/        # Plugin discovery & management
├── sub-agents/     # Sub-agent orchestration
├── memory/         # Semantic memory & search
├── mcp/            # MCP integration
├── tracing/        # Observability
└── cli/            # Command-line interface

tests/
├── unit/           # Functional core tests
├── integration/    # Imperative shell tests
└── e2e/            # End-to-end tests
```

### Implementation Workflow

Each agent follows the [Implementation Inner Loop](docs/specs/IMPLEMENTATION_INNER_LOOP.md):

1. Context Gathering
2. Testing Plan (real assertions only!)
3. Implementation
4. Validation
5. Documentation
6. Commit
7. Handoff

## License

MIT

## Contributing

See `CONTRIBUTING.md` for guidelines.
