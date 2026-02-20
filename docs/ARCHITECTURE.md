# OpenClaw Lite Architecture Overview

**Version:** 0.1.0  
**Last Updated:** 2026-02-20  
**Status:** Phase 0 MVP Complete

---

## Table of Contents

- [Introduction](#introduction)
- [System Overview](#system-overview)
- [Architecture Principles](#architecture-principles)
- [Vertical Slices](#vertical-slices)
- [Data Flow](#data-flow)
- [Event Flow](#event-flow)
- [Dependency Graph](#dependency-graph)
- [Technology Stack](#technology-stack)
- [Key Patterns](#key-patterns)
- [Trade-offs and Rationale](#trade-offs-and-rationale)

---

## Introduction

OpenClaw Lite is a lightweight AI agent platform built with **clean architecture principles**. This document provides a high-level overview of the system design, architectural decisions, and key patterns used throughout the codebase.

### Design Goals

1. **Maintainability** - Easy to understand, modify, and extend
2. **Testability** - High test coverage with minimal mocking
3. **Flexibility** - Swap implementations without changing business logic
4. **Scalability** - Support growing features and team size
5. **Observability** - Full visibility into system behavior

### Target Audience

- New developers joining the project
- Architects reviewing the system
- Contributors understanding design decisions

For detailed technical documentation, see [CODE_ARCHITECTURE_GUIDE.md](docs/specs/CODE_ARCHITECTURE_GUIDE.md).

---

## System Overview

OpenClaw Lite is organized as **vertical slices** communicating via **interfaces** and **events**:

```
┌─────────────────────────────────────────────────────────────┐
│                         CLI (User Interface)                 │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Composition Root (DI)                     │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐       │
│  │ Plugins │  │  Agent  │  │  Tools  │  │ Tracing │       │
│  └─────────┘  └─────────┘  └─────────┘  └─────────┘       │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                     Core (Shared Kernel)                     │
│  • Result<T, E> • ILogger • ITracer • IEventBus             │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│           External Dependencies (Copilot SDK, FS, etc.)     │
└─────────────────────────────────────────────────────────────┘
```

### Components

| Component | Responsibility |
|-----------|----------------|
| **CLI** | User interface (commands, interactive REPL) |
| **Composition Root** | Dependency injection and wiring |
| **Plugins Slice** | Discover, validate, and load plugins |
| **Agent Slice** | Manage agent sessions and conversations |
| **Tools Slice** | Register and execute tools dynamically |
| **Tracing Slice** | OpenTelemetry-based observability |
| **Core** | Shared abstractions (types, interfaces, errors) |

---

## Architecture Principles

### 1. Vertical Slice Architecture

**Organize by feature, not technical layer.**

```
Traditional (Horizontal):        Vertical Slice:
src/                             src/
├── controllers/                 ├── plugins/
│   ├── PluginController.ts      │   ├── domain/
│   └── AgentController.ts       │   ├── application/
├── services/                    │   └── infrastructure/
│   ├── PluginService.ts         ├── agent/
│   └── AgentService.ts          │   ├── domain/
└── repositories/                │   ├── application/
    ├── PluginRepository.ts      │   └── infrastructure/
    └── AgentRepository.ts       └── ...
```

**Benefits:**
- All plugin-related code in `src/plugins/`
- Easy to extract features into separate packages
- Teams can own entire slices
- Clear boundaries reduce coupling

---

### 2. Dependency Inversion Principle (DIP)

**High-level modules depend on abstractions, not implementations.**

```typescript
// Domain code depends on ILogger interface
class PluginOrchestrator {
  constructor(private readonly logger: ILogger) {}
}

// Infrastructure implements ILogger
class ConsoleLogger implements ILogger {
  info(message: string): void {
    console.log(message);
  }
}

// Composition root wires them together
Container.registerInstance(Tokens.ILogger, new ConsoleLogger());
```

**Benefits:**
- Testable (mock interfaces, not concrete classes)
- Flexible (swap ConsoleLogger for FileLogger)
- Loosely coupled (domain doesn't know about console)

---

### 3. Result Type Pattern

**Explicit error handling with `Result<T, E>` (no exceptions for expected errors).**

```typescript
async function loadPlugin(id: PluginId): Promise<Result<Plugin, PluginError>> {
  if (!pluginExists(id)) {
    return Result.fail(new PluginError('PLUGIN-LOAD-NOT_FOUND', 'Plugin not found'));
  }
  
  const plugin = await parsePlugin(id);
  return Result.ok(plugin);
}

// Usage
const result = await loadPlugin(pluginId);
if (result.isSuccess()) {
  console.log('Loaded:', result.getValue());
} else {
  console.error('Error:', result.getError().message);
}
```

**Benefits:**
- Explicit error handling (can't ignore errors)
- Type-safe (error types known at compile time)
- No hidden control flow (no try/catch for business logic)

---

### 4. Functional Core, Imperative Shell (FCIS)

**Separate pure logic (functional core) from I/O (imperative shell).**

```typescript
// Functional Core (pure, no I/O)
function validatePluginManifest(manifest: unknown): Result<PluginManifest, ValidationError> {
  if (!manifest || typeof manifest !== 'object') {
    return Result.fail(new ValidationError('Invalid manifest'));
  }
  // ... validation logic
  return Result.ok(manifest as PluginManifest);
}

// Imperative Shell (I/O)
class FileSystemPluginRepository {
  async get(id: PluginId): Promise<Result<Plugin, PluginError>> {
    const content = await fs.readFile(path);      // I/O
    const validation = validatePluginManifest(content);  // Pure logic
    if (validation.isFailure()) {
      return Result.fail(new PluginError('PLUGIN-LOAD-INVALID_MANIFEST', validation.getError().message));
    }
    return Result.ok(new Plugin(validation.getValue()));
  }
}
```

**Benefits:**
- Testable without mocks (functional core)
- Easy to reason about (pure functions)
- Clear separation of concerns

---

## Vertical Slices

Each slice is self-contained with three layers:

```
src/<slice>/
├── domain/              # Core business logic
│   ├── entities/        # Business objects (Plugin, Agent, Tool)
│   ├── value-objects/   # Immutable values (PluginId, SessionId)
│   ├── interfaces/      # Abstractions (IPluginRepository, IAgentSession)
│   └── events/          # Domain events (PluginLoadedEvent)
├── application/         # Use cases
│   ├── commands/        # Mutations (LoadPluginCommand)
│   ├── queries/         # Reads (ListPluginsQuery)
│   └── orchestrators/   # Facades (PluginOrchestrator)
├── infrastructure/      # I/O implementations
│   ├── repositories/    # Data access (FileSystemPluginRepository)
│   ├── clients/         # External APIs (CopilotClient)
│   └── exporters/       # Output adapters (FileSpanExporter)
└── index.ts             # Public API exports
```

### Slice: Plugins

**Responsibility:** Discover, validate, and load plugins from filesystem.

**Key Components:**
- **Plugin** (entity) - Represents a loaded plugin
- **PluginId** (value object) - Type-safe plugin identifier
- **IPluginRepository** (interface) - Plugin storage abstraction
- **FileSystemPluginRepository** (implementation) - Filesystem-based discovery
- **PluginOrchestrator** (facade) - Public API for plugin operations

**Public API:**
```typescript
import { PluginOrchestrator, PluginId } from './plugins';

const orchestrator = /* ... resolve from DI */;
const result = await orchestrator.loadPluginById('weather-plugin');
```

---

### Slice: Agent

**Responsibility:** Manage agent sessions and conversations using Copilot SDK.

**Key Components:**
- **IAgentSession** (interface) - Session abstraction
- **BasicAgentSession** (implementation) - Session with tool calling
- **ICopilotClient** (interface) - Copilot SDK abstraction
- **CopilotClient** (implementation) - SDK wrapper with retry logic
- **ConversationHistory** - Message history tracker

**Public API:**
```typescript
import { IAgentSession } from './agent';

const session = /* ... resolve from DI */;
await session.start();
const response = await session.sendMessage('Hello!');
await session.end();
```

---

### Slice: Tools

**Responsibility:** Register and execute tools dynamically.

**Key Components:**
- **ITool** (interface) - Tool abstraction (name, description, schema, execute)
- **IToolRegistry** (interface) - Tool storage
- **InMemoryToolRegistry** (implementation) - Map-based registry
- **ToolInvoker** (orchestrator) - Validate → execute flow

**Public API:**
```typescript
import { ITool, IToolRegistry } from './tools';

const registry = /* ... resolve from DI */;
await registry.register(weatherTool);

const invoker = new ToolInvoker(registry, logger, tracer);
const result = await invoker.invoke('get_weather', { location: 'London' });
```

---

### Slice: Tracing

**Responsibility:** OpenTelemetry-based distributed tracing.

**Key Components:**
- **ITracer** (interface) - Tracing abstraction
- **OpenTelemetryTracer** (implementation) - OpenTelemetry wrapper
- **FileSpanExporter** - Exports traces to JSONL

**Public API:**
```typescript
import { ITracer } from './tracing';

const tracer = /* ... resolve from DI */;
await tracer.span('operation-name', async (span) => {
  span.setAttribute('key', 'value');
  // ... operation
});
```

---

### Core: Shared Kernel

**Responsibility:** Shared abstractions used across all slices.

**Key Components:**
- **Result<T, E>** - Railway-oriented programming monad
- **Option<T>** - Nullable value wrapper
- **DomainError** - Base error class with error codes
- **ILogger** - Logging abstraction
- **IEventBus** - Event pub/sub abstraction

**Usage:**
```typescript
import { Result, Option, ILogger } from './core';

function divide(a: number, b: number): Result<number, Error> {
  if (b === 0) {
    return Result.fail(new Error('Division by zero'));
  }
  return Result.ok(a / b);
}
```

---

## Data Flow

### Plugin Loading Flow

```
User
  │
  └─> CLI (openclaw plugins load <id>)
        │
        └─> CommandRouter
              │
              └─> PluginsCommand
                    │
                    └─> PluginOrchestrator.loadPluginById()
                          │
                          └─> LoadPluginHandler.handle()
                                │
                                ├─> IPluginRepository.get()
                                │     │
                                │     └─> FileSystemPluginRepository
                                │           │
                                │           ├─> fs.readFile() [I/O]
                                │           └─> validateManifest() [Pure]
                                │
                                └─> IEventBus.publish(PluginLoadedEvent)
                                      │
                                      └─> Tools slice subscribes → registers tools
```

---

### Agent Message Flow

```
User
  │
  └─> IAgentSession.sendMessage('What is the weather?')
        │
        └─> BasicAgentSession
              │
              ├─> ICopilotClient.sendMessage()
              │     │
              │     └─> CopilotClient → Copilot SDK [External API]
              │
              ├─> Response contains tool call?
              │     │
              │     └─> ToolInvoker.invoke('get_weather', params)
              │           │
              │           ├─> IToolRegistry.get('get_weather')
              │           ├─> validateParameters(params) [Pure]
              │           └─> ITool.execute(params) [I/O]
              │
              └─> Return final response
```

---

## Event Flow

Slices communicate via **IEventBus** (decoupled, event-driven):

```
Plugin Slice                Event Bus                Tools Slice
     │                          │                         │
     │─── PluginLoadedEvent ───>│                         │
     │                          │──── PluginLoadedEvent ──>│
     │                          │                         │
     │                          │         ┌───────────────┘
     │                          │         │ Register tools in ToolRegistry
     │                          │         └─> ToolRegisteredEvent
     │                          │<─────────┘
     │<────────────────────────┘│
     │                          │
```

**Event Examples:**

| Event | Publisher | Subscribers | Payload |
|-------|-----------|-------------|---------|
| PluginLoadedEvent | Plugins | Tools | pluginId, version, tools |
| SessionStartedEvent | Agent | Logging, Monitoring | sessionId, model, temperature |
| ToolRegisteredEvent | Tools | Monitoring | toolName, pluginId, schema |
| ErrorEvent | Any | Logging, Telemetry | errorCode, message, context |

---

## Dependency Graph

```
┌─────────────────────────────────────────────────────────────┐
│                          CLI                                 │
└─────────────────────────────────────────────────────────────┘
  │ depends on ↓
┌─────────────────────────────────────────────────────────────┐
│  Plugins Orchestrator, Agent Session, Config Loader         │
└─────────────────────────────────────────────────────────────┘
  │ depends on ↓
┌─────────────────────────────────────────────────────────────┐
│  IPluginRepository, IAgentSession, ICopilotClient, ...      │
└─────────────────────────────────────────────────────────────┘
  │ depends on ↓
┌─────────────────────────────────────────────────────────────┐
│  ILogger, ITracer, IEventBus (Core abstractions)            │
└─────────────────────────────────────────────────────────────┘
  │ implemented by ↓
┌─────────────────────────────────────────────────────────────┐
│  ConsoleLogger, OpenTelemetryTracer, InMemoryEventBus       │
└─────────────────────────────────────────────────────────────┘
```

**Key Principles:**
- **Top-to-bottom:** High-level → Low-level
- **Interfaces in middle:** All dependencies are interfaces
- **Implementations at bottom:** Concrete classes only at infrastructure layer
- **No circular dependencies:** Enforced by DIP

---

## Technology Stack

### Core Technologies

| Technology | Purpose | Why Chosen |
|------------|---------|------------|
| **TypeScript** | Type-safe JavaScript | Catch errors at compile time, excellent tooling |
| **Node.js** | Runtime | Cross-platform, large ecosystem |
| **Vitest** | Testing framework | Faster than Jest, native ESM support |
| **tsyringe** | Dependency injection | Lightweight, decorator-based, good TypeScript support |
| **Zod** | Schema validation | Type inference, runtime validation |

### External Dependencies

| Dependency | Purpose | Why Chosen |
|------------|---------|------------|
| **@github/copilot-sdk** | LLM integration | Official GitHub SDK, tool calling support |
| **OpenTelemetry** | Observability | Industry standard, vendor-neutral |
| **ajv** | JSON schema validation | Fast, standard-compliant |

### Development Tools

| Tool | Purpose |
|------|---------|
| **ESLint** | Code linting |
| **Prettier** | Code formatting |
| **TypeDoc** | API documentation (planned) |

---

## Key Patterns

### 1. Repository Pattern

**Abstraction over data access.**

```typescript
interface IPluginRepository {
  get(id: PluginId): Promise<Result<Plugin, PluginError>>;
  list(): Promise<Result<Plugin[], PluginError>>;
}

class FileSystemPluginRepository implements IPluginRepository {
  // Implementation details hidden
}
```

**Benefits:** Swap data sources (filesystem → database → HTTP) without changing domain code.

---

### 2. CQRS (Command Query Responsibility Segregation)

**Separate commands (mutations + events) from queries (reads).**

```typescript
// Command (mutates + publishes events)
class LoadPluginCommand {
  constructor(public readonly pluginId: PluginId) {}
}

// Query (read-only, no side effects)
class ListPluginsQuery {
  constructor() {}
}
```

**Benefits:** Clear intent (command = mutate, query = read), scalable (optimize separately).

---

### 3. Facade Pattern

**Simplify complex subsystems.**

```typescript
// PluginOrchestrator = Facade over (Repository + Commands + Queries + Events)
class PluginOrchestrator {
  async loadPlugin(id: PluginId): Promise<Result<Plugin, PluginError>> {
    // Coordinates: repository → validation → event publishing
  }

  async listPlugins(): Promise<Result<Plugin[], PluginError>> {
    // Simple API over complex subsystem
  }
}
```

**Benefits:** Simplified public API, hides complexity.

---

### 4. Value Object Pattern

**Immutable, self-validating objects.**

```typescript
class PluginId {
  private constructor(private readonly value: string) {}

  static create(value: string): Result<PluginId, Error> {
    if (value.length === 0) {
      return Result.fail(new Error('Plugin ID cannot be empty'));
    }
    return Result.ok(new PluginId(value));
  }

  getValue(): string {
    return this.value;
  }
}
```

**Benefits:** Type-safe, always valid, immutable.

---

## Trade-offs and Rationale

### Trade-off: Vertical Slices vs. Layered Architecture

**Decision:** Vertical Slices

**Rationale:**
- **Pro:** Feature cohesion, easy to extract, team scalability
- **Con:** Some code duplication (acceptable)

**Alternative:** Layered architecture (controllers, services, repositories)  
**Why not:** Tight coupling, hard to extract features, doesn't scale to team growth

---

### Trade-off: Result<T, E> vs. Exceptions

**Decision:** Result<T, E> for expected errors

**Rationale:**
- **Pro:** Explicit error handling, type-safe, no silent failures
- **Con:** More verbose than try/catch

**Alternative:** Exceptions for all errors  
**Why not:** Hidden control flow, easy to ignore errors, not type-safe

---

### Trade-off: tsyringe vs. InversifyJS

**Decision:** tsyringe

**Rationale:**
- **Pro:** Lightweight (~10KB), simple API, good TypeScript support
- **Con:** Fewer features than InversifyJS

**Alternative:** InversifyJS (more features but heavier)  
**Why not:** Overkill for our needs, steeper learning curve

---

### Trade-off: Vitest vs. Jest

**Decision:** Vitest

**Rationale:**
- **Pro:** ~2x faster, native ESM support, simpler config
- **Con:** Smaller ecosystem than Jest

**Alternative:** Jest (more mature, larger ecosystem)  
**Why not:** Slower, complex ESM config, legacy baggage

---

## Conclusion

OpenClaw Lite's architecture prioritizes:
1. **Maintainability** through vertical slices and clear boundaries
2. **Testability** through DIP and FCIS patterns
3. **Flexibility** through interface-based design
4. **Observability** through OpenTelemetry tracing
5. **Explicit error handling** through Result<T, E> pattern

These principles enable the system to scale to growing features and team size while maintaining high code quality.

---

## Further Reading

- [CODE_ARCHITECTURE_GUIDE.md](docs/specs/CODE_ARCHITECTURE_GUIDE.md) - Detailed technical guide
- [TESTING_STRATEGY_FCIS.md](docs/specs/TESTING_STRATEGY_FCIS.md) - Testing approach
- [IMPLEMENTATION_INNER_LOOP.md](docs/specs/IMPLEMENTATION_INNER_LOOP.md) - Development workflow
- [Phase 0 Summary](docs/PHASE_0_SUMMARY.md) - Current implementation state

---

**Last Updated:** 2026-02-20  
**Version:** 0.1.0  
**Next Review:** Phase 1 Kickoff
