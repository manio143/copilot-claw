# Phase 0: MVP - Revised Detailed Plan

**Goal:** Basic functioning agent with essential features and production-ready architecture  
**Duration:** 3-4 weeks (revised from 2-3 weeks to include foundation consolidation)  
**Status:** REVISED based on Project Plan Review (2026-02-20)

**Success Criteria:**
- Can run agent with one plugin
- Can execute basic conversation
- Complete vertical slice architecture in place
- OpenTelemetry tracing operational
- Full configuration system with template expansion
- Event bus enabling cross-slice communication
- Code compiles, comprehensive tests pass
- Ready for Phase 1 (platform extensions and MCP integration)

---

## 📋 Changes from Original Phase 0

**Merged from Phase 1:**
- ✅ Complete vertical slice architecture (was: basic structure only)
- ✅ Full DI container setup with composition root (was: basic tsyringe config)
- ✅ OpenTelemetry-based tracing (was: NoOpTracer placeholder)
- ✅ Full configuration system with template expansion (was: basic config loader)
- ✅ Production-ready event bus (was: simple in-memory implementation)

**Result:** Phase 0 now delivers production-ready foundation that Phase 1 extends (not replaces)

---

## PBI-0.1: Project Foundation & Complete Architecture Setup

**Goal:** Create production-ready project structure with vertical slice architecture and complete tooling.

**Priority:** P0 (Critical)  
**Estimate:** 3-4 days (increased from 1-2 days)

**Tasks:**

### Task-0.1.1: Initialize npm project with TypeScript configuration
**Estimate:** 2 hours  
**Commit:** `feat: initialize TypeScript project with dependencies`

**Steps:**
```bash
npm init -y
npm install typescript @types/node --save-dev
npm install tsyringe reflect-metadata
npm install @github/copilot-sdk
npm install @opentelemetry/api @opentelemetry/sdk-trace-node @opentelemetry/sdk-trace-base
npm install zod  # for config validation
npx tsc --init
```

**Changes:**
- Create package.json with scripts (dev, build, test, lint)
- Configure tsconfig.json:
  - strict mode enabled
  - ES2022 target
  - decorators enabled (experimentalDecorators: true)
  - emitDecoratorMetadata: true
  - outDir: dist/, rootDir: src/
  - paths for clean imports
- Add .gitignore (node_modules, dist, *.log, .env)
- Add README.md with project overview

---

### Task-0.1.2: Set up COMPLETE vertical slice directory structure
**Estimate:** 2 hours  
**Commit:** `feat: create production-ready vertical slice architecture`

**Changes:**
```
openclaw-lite/
├── src/
│   ├── core/                          # Shared kernel
│   │   ├── interfaces/                # Abstractions (ILogger, ITracer, IEventBus)
│   │   │   ├── ILogger.ts
│   │   │   ├── ITracer.ts
│   │   │   ├── IEventBus.ts
│   │   │   └── IPlatformPaths.ts
│   │   ├── types/                     # Shared types
│   │   │   ├── Result.ts              # Result<T, E> monad
│   │   │   ├── Option.ts              # Option<T> for nullables
│   │   │   └── DomainEvent.ts         # Event base class
│   │   ├── errors/                    # Domain errors
│   │   │   ├── DomainError.ts
│   │   │   ├── ValidationError.ts
│   │   │   └── ConfigurationError.ts
│   │   ├── config/                    # Configuration system
│   │   │   ├── AppConfig.ts           # Config schema
│   │   │   ├── ConfigLoader.ts        # Config loading with templates
│   │   │   └── ConfigValidator.ts     # Zod schemas
│   │   └── infrastructure/            # Core implementations
│   │       ├── ConsoleLogger.ts       # ILogger implementation
│   │       ├── InMemoryEventBus.ts    # IEventBus implementation
│   │       └── PlatformPaths.ts       # IPlatformPaths (basic, enhanced in Phase 1)
│   │
│   ├── tracing/                       # Tracing slice
│   │   ├── domain/
│   │   │   ├── entities/
│   │   │   │   ├── Trace.ts
│   │   │   │   └── Span.ts
│   │   │   └── repositories/
│   │   │       └── ITraceRepository.ts
│   │   ├── application/
│   │   │   └── TracingService.ts
│   │   ├── infrastructure/
│   │   │   ├── OpenTelemetryTracer.ts # ITracer implementation
│   │   │   └── FileTraceRepository.ts # Write traces to JSONL
│   │   └── index.ts                   # Public API
│   │
│   ├── plugins/                       # Plugin slice
│   │   ├── domain/
│   │   │   ├── entities/
│   │   │   │   ├── Plugin.ts
│   │   │   │   └── PluginManifest.ts
│   │   │   ├── value-objects/
│   │   │   │   ├── PluginId.ts
│   │   │   │   └── PluginVersion.ts
│   │   │   ├── repositories/
│   │   │   │   └── IPluginRepository.ts
│   │   │   └── events/
│   │   │       ├── PluginLoadedEvent.ts
│   │   │       └── PluginUnloadedEvent.ts
│   │   ├── application/
│   │   │   ├── commands/
│   │   │   │   ├── LoadPluginCommand.ts
│   │   │   │   └── LoadPluginHandler.ts
│   │   │   ├── queries/
│   │   │   │   ├── ListPluginsQuery.ts
│   │   │   │   └── ListPluginsHandler.ts
│   │   │   └── PluginOrchestrator.ts  # Facade
│   │   ├── infrastructure/
│   │   │   ├── FileSystemPluginRepository.ts
│   │   │   └── PluginValidator.ts     # Pure functions
│   │   └── index.ts                   # Public API
│   │
│   ├── agent/                         # Agent session slice
│   │   ├── domain/
│   │   │   ├── entities/
│   │   │   │   └── AgentSession.ts
│   │   │   └── interfaces/
│   │   │       └── IAgentSession.ts
│   │   ├── application/
│   │   │   ├── AgentOrchestrator.ts
│   │   │   └── SystemPromptBuilder.ts
│   │   ├── infrastructure/
│   │   │   ├── CopilotClient.ts       # Wraps Copilot SDK
│   │   │   └── ConversationHistory.ts
│   │   └── index.ts
│   │
│   ├── tools/                         # Tool system slice
│   │   ├── domain/
│   │   │   ├── entities/
│   │   │   │   └── Tool.ts
│   │   │   └── interfaces/
│   │   │       ├── ITool.ts
│   │   │       └── IToolRegistry.ts
│   │   ├── application/
│   │   │   ├── ToolRegistry.ts
│   │   │   └── ToolExecutor.ts        # FCIS pattern
│   │   ├── infrastructure/
│   │   │   └── ToolValidator.ts       # JSON schema validation
│   │   └── index.ts
│   │
│   ├── cli/                           # CLI slice
│   │   ├── commands/
│   │   │   ├── BaseCommand.ts
│   │   │   ├── StartCommand.ts
│   │   │   ├── PluginsCommand.ts
│   │   │   └── ConfigCommand.ts
│   │   ├── CommandRouter.ts
│   │   └── index.ts
│   │
│   ├── composition/                   # Composition root
│   │   ├── bootstrap.ts               # Main DI setup
│   │   ├── registerCore.ts            # Register core services
│   │   ├── registerTracing.ts         # Register tracing slice
│   │   ├── registerPlugins.ts         # Register plugins slice
│   │   ├── registerAgent.ts           # Register agent slice
│   │   ├── registerTools.ts           # Register tools slice
│   │   └── Container.ts               # DI container wrapper
│   │
│   └── index.ts                       # Main entry point
│
├── tests/
│   ├── unit/                          # Unit tests
│   │   ├── core/
│   │   ├── tracing/
│   │   ├── plugins/
│   │   ├── agent/
│   │   └── tools/
│   ├── integration/                   # Integration tests
│   │   ├── plugins.test.ts
│   │   ├── agent.test.ts
│   │   └── tracing.test.ts
│   ├── e2e/                           # End-to-end tests
│   │   └── mvp-flow.test.ts
│   ├── fixtures/                      # Test data
│   │   ├── test-plugin/
│   │   │   ├── skill.json
│   │   │   └── SKILL.md
│   │   └── test-configs/
│   └── helpers/
│       ├── TestContainer.ts           # DI for tests
│       ├── mockDependencies.ts
│       └── assertions.ts
│
├── docs/                              # Documentation
│   ├── architecture/
│   │   ├── ARCHITECTURE.md            # High-level overview
│   │   ├── VERTICAL_SLICES.md         # Slice explanation
│   │   └── FCIS_PATTERN.md            # Functional Core, Imperative Shell
│   ├── guides/
│   │   ├── PLUGIN_DEVELOPMENT.md
│   │   ├── TESTING_GUIDE.md
│   │   └── CONFIGURATION.md
│   └── api/                           # Generated API docs (TypeDoc)
│
├── examples/                          # Example plugins and configs
│   ├── weather-plugin/
│   └── example-config.json
│
├── config/                            # Default configs
│   ├── default.config.json
│   └── config.schema.json
│
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── .eslintrc.json
├── .prettierrc
├── .gitignore
└── README.md
```

**Key Architectural Decisions:**
- Each slice is self-contained with domain/application/infrastructure layers
- Slices communicate via interfaces (DI) and events (event bus)
- Core/ is the shared kernel (minimal, stable)
- Composition root wires everything together
- Tests mirror source structure

---

### Task-0.1.3: Configure development tooling
**Estimate:** 2 hours  
**Commit:** `chore: configure linting, formatting, and editor settings`

**Changes:**
- Install and configure ESLint:
  ```bash
  npm install eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin --save-dev
  ```
  - Create .eslintrc.json with TypeScript rules
  - Strict rules: no-any, no-explicit-any, prefer-const, etc.
  - Scripts: `npm run lint`, `npm run lint:fix`

- Install and configure Prettier:
  ```bash
  npm install prettier --save-dev
  ```
  - Create .prettierrc (2 spaces, single quotes, trailing commas)
  - Add .prettierignore
  - Script: `npm run format`

- Add VSCode workspace settings:
  - .vscode/settings.json
  - .vscode/extensions.json (recommended extensions)
  - Format on save, ESLint auto-fix

- Add pre-commit hooks (optional):
  ```bash
  npm install husky lint-staged --save-dev
  ```

---

### Task-0.1.4: Add comprehensive testing infrastructure
**Estimate:** 3 hours  
**Commit:** `test: configure Vitest with coverage and test utilities`

**Changes:**
- Install Vitest and dependencies:
  ```bash
  npm install vitest @vitest/coverage-v8 --save-dev
  ```

- Create vitest.config.ts:
  ```typescript
  import { defineConfig } from 'vitest/config';
  import path from 'path';

  export default defineConfig({
    test: {
      globals: true,
      environment: 'node',
      coverage: {
        provider: 'v8',
        reporter: ['text', 'json', 'html', 'lcov'],
        include: ['src/**/*.ts'],
        exclude: [
          'src/**/*.test.ts',
          'src/**/__tests__/**',
          'src/composition/**',  // DI wiring
          'src/index.ts'         // Entry point
        ],
        thresholds: {
          lines: 80,
          functions: 80,
          branches: 75,
          statements: 80
        }
      }
    },
    resolve: {
      alias: {
        '@core': path.resolve(__dirname, './src/core'),
        '@tracing': path.resolve(__dirname, './src/tracing'),
        '@plugins': path.resolve(__dirname, './src/plugins'),
        '@agent': path.resolve(__dirname, './src/agent'),
        '@tools': path.resolve(__dirname, './src/tools')
      }
    }
  });
  ```

- Create tests/helpers/TestContainer.ts:
  ```typescript
  // Helper for DI in tests
  import { container } from 'tsyringe';

  export class TestContainer {
    static setup() {
      container.clearInstances();
      // Register test doubles
    }
    
    static teardown() {
      container.clearInstances();
    }
  }
  ```

- Add test scripts to package.json:
  ```json
  {
    "scripts": {
      "test": "vitest",
      "test:unit": "vitest run tests/unit",
      "test:integration": "vitest run tests/integration",
      "test:e2e": "vitest run tests/e2e",
      "test:coverage": "vitest run --coverage",
      "test:watch": "vitest watch"
    }
  }
  ```

- Create example tests:
  - tests/unit/core/Result.test.ts (example unit test)
  - tests/integration/plugins.test.ts (example integration test)
  - tests/e2e/mvp-flow.test.ts (example E2E test)

---

### Task-0.1.5: Create master strategy documents
**Estimate:** 3 hours  
**Commit:** `docs: add master strategy documents for testing, docs, and config`

**Changes:**
- Create **TESTING_STRATEGY.md** in docs/:
  - Test types (unit, integration, e2e, performance)
  - Coverage requirements (>80% for functional core)
  - Testing standards (naming, organization, mocks)
  - FCIS testing pattern
  - CI/CD strategy

- Create **DOCUMENTATION_STANDARDS.md** in docs/:
  - Documentation types (user-facing, developer-facing, API)
  - Writing style guide
  - Documentation organization
  - Maintenance process (update with code changes)
  - Tools (Markdown, TypeDoc, Mermaid diagrams)

- Create **CONFIGURATION_ARCHITECTURE.md** in docs/:
  - Complete config schema (all planned features)
  - Config file structure
  - Precedence rules (defaults → file → env vars → CLI flags)
  - Template expansion format
  - Extension mechanism for future phases
  - Validation strategy

**These documents establish standards for all future phases**

---

## PBI-0.2: Core Infrastructure (Abstractions, Types & OpenTelemetry Tracing)

**Goal:** Implement foundational interfaces, types, error handling, and production-ready tracing following DIP.

**Priority:** P0 (Critical)  
**Estimate:** 4-5 days (increased to include OpenTelemetry)

**Tasks:**

### Task-0.2.1: Create core type system
**Estimate:** 3 hours  
**Commit:** `feat(core): implement Result<T,E> and Option<T> types`

**Changes:**
- Implement **Result<T, E>** type for railway-oriented programming:
  ```typescript
  // src/core/types/Result.ts
  export class Result<T, E> {
    private constructor(
      private readonly _value?: T,
      private readonly _error?: E,
      private readonly _isSuccess: boolean
    ) {}

    static ok<T, E>(value: T): Result<T, E> {
      return new Result<T, E>(value, undefined, true);
    }

    static fail<T, E>(error: E): Result<T, E> {
      return new Result<T, E>(undefined, error, false);
    }

    isSuccess(): boolean {
      return this._isSuccess;
    }

    isFailure(): boolean {
      return !this._isSuccess;
    }

    getValue(): T {
      if (!this._isSuccess) throw new Error('Cannot get value from failed result');
      return this._value!;
    }

    getError(): E {
      if (this._isSuccess) throw new Error('Cannot get error from successful result');
      return this._error!;
    }

    map<U>(fn: (value: T) => U): Result<U, E> {
      if (this._isSuccess) {
        return Result.ok(fn(this._value!));
      }
      return Result.fail(this._error!);
    }

    flatMap<U>(fn: (value: T) => Result<U, E>): Result<U, E> {
      if (this._isSuccess) {
        return fn(this._value!);
      }
      return Result.fail(this._error!);
    }

    match<U>(onSuccess: (value: T) => U, onFailure: (error: E) => U): U {
      if (this._isSuccess) {
        return onSuccess(this._value!);
      }
      return onFailure(this._error!);
    }
  }
  ```

- Implement **Option<T>** type for nullable values:
  ```typescript
  // src/core/types/Option.ts
  export class Option<T> {
    private constructor(private readonly _value?: T) {}

    static some<T>(value: T): Option<T> {
      return new Option(value);
    }

    static none<T>(): Option<T> {
      return new Option<T>();
    }

    isSome(): boolean {
      return this._value !== undefined;
    }

    isNone(): boolean {
      return this._value === undefined;
    }

    unwrap(): T {
      if (this.isNone()) throw new Error('Cannot unwrap None');
      return this._value!;
    }

    unwrapOr(defaultValue: T): T {
      return this.isSome() ? this._value! : defaultValue;
    }

    map<U>(fn: (value: T) => U): Option<U> {
      return this.isSome() ? Option.some(fn(this._value!)) : Option.none();
    }
  }
  ```

- Create **DomainError** base class with error codes:
  ```typescript
  // src/core/errors/DomainError.ts
  export abstract class DomainError extends Error {
    constructor(
      public readonly code: string,
      message: string,
      public readonly context?: Record<string, unknown>
    ) {
      super(message);
      this.name = this.constructor.name;
      Error.captureStackTrace(this, this.constructor);
    }

    toJSON() {
      return {
        name: this.name,
        code: this.code,
        message: this.message,
        context: this.context
      };
    }
  }
  ```

- Add common error types:
  - ValidationError (invalid input)
  - NotFoundError (resource not found)
  - ConfigurationError (config issues)
  - PluginError (plugin-specific errors)

- Write comprehensive unit tests (100% coverage for type system)

---

### Task-0.2.2: Define core interfaces
**Estimate:** 2 hours  
**Commit:** `feat(core): define core abstractions (ILogger, ITracer, IEventBus)`

**Changes:**
- Create **ILogger** interface:
  ```typescript
  // src/core/interfaces/ILogger.ts
  export interface ILogger {
    debug(message: string, context?: Record<string, unknown>): void;
    info(message: string, context?: Record<string, unknown>): void;
    warn(message: string, context?: Record<string, unknown>): void;
    error(message: string, error?: Error, context?: Record<string, unknown>): void;
  }
  ```

- Create **ITracer** interface (OpenTelemetry-compatible):
  ```typescript
  // src/core/interfaces/ITracer.ts
  export interface ISpan {
    setAttribute(key: string, value: string | number | boolean): void;
    addEvent(name: string, attributes?: Record<string, unknown>): void;
    setStatus(status: 'ok' | 'error', message?: string): void;
    end(): void;
  }

  export interface ITracer {
    span<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T>;
    childSpan<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T>;
  }
  ```

- Create **IEventBus** interface:
  ```typescript
  // src/core/interfaces/IEventBus.ts
  export interface DomainEvent<T = unknown> {
    eventName: string;
    occurredAt: Date;
    payload: T;
  }

  export type EventHandler<T = unknown> = (event: DomainEvent<T>) => void | Promise<void>;

  export interface IEventBus {
    publish<T>(event: DomainEvent<T>): Promise<void>;
    subscribe<T>(eventName: string, handler: EventHandler<T>): void;
    unsubscribe<T>(eventName: string, handler: EventHandler<T>): void;
  }
  ```

- Create **IPlatformPaths** interface (basic implementation, enhanced in Phase 1):
  ```typescript
  // src/core/interfaces/IPlatformPaths.ts
  export interface IPlatformPaths {
    getConfigDir(): string;
    getDataDir(): string;
    getSkillsDir(): string;
    getTracesDir(): string;
    ensureDirectories(): Promise<void>;
  }
  ```

- Add JSDoc comments to all interfaces

---

### Task-0.2.3: Implement basic logger
**Estimate:** 2 hours  
**Commit:** `feat(core): implement ConsoleLogger with structured logging`

**Changes:**
- Create **ConsoleLogger** implementing ILogger:
  ```typescript
  // src/core/infrastructure/ConsoleLogger.ts
  import { ILogger } from '../interfaces/ILogger';

  export enum LogLevel {
    DEBUG = 0,
    INFO = 1,
    WARN = 2,
    ERROR = 3
  }

  export class ConsoleLogger implements ILogger {
    constructor(private readonly minLevel: LogLevel = LogLevel.INFO) {}

    debug(message: string, context?: Record<string, unknown>): void {
      if (this.minLevel <= LogLevel.DEBUG) {
        console.debug(this.format('DEBUG', message, context));
      }
    }

    info(message: string, context?: Record<string, unknown>): void {
      if (this.minLevel <= LogLevel.INFO) {
        console.info(this.format('INFO', message, context));
      }
    }

    warn(message: string, context?: Record<string, unknown>): void {
      if (this.minLevel <= LogLevel.WARN) {
        console.warn(this.format('WARN', message, context));
      }
    }

    error(message: string, error?: Error, context?: Record<string, unknown>): void {
      if (this.minLevel <= LogLevel.ERROR) {
        const errorContext = error ? { error: error.message, stack: error.stack } : {};
        console.error(this.format('ERROR', message, { ...context, ...errorContext }));
      }
    }

    private format(level: string, message: string, context?: Record<string, unknown>): string {
      const timestamp = new Date().toISOString();
      const contextStr = context ? ` ${JSON.stringify(context)}` : '';
      return `[${timestamp}] ${level}: ${message}${contextStr}`;
    }
  }
  ```

- Add configurable log level filtering
- Support structured context (key-value pairs)
- Unit tests with mocked console methods

---

### Task-0.2.4: Implement OpenTelemetry tracer
**Estimate:** 6 hours  
**Commit:** `feat(tracing): implement OpenTelemetry-based tracer with file export`

**Changes:**
- Install OpenTelemetry dependencies (already done in Task 0.1.1)

- Create **OpenTelemetryTracer** implementing ITracer:
  ```typescript
  // src/tracing/infrastructure/OpenTelemetryTracer.ts
  import { trace, context, Span as OTelSpan, SpanStatusCode } from '@opentelemetry/api';
  import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
  import { SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
  import { ITracer, ISpan } from '@core/interfaces/ITracer';

  class SpanWrapper implements ISpan {
    constructor(private readonly otelSpan: OTelSpan) {}

    setAttribute(key: string, value: string | number | boolean): void {
      this.otelSpan.setAttribute(key, value);
    }

    addEvent(name: string, attributes?: Record<string, unknown>): void {
      this.otelSpan.addEvent(name, attributes);
    }

    setStatus(status: 'ok' | 'error', message?: string): void {
      const code = status === 'ok' ? SpanStatusCode.OK : SpanStatusCode.ERROR;
      this.otelSpan.setStatus({ code, message });
    }

    end(): void {
      this.otelSpan.end();
    }
  }

  export class OpenTelemetryTracer implements ITracer {
    private tracer;

    constructor(
      serviceName: string,
      exporter: SpanExporter
    ) {
      const provider = new NodeTracerProvider({
        resource: new Resource({
          'service.name': serviceName,
          'service.version': '0.1.0'
        })
      });

      provider.addSpanProcessor(new SimpleSpanProcessor(exporter));
      provider.register();

      this.tracer = trace.getTracer(serviceName);
    }

    async span<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
      const otelSpan = this.tracer.startSpan(name);
      const span = new SpanWrapper(otelSpan);

      try {
        const result = await fn(span);
        span.setStatus('ok');
        return result;
      } catch (error) {
        span.setStatus('error', error instanceof Error ? error.message : 'Unknown error');
        throw error;
      } finally {
        span.end();
      }
    }

    async childSpan<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
      return context.with(trace.setSpan(context.active(), this.tracer.startActiveSpan(name)), async () => {
        return this.span(name, fn);
      });
    }
  }
  ```

- Create **FileTraceRepository** for JSONL export:
  ```typescript
  // src/tracing/infrastructure/FileTraceRepository.ts
  import { SpanExporter, ReadableSpan } from '@opentelemetry/sdk-trace-base';
  import { ExportResult, ExportResultCode } from '@opentelemetry/core';
  import fs from 'fs/promises';
  import path from 'path';

  export class FileSpanExporter implements SpanExporter {
    constructor(private readonly filePath: string) {}

    async export(spans: ReadableSpan[], resultCallback: (result: ExportResult) => void): Promise<void> {
      try {
        const lines = spans.map(span => JSON.stringify(this.spanToJSON(span))).join('\n') + '\n';
        await fs.appendFile(this.filePath, lines);
        resultCallback({ code: ExportResultCode.SUCCESS });
      } catch (error) {
        resultCallback({ code: ExportResultCode.FAILED, error });
      }
    }

    async shutdown(): Promise<void> {
      // No cleanup needed for file exporter
    }

    private spanToJSON(span: ReadableSpan) {
      return {
        traceId: span.spanContext().traceId,
        spanId: span.spanContext().spanId,
        parentSpanId: span.parentSpanId,
        name: span.name,
        startTime: span.startTime,
        endTime: span.endTime,
        attributes: span.attributes,
        events: span.events,
        status: span.status
      };
    }
  }
  ```

- Create tracing slice public API (src/tracing/index.ts)
- Unit tests with in-memory exporter
- Integration test writes traces to file

---

### Task-0.2.5: Create production-ready event bus
**Estimate:** 3 hours  
**Commit:** `feat(core): implement robust InMemoryEventBus with error handling`

**Changes:**
- Implement **InMemoryEventBus** with type-safe handlers:
  ```typescript
  // src/core/infrastructure/InMemoryEventBus.ts
  import { IEventBus, DomainEvent, EventHandler } from '../interfaces/IEventBus';
  import { ILogger } from '../interfaces/ILogger';

  export class InMemoryEventBus implements IEventBus {
    private handlers = new Map<string, Set<EventHandler>>();

    constructor(private readonly logger: ILogger) {}

    async publish<T>(event: DomainEvent<T>): Promise<void> {
      const handlers = this.handlers.get(event.eventName);
      
      if (!handlers || handlers.size === 0) {
        this.logger.debug(`No handlers for event: ${event.eventName}`);
        return;
      }

      this.logger.debug(`Publishing event: ${event.eventName}`, {
        handlerCount: handlers.size
      });

      // Execute handlers in parallel, but don't let one failure crash others
      const promises = Array.from(handlers).map(async (handler) => {
        try {
          await handler(event);
        } catch (error) {
          this.logger.error(
            `Event handler failed for ${event.eventName}`,
            error instanceof Error ? error : new Error(String(error)),
            { eventName: event.eventName }
          );
        }
      });

      await Promise.all(promises);
    }

    subscribe<T>(eventName: string, handler: EventHandler<T>): void {
      if (!this.handlers.has(eventName)) {
        this.handlers.set(eventName, new Set());
      }
      this.handlers.get(eventName)!.add(handler);
      this.logger.debug(`Subscribed to event: ${eventName}`);
    }

    unsubscribe<T>(eventName: string, handler: EventHandler<T>): void {
      const handlers = this.handlers.get(eventName);
      if (handlers) {
        handlers.delete(handler);
        this.logger.debug(`Unsubscribed from event: ${eventName}`);
      }
    }
  }
  ```

- Add async event handler support
- Error handling: don't let one handler crash others
- Unit tests for pub/sub behavior (15+ test cases)
- Performance test: 1000+ events/sec throughput

---

### Task-0.2.6: Implement basic PlatformPaths
**Estimate:** 2 hours  
**Commit:** `feat(core): implement basic PlatformPaths (enhanced in Phase 1)`

**Changes:**
- Create **PlatformPaths** implementing IPlatformPaths:
  ```typescript
  // src/core/infrastructure/PlatformPaths.ts
  import os from 'os';
  import path from 'path';
  import fs from 'fs/promises';
  import { IPlatformPaths } from '../interfaces/IPlatformPaths';

  export class PlatformPaths implements IPlatformPaths {
    private readonly homeDir = os.homedir();
    private readonly configDir = path.join(this.homeDir, '.openclaw-lite');

    getConfigDir(): string {
      return this.configDir;
    }

    getDataDir(): string {
      return path.join(this.configDir, 'data');
    }

    getSkillsDir(): string {
      return path.join(this.configDir, 'skills');
    }

    getTracesDir(): string {
      return path.join(this.configDir, 'traces');
    }

    async ensureDirectories(): Promise<void> {
      const dirs = [
        this.getConfigDir(),
        this.getDataDir(),
        this.getSkillsDir(),
        this.getTracesDir()
      ];

      for (const dir of dirs) {
        await fs.mkdir(dir, { recursive: true });
      }
    }
  }
  ```

- Note: This is basic implementation, Phase 1 enhances with:
  - Windows vs Linux paths (AppData vs ~/.config)
  - Template variable expansion
  - Process management
  - MCP server discovery

- Unit tests for directory creation

---

## PBI-0.3: Dependency Injection Container & Composition Root

**Goal:** Set up DI container and complete composition root for wiring all dependencies.

**Priority:** P0 (Critical)  
**Estimate:** 2-3 days

**Tasks:**

### Task-0.3.1: Install and configure tsyringe
**Estimate:** 1 hour  
**Commit:** `feat(composition): configure tsyringe DI container`

**Changes:**
- Dependencies already installed in Task 0.1.1 (tsyringe, reflect-metadata)
- Create **Container** wrapper:
  ```typescript
  // src/composition/Container.ts
  import 'reflect-metadata';
  import { container as tsyringeContainer, InjectionToken } from 'tsyringe';

  export class Container {
    private static instance = tsyringeContainer;

    static register<T>(token: InjectionToken<T>, provider: new (...args: any[]) => T): void {
      this.instance.register(token, { useClass: provider });
    }

    static registerSingleton<T>(token: InjectionToken<T>, provider: new (...args: any[]) => T): void {
      this.instance.registerSingleton(token, provider);
    }

    static registerInstance<T>(token: InjectionToken<T>, instance: T): void {
      this.instance.registerInstance(token, instance);
    }

    static resolve<T>(token: InjectionToken<T>): T {
      return this.instance.resolve(token);
    }

    static reset(): void {
      this.instance.clearInstances();
    }
  }

  export const Tokens = {
    // Core
    ILogger: Symbol.for('ILogger'),
    ITracer: Symbol.for('ITracer'),
    IEventBus: Symbol.for('IEventBus'),
    IPlatformPaths: Symbol.for('IPlatformPaths'),
    
    // Configuration
    AppConfig: Symbol.for('AppConfig'),
    
    // Plugins
    IPluginRepository: Symbol.for('IPluginRepository'),
    PluginOrchestrator: Symbol.for('PluginOrchestrator'),
    
    // Agent
    IAgentSession: Symbol.for('IAgentSession'),
    AgentOrchestrator: Symbol.for('AgentOrchestrator'),
    
    // Tools
    IToolRegistry: Symbol.for('IToolRegistry'),
    ToolExecutor: Symbol.for('ToolExecutor')
  };
  ```

---

### Task-0.3.2: Create composition root structure
**Estimate:** 4 hours  
**Commit:** `feat(composition): implement modular composition root with slice registration`

**Changes:**
- Create **registerCore()** for core services:
  ```typescript
  // src/composition/registerCore.ts
  import { Container, Tokens } from './Container';
  import { ILogger } from '@core/interfaces/ILogger';
  import { ITracer } from '@core/interfaces/ITracer';
  import { IEventBus } from '@core/interfaces/IEventBus';
  import { IPlatformPaths } from '@core/interfaces/IPlatformPaths';
  import { ConsoleLogger, LogLevel } from '@core/infrastructure/ConsoleLogger';
  import { InMemoryEventBus } from '@core/infrastructure/InMemoryEventBus';
  import { PlatformPaths } from '@core/infrastructure/PlatformPaths';

  export function registerCore(logLevel: LogLevel = LogLevel.INFO): void {
    // Logger (singleton)
    const logger = new ConsoleLogger(logLevel);
    Container.registerInstance<ILogger>(Tokens.ILogger, logger);

    // Event Bus (singleton)
    const eventBus = new InMemoryEventBus(logger);
    Container.registerInstance<IEventBus>(Tokens.IEventBus, eventBus);

    // Platform Paths (singleton)
    const platformPaths = new PlatformPaths();
    Container.registerInstance<IPlatformPaths>(Tokens.IPlatformPaths, platformPaths);
  }
  ```

- Create **registerTracing()** for tracing slice:
  ```typescript
  // src/composition/registerTracing.ts
  import { Container, Tokens } from './Container';
  import { ITracer } from '@core/interfaces/ITracer';
  import { IPlatformPaths } from '@core/interfaces/IPlatformPaths';
  import { OpenTelemetryTracer } from '@tracing/infrastructure/OpenTelemetryTracer';
  import { FileSpanExporter } from '@tracing/infrastructure/FileTraceRepository';
  import path from 'path';

  export function registerTracing(): void {
    const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
    const tracesDir = platformPaths.getTracesDir();
    const traceFile = path.join(tracesDir, `traces-${Date.now()}.jsonl`);

    const exporter = new FileSpanExporter(traceFile);
    const tracer = new OpenTelemetryTracer('openclaw-lite', exporter);
    
    Container.registerInstance<ITracer>(Tokens.ITracer, tracer);
  }
  ```

- Create **registerPlugins()** (placeholder for now, completed in PBI-0.5):
  ```typescript
  // src/composition/registerPlugins.ts
  import { Container, Tokens } from './Container';
  // Imports added in PBI-0.5

  export function registerPlugins(): void {
    // Plugin repository, commands, queries, orchestrator
    // Implementation in PBI-0.5
  }
  ```

- Create similar placeholders for registerAgent(), registerTools()

- Create **bootstrap()** main entry point:
  ```typescript
  // src/composition/bootstrap.ts
  import { Container } from './Container';
  import { registerCore } from './registerCore';
  import { registerTracing } from './registerTracing';
  import { registerPlugins } from './registerPlugins';
  import { registerAgent } from './registerAgent';
  import { registerTools } from './registerTools';
  import { AppConfig } from '@core/config/AppConfig';
  import { LogLevel } from '@core/infrastructure/ConsoleLogger';

  export async function bootstrap(config?: AppConfig): Promise<void> {
    // 1. Register core services
    const logLevel = config?.logging?.level || LogLevel.INFO;
    registerCore(logLevel);

    // 2. Ensure directories exist
    const platformPaths = Container.resolve(Tokens.IPlatformPaths);
    await platformPaths.ensureDirectories();

    // 3. Register tracing
    registerTracing();

    // 4. Register slices
    registerPlugins();
    registerTools();
    registerAgent();

    // 5. Initialize event handlers (cross-slice communication)
    await initializeEventHandlers();
  }

  async function initializeEventHandlers(): Promise<void> {
    const eventBus = Container.resolve(Tokens.IEventBus);
    
    // Example: Subscribe to PluginLoadedEvent
    // Implementation in respective slices
  }

  export function shutdown(): void {
    Container.reset();
  }
  ```

---

### Task-0.3.3: Create test helpers for DI
**Estimate:** 2 hours  
**Commit:** `test: create DI test utilities and mocks`

**Changes:**
- Create **TestContainer** helper:
  ```typescript
  // tests/helpers/TestContainer.ts
  import { Container, Tokens } from '@/composition/Container';
  import { ILogger } from '@core/interfaces/ILogger';
  import { ITracer } from '@core/interfaces/ITracer';
  import { IEventBus } from '@core/interfaces/IEventBus';

  // Mock implementations
  class MockLogger implements ILogger {
    debug = vi.fn();
    info = vi.fn();
    warn = vi.fn();
    error = vi.fn();
  }

  class MockTracer implements ITracer {
    span = vi.fn(async (name, fn) => {
      const mockSpan = {
        setAttribute: vi.fn(),
        addEvent: vi.fn(),
        setStatus: vi.fn(),
        end: vi.fn()
      };
      return fn(mockSpan);
    });
    
    childSpan = vi.fn(async (name, fn) => this.span(name, fn));
  }

  class MockEventBus implements IEventBus {
    publish = vi.fn();
    subscribe = vi.fn();
    unsubscribe = vi.fn();
  }

  export class TestContainer {
    static setup(): void {
      Container.reset();
      
      // Register mocks
      Container.registerInstance(Tokens.ILogger, new MockLogger());
      Container.registerInstance(Tokens.ITracer, new MockTracer());
      Container.registerInstance(Tokens.IEventBus, new MockEventBus());
    }

    static teardown(): void {
      Container.reset();
    }

    static getMockLogger(): MockLogger {
      return Container.resolve(Tokens.ILogger) as MockLogger;
    }

    static getMockTracer(): MockTracer {
      return Container.resolve(Tokens.ITracer) as MockTracer;
    }

    static getMockEventBus(): MockEventBus {
      return Container.resolve(Tokens.IEventBus) as MockEventBus;
    }
  }
  ```

- Create shared test setup file:
  ```typescript
  // tests/setup.ts
  import { beforeEach, afterEach } from 'vitest';
  import { TestContainer } from './helpers/TestContainer';

  beforeEach(() => {
    TestContainer.setup();
  });

  afterEach(() => {
    TestContainer.teardown();
  });
  ```

- Add to vitest.config.ts: `setupFiles: ['./tests/setup.ts']`

---

### Task-0.3.4: Write unit tests for DI setup
**Estimate:** 2 hours  
**Commit:** `test(composition): add DI container unit tests`

**Changes:**
- Test suite: tests/unit/composition/Container.test.ts
- Test cases:
  - Container can resolve registered services
  - Singleton vs transient lifetimes work correctly
  - Constructor injection works
  - Interface → implementation binding
  - Multiple registrations (last wins)
  - Reset clears instances

---

## PBI-0.4: Copilot SDK Integration (Basic)

**Goal:** Integrate GitHub Copilot SDK for basic LLM session management with model configuration.

**Priority:** P0 (Critical)  
**Estimate:** 3 days

**Tasks:**

### Task-0.4.1: Add Copilot SDK dependencies
**Estimate:** 1 hour  
**Commit:** `deps: add GitHub Copilot SDK and peer dependencies`

**Changes:**
- Already installed in Task 0.1.1: `@github/copilot-sdk`
- Research SDK documentation
- Document SDK API patterns in comments
- Create type definitions for SDK wrapping

---

### Task-0.4.2: Create Copilot client interface
**Estimate:** 2 hours  
**Commit:** `feat(agent): define Copilot client abstractions`

**Changes:**
- Define **ICopilotClient** interface:
  ```typescript
  // src/agent/domain/interfaces/ICopilotClient.ts
  import { Result } from '@core/types/Result';

  export interface SessionConfig {
    model: string;                    // e.g., 'gpt-5', 'claude-sonnet-4'
    temperature?: number;              // 0.0 - 1.0
    maxTokens?: number;                // Max response tokens
    systemPrompt?: string;             // System instructions
    tools?: ToolDefinition[];          // Available tools
  }

  export interface Message {
    role: 'user' | 'assistant' | 'system';
    content: string;
  }

  export interface ToolCall {
    id: string;
    name: string;
    parameters: Record<string, unknown>;
  }

  export interface AssistantResponse {
    content: string;
    toolCalls?: ToolCall[];
    finishReason: 'stop' | 'length' | 'tool_calls';
  }

  export interface CopilotError {
    code: string;
    message: string;
    statusCode?: number;
  }

  export interface ICopilotClient {
    createSession(config: SessionConfig): Promise<Result<string, CopilotError>>;
    sendMessage(sessionId: string, message: Message): Promise<Result<AssistantResponse, CopilotError>>;
    closeSession(sessionId: string): Promise<Result<void, CopilotError>>;
  }
  ```

---

### Task-0.4.3: Implement CopilotClient wrapper
**Estimate:** 5 hours  
**Commit:** `feat(agent): implement CopilotClient wrapper with error handling`

**Changes:**
- Create **CopilotClient** implementing ICopilotClient:
  ```typescript
  // src/agent/infrastructure/CopilotClient.ts
  import { Client as CopilotSDK } from '@github/copilot-sdk';
  import { ICopilotClient, SessionConfig, Message, AssistantResponse, CopilotError } from '../domain/interfaces/ICopilotClient';
  import { Result } from '@core/types/Result';
  import { ILogger } from '@core/interfaces/ILogger';
  import { ITracer } from '@core/interfaces/ITracer';

  export class CopilotClient implements ICopilotClient {
    private sdk: CopilotSDK;
    private sessions = new Map<string, any>();

    constructor(
      private readonly logger: ILogger,
      private readonly tracer: ITracer
    ) {
      this.sdk = new CopilotSDK();
    }

    async createSession(config: SessionConfig): Promise<Result<string, CopilotError>> {
      return this.tracer.span('CopilotClient.createSession', async (span) => {
        span.setAttribute('model', config.model);
        
        try {
          const session = await this.sdk.createSession({
            model: config.model,
            temperature: config.temperature ?? 0.7,
            maxTokens: config.maxTokens ?? 4096,
            systemPrompt: config.systemPrompt,
            tools: config.tools
          });

          const sessionId = session.id;
          this.sessions.set(sessionId, session);
          
          this.logger.info('Copilot session created', { sessionId, model: config.model });
          span.setAttribute('sessionId', sessionId);
          
          return Result.ok(sessionId);
        } catch (error) {
          const copilotError = this.toCopilotError(error);
          this.logger.error('Failed to create Copilot session', error, { model: config.model });
          span.setStatus('error', copilotError.message);
          return Result.fail(copilotError);
        }
      });
    }

    async sendMessage(sessionId: string, message: Message): Promise<Result<AssistantResponse, CopilotError>> {
      return this.tracer.span('CopilotClient.sendMessage', async (span) => {
        span.setAttribute('sessionId', sessionId);
        span.setAttribute('messageRole', message.role);

        const session = this.sessions.get(sessionId);
        if (!session) {
          const error: CopilotError = { code: 'SESSION_NOT_FOUND', message: 'Session not found' };
          return Result.fail(error);
        }

        try {
          const response = await session.sendMessage(message);
          
          const assistantResponse: AssistantResponse = {
            content: response.content,
            toolCalls: response.toolCalls,
            finishReason: response.finishReason
          };

          this.logger.debug('Received Copilot response', { 
            sessionId, 
            finishReason: assistantResponse.finishReason,
            hasToolCalls: !!assistantResponse.toolCalls 
          });

          return Result.ok(assistantResponse);
        } catch (error) {
          const copilotError = this.toCopilotError(error);
          this.logger.error('Failed to send message', error, { sessionId });
          span.setStatus('error', copilotError.message);
          return Result.fail(copilotError);
        }
      });
    }

    async closeSession(sessionId: string): Promise<Result<void, CopilotError>> {
      const session = this.sessions.get(sessionId);
      if (!session) {
        const error: CopilotError = { code: 'SESSION_NOT_FOUND', message: 'Session not found' };
        return Result.fail(error);
      }

      try {
        await session.close();
        this.sessions.delete(sessionId);
        this.logger.info('Copilot session closed', { sessionId });
        return Result.ok(undefined);
      } catch (error) {
        const copilotError = this.toCopilotError(error);
        return Result.fail(copilotError);
      }
    }

    private toCopilotError(error: unknown): CopilotError {
      if (error instanceof Error) {
        return {
          code: 'SDK_ERROR',
          message: error.message
        };
      }
      return {
        code: 'UNKNOWN_ERROR',
        message: String(error)
      };
    }
  }
  ```

- Add connection management
- Implement retry logic (exponential backoff)
- Handle rate limits

---

### Task-0.4.4: Add model configuration support
**Estimate:** 2 hours  
**Commit:** `feat(config): add model configuration to agent config`

**Changes:**
- Enhance AppConfig with model configuration:
  ```typescript
  // src/core/config/AppConfig.ts
  export interface ModelConfig {
    defaultModel: string;              // e.g., 'gpt-5'
    temperature: number;               // 0.0 - 1.0
    maxTokens: number;                 // Max response tokens
    availableModels: string[];         // List of supported models
  }

  export interface AgentConfig {
    model: ModelConfig;
    systemPromptPath?: string;         // Path to custom system prompt
  }

  export interface AppConfig {
    agent: AgentConfig;
    logging: LoggingConfig;
    plugins: PluginConfig;
    tracing: TracingConfig;
  }
  ```

- Update default config template:
  ```json
  {
    "agent": {
      "model": {
        "defaultModel": "gpt-5",
        "temperature": 0.7,
        "maxTokens": 4096,
        "availableModels": ["gpt-5", "claude-sonnet-4"]
      }
    }
  }
  ```

- Load model config in bootstrap
- Pass to CopilotClient

---

### Task-0.4.5: Write integration tests with mock SDK
**Estimate:** 3 hours  
**Commit:** `test(agent): add Copilot client integration tests`

**Changes:**
- Create **MockCopilotSDK** for testing:
  ```typescript
  // tests/helpers/MockCopilotSDK.ts
  export class MockCopilotSDK {
    createSession = vi.fn(async (config) => ({
      id: 'mock-session-id',
      sendMessage: vi.fn(async (message) => ({
        content: 'Mock response',
        finishReason: 'stop'
      })),
      close: vi.fn()
    }));
  }
  ```

- Test suite: tests/integration/agent/CopilotClient.test.ts
- Test cases:
  - Session creation success
  - Session creation failure (network error)
  - Message sending and receiving
  - Tool calls in response
  - Session close
  - Error handling and retries

---

(Continuing with remaining PBIs in next sections...)

## PBI-0.5: Plugin System Foundation

**Goal:** Implement filesystem-based plugin discovery and loading with validation.

**Priority:** P0 (Critical)  
**Estimate:** 5 days

**Tasks:** (Same structure as original Phase 0, no changes needed here)

### Task-0.5.1 through Task-0.5.6
(Content identical to original Phase 0 PBI-0.5 tasks - no changes required)

---

## PBI-0.6 through PBI-0.13

(Content largely identical to original Phase 0, with minor references to enhanced foundation)

---

## PBI-0.10: Configuration System (ENHANCED)

**Goal:** Support comprehensive configuration with template expansion and environment variables.

**Priority:** P0 (Critical)  
**Estimate:** 3 days (increased from 2 days)

**Tasks:**

### Task-0.10.1: Define complete configuration schema
**Estimate:** 3 hours  
**Commit:** `feat(config): define complete configuration schema with validation`

**Changes:**
- Create comprehensive **AppConfig** interface:
  ```typescript
  // src/core/config/AppConfig.ts
  import { z } from 'zod';

  // Zod schemas for validation
  export const LoggingConfigSchema = z.object({
    level: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    file: z.string().optional()
  });

  export const ModelConfigSchema = z.object({
    defaultModel: z.string().default('gpt-5'),
    temperature: z.number().min(0).max(1).default(0.7),
    maxTokens: z.number().positive().default(4096),
    availableModels: z.array(z.string()).default(['gpt-5', 'claude-sonnet-4'])
  });

  export const AgentConfigSchema = z.object({
    model: ModelConfigSchema,
    systemPromptPath: z.string().optional()
  });

  export const PluginConfigSchema = z.object({
    searchPaths: z.array(z.string()).default(['{CONFIG_DIR}/skills']),
    enabled: z.array(z.string()).optional(),  // Optional whitelist
    disabled: z.array(z.string()).default([]) // Optional blacklist
  });

  export const TracingConfigSchema = z.object({
    enabled: z.boolean().default(true),
    outputDir: z.string().default('{CONFIG_DIR}/traces'),
    serviceName: z.string().default('openclaw-lite')
  });

  export const AppConfigSchema = z.object({
    logging: LoggingConfigSchema,
    agent: AgentConfigSchema,
    plugins: PluginConfigSchema,
    tracing: TracingConfigSchema
  });

  // TypeScript types inferred from schemas
  export type LoggingConfig = z.infer<typeof LoggingConfigSchema>;
  export type ModelConfig = z.infer<typeof ModelConfigSchema>;
  export type AgentConfig = z.infer<typeof AgentConfigSchema>;
  export type PluginConfig = z.infer<typeof PluginConfigSchema>;
  export type TracingConfig = z.infer<typeof TracingConfigSchema>;
  export type AppConfig = z.infer<typeof AppConfigSchema>;
  ```

- Document all configuration options in CONFIGURATION_ARCHITECTURE.md
- Define precedence rules: defaults → config file → env vars → CLI flags

---

### Task-0.10.2: Implement configuration loader with template expansion
**Estimate:** 5 hours  
**Commit:** `feat(config): implement ConfigLoader with template and env var expansion`

**Changes:**
- Create **ConfigLoader** with full template support:
  ```typescript
  // src/core/config/ConfigLoader.ts
  import fs from 'fs/promises';
  import path from 'path';
  import { AppConfig, AppConfigSchema } from './AppConfig';
  import { IPlatformPaths } from '../interfaces/IPlatformPaths';
  import { Result } from '../types/Result';
  import { ConfigurationError } from '../errors/ConfigurationError';

  export class ConfigLoader {
    constructor(private readonly platformPaths: IPlatformPaths) {}

    async load(configPath?: string): Promise<Result<AppConfig, ConfigurationError>> {
      try {
        // 1. Determine config file path
        const filePath = configPath || path.join(
          this.platformPaths.getConfigDir(),
          'config.json'
        );

        // 2. Check if file exists
        let configData: any = {};
        try {
          const content = await fs.readFile(filePath, 'utf-8');
          configData = JSON.parse(content);
        } catch (error) {
          // If file doesn't exist, use defaults
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
            throw error;
          }
        }

        // 3. Expand template variables
        configData = this.expandTemplates(configData);

        // 4. Apply environment variable overrides
        configData = this.applyEnvOverrides(configData);

        // 5. Validate with Zod schema
        const validated = AppConfigSchema.parse(configData);

        return Result.ok(validated);
      } catch (error) {
        const configError = new ConfigurationError(
          'CONFIG_LOAD_ERROR',
          'Failed to load configuration',
          { error: error instanceof Error ? error.message : String(error) }
        );
        return Result.fail(configError);
      }
    }

    private expandTemplates(obj: any): any {
      if (typeof obj === 'string') {
        return this.expandString(obj);
      } else if (Array.isArray(obj)) {
        return obj.map(item => this.expandTemplates(item));
      } else if (typeof obj === 'object' && obj !== null) {
        const result: any = {};
        for (const [key, value] of Object.entries(obj)) {
          result[key] = this.expandTemplates(value);
        }
        return result;
      }
      return obj;
    }

    private expandString(str: string): string {
      // Expand {VARIABLE} - template variables
      str = str.replace(/\{(\w+)\}/g, (match, varName) => {
        switch (varName) {
          case 'CONFIG_DIR':
            return this.platformPaths.getConfigDir();
          case 'DATA_DIR':
            return this.platformPaths.getDataDir();
          case 'SKILLS_DIR':
            return this.platformPaths.getSkillsDir();
          case 'TRACES_DIR':
            return this.platformPaths.getTracesDir();
          case 'HOME':
            return require('os').homedir();
          default:
            return match; // Leave unchanged if unknown
        }
      });

      // Expand ${ENV_VAR} - environment variables
      str = str.replace(/\$\{(\w+)\}/g, (match, varName) => {
        return process.env[varName] || match;
      });

      return str;
    }

    private applyEnvOverrides(config: any): any {
      // Apply environment variable overrides
      // Example: OPENCLAW_AGENT_MODEL_DEFAULT_MODEL overrides agent.model.defaultModel
      
      const envPrefix = 'OPENCLAW_';
      
      for (const [key, value] of Object.entries(process.env)) {
        if (!key.startsWith(envPrefix)) continue;
        
        const configPath = key
          .substring(envPrefix.length)
          .toLowerCase()
          .split('_');
        
        this.setNestedValue(config, configPath, value);
      }

      return config;
    }

    private setNestedValue(obj: any, path: string[], value: any): void {
      let current = obj;
      for (let i = 0; i < path.length - 1; i++) {
        const key = path[i];
        if (!(key in current)) {
          current[key] = {};
        }
        current = current[key];
      }
      current[path[path.length - 1]] = value;
    }

    async generateDefault(outputPath?: string): Promise<void> {
      const defaultConfig = AppConfigSchema.parse({});
      
      const filePath = outputPath || path.join(
        this.platformPaths.getConfigDir(),
        'config.json'
      );

      await fs.writeFile(
        filePath,
        JSON.stringify(defaultConfig, null, 2),
        'utf-8'
      );
    }
  }
  ```

- Support template variables: {CONFIG_DIR}, {DATA_DIR}, {SKILLS_DIR}, {TRACES_DIR}, {HOME}
- Support env vars: ${ENV_VAR}
- Validate with Zod schemas
- Generate default config on first run

---

### Task-0.10.3: Create default config file template
**Estimate:** 1 hour  
**Commit:** `feat(config): add default config.json template with documentation`

**Changes:**
- Create config/default.config.json:
  ```json
  {
    "$schema": "./config.schema.json",
    "logging": {
      "level": "info",
      "file": "{CONFIG_DIR}/logs/openclaw-lite.log"
    },
    "agent": {
      "model": {
        "defaultModel": "gpt-5",
        "temperature": 0.7,
        "maxTokens": 4096,
        "availableModels": ["gpt-5", "claude-sonnet-4"]
      },
      "systemPromptPath": "{CONFIG_DIR}/system-prompt.txt"
    },
    "plugins": {
      "searchPaths": [
        "{SKILLS_DIR}",
        "{HOME}/.openclaw/skills"
      ],
      "enabled": [],
      "disabled": []
    },
    "tracing": {
      "enabled": true,
      "outputDir": "{TRACES_DIR}",
      "serviceName": "openclaw-lite"
    }
  }
  ```

- Generate JSON schema for editor autocompletion
- Add inline comments explaining each option (using JSON5 if needed)
- Include examples for common setups

---

### Task-0.10.4: Integrate config with bootstrap
**Estimate:** 2 hours  
**Commit:** `feat(composition): integrate configuration loading into bootstrap`

**Changes:**
- Update bootstrap() to load config early:
  ```typescript
  // src/composition/bootstrap.ts
  export async function bootstrap(configPath?: string): Promise<void> {
    // 1. Register core services (minimal logger for config loading)
    registerCore(LogLevel.INFO);

    // 2. Ensure directories exist
    const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
    await platformPaths.ensureDirectories();

    // 3. Load configuration
    const configLoader = new ConfigLoader(platformPaths);
    const configResult = await configLoader.load(configPath);
    
    if (configResult.isFailure()) {
      throw configResult.getError();
    }
    
    const config = configResult.getValue();
    Container.registerInstance(Tokens.AppConfig, config);

    // 4. Re-register core services with config (update log level)
    registerCore(config.logging.level);

    // 5. Register tracing with config
    registerTracing(config.tracing);

    // 6. Register slices
    registerPlugins(config.plugins);
    registerTools();
    registerAgent(config.agent);

    // ... rest of bootstrap
  }
  ```

- Support --config CLI flag
- Handle config validation errors gracefully
- Generate default config if missing

---

### Task-0.10.5: Write configuration tests
**Estimate:** 2 hours  
**Commit:** `test(config): add comprehensive configuration loading tests`

**Changes:**
- Test suite: tests/unit/config/ConfigLoader.test.ts
- Test cases:
  - Load valid config file
  - Load invalid config (validation errors)
  - Template variable expansion ({CONFIG_DIR}, etc.)
  - Environment variable expansion (${ENV_VAR})
  - Environment variable overrides
  - Missing config file (uses defaults)
  - Default config generation

---

## PBI-0.14: Integration & Polish (ENHANCED)

**Goal:** Integrate all components, polish MVP, and prepare for Phase 1 handoff.

**Priority:** P0 (Critical)  
**Estimate:** 3-4 days (increased to include handoff preparation)

**Tasks:**

### Task-0.14.1 through Task-0.14.4
(Content same as original Phase 0)

---

### Task-0.14.5: Prepare Phase 0 handoff artifacts
**Estimate:** 4 hours  
**Commit:** `docs: prepare Phase 0 completion artifacts`

**Changes:**
- Create **PHASE_0_SUMMARY.md**:
  - What was delivered
  - Architecture decisions made
  - Known limitations
  - Performance baselines
  - Lessons learned

- Create **KNOWN_ISSUES.md**:
  - P2/P3 bugs deferred to Phase 1
  - Technical debt notes
  - Platform-specific quirks

- Record performance baselines:
  - Startup time: <2s
  - Plugin loading: <500ms for 10 plugins
  - Tool execution overhead: <100ms
  - Memory baseline: <200MB

- Create demo video (5-10 minutes):
  - Show agent startup
  - Load plugins
  - Execute conversation with tool use
  - View generated traces

---

## 🎯 Phase 0 Completion Checklist

Before starting Phase 1, verify the following:

### ✅ Functional Completeness
- [ ] All Phase 0 PBIs marked complete
- [ ] All acceptance criteria met for each PBI
- [ ] MVP success criteria achieved:
  - [ ] Agent can load 1+ plugins from filesystem
  - [ ] Agent can execute conversation using Copilot SDK
  - [ ] Agent can call tools from loaded plugins
  - [ ] CLI works for basic operations
  - [ ] Configuration system with template expansion operational
  - [ ] OpenTelemetry tracing writes to file
  - [ ] Event bus enables cross-slice communication

### ✅ Testing & Quality
- [ ] All unit tests passing (100% of test suite)
- [ ] All integration tests passing
- [ ] End-to-end test passing
- [ ] Code coverage ≥ 80% for functional core
- [ ] No P0/P1 bugs remaining
- [ ] Code reviewed by another developer
- [ ] ESLint passes with no errors
- [ ] TypeScript compiles with no errors

### ✅ Cross-Platform Validation
- [ ] Tests pass on Linux (if applicable)
- [ ] Tests pass on Windows (if applicable)
- [ ] Platform-specific paths work correctly
- [ ] Examples work on fresh installations

### ✅ Documentation
- [ ] README.md complete with installation instructions
- [ ] Architecture documentation up-to-date
- [ ] Plugin development guide complete
- [ ] API documentation generated (TypeDoc)
- [ ] All master strategy documents created:
  - [ ] TESTING_STRATEGY.md
  - [ ] DOCUMENTATION_STANDARDS.md
  - [ ] CONFIGURATION_ARCHITECTURE.md
- [ ] Examples directory populated
- [ ] CHANGELOG.md updated with Phase 0 features

### ✅ Performance Baselines
- [ ] Startup time measured and recorded
- [ ] Plugin loading time measured
- [ ] Tool execution overhead measured
- [ ] Memory usage baseline recorded
- [ ] Baselines documented for Phase 1+ comparison

### ✅ Configuration & Deployment
- [ ] Default config.json template created
- [ ] Config validation working
- [ ] Template expansion working
- [ ] Environment variable overrides working
- [ ] Can run `npm install && npm run build && npm start` successfully

### ✅ Handoff Artifacts
- [ ] PHASE_0_SUMMARY.md created
- [ ] KNOWN_ISSUES.md created
- [ ] Performance baseline data collected
- [ ] Demo video recorded (optional but recommended)
- [ ] Phase 1 team briefed on Phase 0 deliverables

### ✅ Phase 1 Readiness
- [ ] Foundation work complete (no rework needed in Phase 1)
- [ ] Vertical slice architecture validated
- [ ] DI container patterns established
- [ ] OpenTelemetry tracing foundation ready for instrumentation
- [ ] Configuration system ready for extension
- [ ] Event bus ready for MCP integration events
- [ ] No architectural changes needed for Phase 1

---

## 📊 Task Dependency Map

```
PBI-0.1 (Foundation - ENHANCED)
  └─> PBI-0.2 (Core Infrastructure - ENHANCED)
      ├─> PBI-0.3 (DI Container)
      │   ├─> PBI-0.4 (Copilot SDK - ENHANCED)
      │   │   └─> PBI-0.7 (Agent Session)
      │   │       └─> PBI-0.8 (Tools)
      │   │           └─> PBI-0.14 (Integration)
      │   ├─> PBI-0.5 (Plugin Foundation)
      │   │   └─> PBI-0.6 (Plugin Orchestrator)
      │   │       └─> PBI-0.8 (Tools)
      │   └─> PBI-0.9 (CLI)
      │       └─> PBI-0.14 (Integration)
      ├─> PBI-0.10 (Configuration - ENHANCED)
      │   └─> PBI-0.14 (Integration)
      ├─> PBI-0.11 (Error Handling)
      │   └─> PBI-0.14 (Integration)
      └─> PBI-0.12 (Testing)
          └─> PBI-0.13 (Documentation - ENHANCED)
              └─> PBI-0.14 (Integration & Handoff)
```

## 🎯 Critical Path

1. **Foundation** (Enhanced) → Core Infrastructure (OpenTelemetry) → DI Container *(Week 1)*
2. **Copilot SDK** (with model config) → Agent Session *(Week 1-2)*
3. **Plugin System** → Plugin Orchestrator → Tools *(Week 2)*
4. **CLI** + Configuration (Enhanced with templates) *(Week 2-3)*
5. **Integration** + Testing + Documentation + Handoff *(Week 3-4)*

---

## 📈 Success Metrics

### Code Quality
- **Test Coverage:** ≥ 80% for functional core
- **Type Safety:** Zero `any` types (except external APIs)
- **Linting:** Zero ESLint errors
- **Documentation:** JSDoc for all public APIs

### Performance
- **Startup Time:** <2 seconds (cold start)
- **Plugin Discovery:** <500ms for 10 plugins
- **Tool Execution:** <100ms overhead (excluding tool logic)
- **Memory Baseline:** <200MB

### Functionality
- **Plugins:** Can load 10+ plugins simultaneously
- **Tools:** Can register 50+ tools from plugins
- **Tracing:** All operations traced with <5% performance impact
- **Configuration:** Template expansion and env var overrides working

---

## 🔄 Changes from Original Phase 0

### Added (Merged from Phase 1):
- ✅ Complete vertical slice architecture (not just basic structure)
- ✅ Full DI container with composition root
- ✅ OpenTelemetry-based tracing (not NoOpTracer)
- ✅ Full configuration system with template expansion
- ✅ Production-ready event bus
- ✅ Master strategy documents (Testing, Docs, Config)
- ✅ Phase handoff checklist

### Enhanced:
- ✅ PBI-0.1: Now includes complete architecture setup
- ✅ PBI-0.2: OpenTelemetry tracer instead of NoOpTracer
- ✅ PBI-0.4: Added model configuration support
- ✅ PBI-0.10: Full template expansion and validation
- ✅ PBI-0.14: Added handoff preparation

### Timeline:
- Original: 2-3 weeks
- Revised: 3-4 weeks (+1 week for foundation consolidation)
- **Rationale:** Doing foundation right from the start saves rework in Phase 1

---

## 🚀 What Phase 1 Will NOT Duplicate

Phase 1 (revised) should **extend** (not replace) Phase 0 deliverables:

### Phase 1 Focus:
- ✅ Platform abstraction enhancement (Windows-specific paths, process management)
- ✅ MCP integration layer
- ✅ Plugin hot-reload capability
- ✅ Cross-platform testing and CI

### Phase 1 Will NOT:
- ❌ Re-implement project foundation (already production-ready)
- ❌ Re-implement configuration system (already has template expansion)
- ❌ Re-implement tracing infrastructure (already OpenTelemetry-based)
- ❌ Re-implement event bus (already production-ready)

---

## 📝 Risk Mitigation

| Risk | Mitigation |
|------|------------|
| Copilot SDK complexity | Prototype SDK integration early (PBI-0.4) |
| Plugin loading issues | Simple filesystem-only approach for MVP |
| DI container overhead | Use lightweight tsyringe, document patterns |
| Test coverage gaps | Follow FCIS pattern, write tests alongside code |
| Scope creep | Defer sub-agents, MCP, advanced memory to Phase 1+ |
| Template expansion bugs | Comprehensive unit tests for all template patterns |
| OpenTelemetry learning curve | Focus on basic tracing first, advanced features in Phase 4 |

---

## 🎓 Out of Scope for Phase 0

The following are **explicitly excluded** from Phase 0 and deferred to later phases:

- ❌ Sub-agent spawning and orchestration (Phase 2)
- ❌ MCP (Model Context Protocol) integration (Phase 1)
- ❌ Memory/semantic search with DuckDB (Phase 3)
- ❌ Advanced OpenTelemetry instrumentation (Phase 4)
- ❌ Plugin hot-reload (Phase 1)
- ❌ NPM plugin distribution (Phase 5)
- ❌ Advanced context management (Phase 5)
- ❌ Windows-specific platform enhancements (Phase 1)
- ❌ Cross-platform CI (Phase 1)

---

**Next Steps:**
1. Review and approve this revised plan
2. Create GitHub issues for each PBI
3. Break PBIs into tasks in project board
4. Begin implementation with PBI-0.1 (Enhanced Foundation)
5. Use this plan as handoff document for Phase 1

---

**Status:** ✅ Phase 0 revised plan complete and ready for implementation  
**Date:** 2026-02-20  
**Revision:** Based on PROJECT_PLAN_REVIEW.md findings  
**Approved by:** [Pending]

---

## 📚 Appendix: Quick Reference

### Key Commands

```bash
# Development
npm run dev

# Build
npm run build

# Test
npm test
npm run test:unit
npm run test:integration
npm run test:e2e
npm run test:coverage

# Lint
npm run lint
npm run lint:fix

# Format
npm run format

# Start
npm start

# Generate default config
npm run config:generate
```

### Key Files

| File | Purpose |
|------|---------|
| `src/index.ts` | Main entry point |
| `src/composition/bootstrap.ts` | DI container setup |
| `src/composition/registerCore.ts` | Core services registration |
| `src/composition/registerTracing.ts` | Tracing slice registration |
| `src/core/config/ConfigLoader.ts` | Configuration loading |
| `config/default.config.json` | Default configuration template |
| `docs/TESTING_STRATEGY.md` | Master testing strategy |
| `docs/CONFIGURATION_ARCHITECTURE.md` | Configuration design |

### Key Interfaces

| Interface | Purpose |
|-----------|---------|
| `ILogger` | Logging abstraction |
| `ITracer` | Tracing abstraction (OpenTelemetry-compatible) |
| `IEventBus` | Event publishing abstraction |
| `IPlatformPaths` | Platform paths abstraction |
| `ICopilotClient` | Copilot SDK wrapper |
| `IPluginRepository` | Plugin storage abstraction |
| `IToolRegistry` | Tool registry abstraction |

---

**Phase 0 Revised Status:** Ready for Implementation 🚀
