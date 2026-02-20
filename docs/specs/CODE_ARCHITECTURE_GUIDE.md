# Code Architecture Guide

**OpenClaw Lite: TypeScript + Dependency Inversion + Vertical Slice Architecture**

**Date:** 2026-02-20

---

## Core Principles

### 1. Dependency Inversion Principle (DIP)

**Definition:**
> High-level modules should not depend on low-level modules. Both should depend on abstractions.
> Abstractions should not depend on details. Details should depend on abstractions.

**In practice:**
- Define **interfaces** (abstractions) for all major dependencies
- Implement **concrete classes** that satisfy those interfaces
- Inject dependencies via **constructor injection**
- Use a **DI container** (or manual composition root)

**Benefits:**
- ✅ Testable (mock interfaces easily)
- ✅ Flexible (swap implementations)
- ✅ Loosely coupled (modules don't know about concrete types)

---

### 2. Vertical Slice Architecture

**Definition:**
> Organize code by feature/capability (vertical slices) rather than technical layers (horizontal).

**Traditional Layered (❌ What we're avoiding):**
```
src/
├── controllers/
│   ├── PluginController.ts
│   ├── SubAgentController.ts
│   └── MemoryController.ts
├── services/
│   ├── PluginService.ts
│   ├── SubAgentService.ts
│   └── MemoryService.ts
└── repositories/
    ├── PluginRepository.ts
    ├── SubAgentRepository.ts
    └── MemoryRepository.ts
```

**Problems with layers:**
- Changes to one feature touch multiple layers
- Hard to understand full feature flow
- Encourages tight coupling between layers
- Difficult to extract features into separate modules

**Vertical Slice (✅ What we want):**
```
src/
├── plugins/
│   ├── domain/              # Core logic
│   ├── infrastructure/      # Implementation details
│   ├── application/         # Use cases
│   └── index.ts             # Public API
├── sub-agents/
│   ├── domain/
│   ├── infrastructure/
│   ├── application/
│   └── index.ts
└── memory/
    ├── domain/
    ├── infrastructure/
    ├── application/
    └── index.ts
```

**Benefits:**
- ✅ Feature-focused (all related code in one place)
- ✅ Easy to understand (follow one vertical slice)
- ✅ Easy to extract (self-contained modules)
- ✅ Team scalability (teams own slices)

---

## Project Structure

```
openclaw-lite/
├── src/
│   ├── core/                           # Shared abstractions
│   │   ├── interfaces/                 # Core interfaces
│   │   │   ├── ITracer.ts
│   │   │   ├── ILogger.ts
│   │   │   ├── IEventBus.ts
│   │   │   └── IPlatformPaths.ts
│   │   ├── types/                      # Shared types
│   │   │   ├── Result.ts               # Result<T, E> type
│   │   │   ├── Option.ts               # Option<T> type
│   │   │   └── Events.ts
│   │   └── errors/                     # Error types
│   │       ├── DomainError.ts
│   │       └── ErrorCodes.ts
│   │
│   ├── plugins/                        # Plugin Management Slice
│   │   ├── domain/                     # Core business logic
│   │   │   ├── entities/
│   │   │   │   ├── Plugin.ts           # Plugin entity
│   │   │   │   └── PluginManifest.ts
│   │   │   ├── value-objects/
│   │   │   │   ├── PluginId.ts
│   │   │   │   └── PluginVersion.ts
│   │   │   ├── repositories/           # Repository interfaces
│   │   │   │   └── IPluginRepository.ts
│   │   │   └── services/               # Domain services
│   │   │       └── PluginValidator.ts
│   │   ├── application/                # Use cases
│   │   │   ├── commands/
│   │   │   │   ├── LoadPluginCommand.ts
│   │   │   │   └── LoadPluginHandler.ts
│   │   │   ├── queries/
│   │   │   │   ├── ListPluginsQuery.ts
│   │   │   │   └── ListPluginsHandler.ts
│   │   │   └── PluginOrchestrator.ts  # Main orchestrator
│   │   ├── infrastructure/             # Implementation
│   │   │   ├── FileSystemPluginRepository.ts
│   │   │   ├── NpmPluginRepository.ts
│   │   │   ├── PluginLoader.ts
│   │   │   └── FileWatcher.ts
│   │   └── index.ts                    # Public API (exports)
│   │
│   ├── sub-agents/                     # Sub-Agent Slice
│   │   ├── domain/
│   │   │   ├── entities/
│   │   │   │   ├── SubAgent.ts
│   │   │   │   └── TaskResult.ts
│   │   │   ├── repositories/
│   │   │   │   └── ISubAgentRepository.ts
│   │   │   └── services/
│   │   │       ├── ModelSelector.ts
│   │   │       └── ContextBuilder.ts
│   │   ├── application/
│   │   │   ├── commands/
│   │   │   │   ├── SpawnSubAgentCommand.ts
│   │   │   │   └── SpawnSubAgentHandler.ts
│   │   │   └── SubAgentOrchestrator.ts
│   │   ├── infrastructure/
│   │   │   ├── CopilotSubAgentSession.ts
│   │   │   └── SubAgentExecutor.ts
│   │   └── index.ts
│   │
│   ├── memory/                         # Memory & Search Slice
│   │   ├── domain/
│   │   │   ├── entities/
│   │   │   │   ├── MemoryChunk.ts
│   │   │   │   └── SearchResult.ts
│   │   │   ├── repositories/
│   │   │   │   ├── IMemoryRepository.ts
│   │   │   │   └── IEmbeddingProvider.ts
│   │   │   └── services/
│   │   │       ├── ChunkingStrategy.ts
│   │   │       └── ImportanceScorer.ts
│   │   ├── application/
│   │   │   ├── commands/
│   │   │   │   ├── IndexMemoryCommand.ts
│   │   │   │   └── IndexMemoryHandler.ts
│   │   │   ├── queries/
│   │   │   │   ├── SearchMemoryQuery.ts
│   │   │   │   └── SearchMemoryHandler.ts
│   │   │   └── MemoryOrchestrator.ts
│   │   ├── infrastructure/
│   │   │   ├── DuckDBMemoryRepository.ts
│   │   │   ├── OpenAIEmbeddingProvider.ts
│   │   │   ├── LocalEmbeddingProvider.ts
│   │   │   └── MemoryFileWatcher.ts
│   │   └── index.ts
│   │
│   ├── mcp/                            # MCP Integration Slice
│   │   ├── domain/
│   │   │   ├── entities/
│   │   │   │   ├── MCPServer.ts
│   │   │   │   └── MCPTool.ts
│   │   │   ├── repositories/
│   │   │   │   └── IMCPServerRepository.ts
│   │   │   └── services/
│   │   │       └── ToolRegistry.ts
│   │   ├── application/
│   │   │   ├── commands/
│   │   │   │   ├── StartMCPServerCommand.ts
│   │   │   │   └── StartMCPServerHandler.ts
│   │   │   └── MCPOrchestrator.ts
│   │   ├── infrastructure/
│   │   │   ├── StdioMCPClient.ts
│   │   │   ├── HttpMCPClient.ts
│   │   │   └── MCPProcessManager.ts
│   │   └── index.ts
│   │
│   ├── tracing/                        # Tracing & Observability Slice
│   │   ├── domain/
│   │   │   ├── entities/
│   │   │   │   ├── Trace.ts
│   │   │   │   └── Span.ts
│   │   │   └── repositories/
│   │   │       └── ITraceRepository.ts
│   │   ├── application/
│   │   │   ├── queries/
│   │   │   │   ├── ListTracesQuery.ts
│   │   │   │   └── ShowTraceTreeQuery.ts
│   │   │   └── TraceOrchestrator.ts
│   │   ├── infrastructure/
│   │   │   ├── OpenTelemetryTracer.ts
│   │   │   ├── FileTraceRepository.ts
│   │   │   └── MetricsCollector.ts
│   │   └── index.ts
│   │
│   ├── platform/                       # Platform Abstraction (cross-cutting)
│   │   ├── interfaces/
│   │   │   ├── IPlatformPaths.ts
│   │   │   ├── IProcessManager.ts
│   │   │   └── IFileSystem.ts
│   │   ├── linux/
│   │   │   ├── LinuxPaths.ts
│   │   │   └── LinuxProcessManager.ts
│   │   ├── windows/
│   │   │   ├── WindowsPaths.ts
│   │   │   └── WindowsProcessManager.ts
│   │   └── index.ts
│   │
│   ├── cli/                            # CLI Entry Point
│   │   ├── commands/
│   │   │   ├── StartCommand.ts
│   │   │   ├── PluginsCommand.ts
│   │   │   ├── TraceCommand.ts
│   │   │   └── MemoryCommand.ts
│   │   ├── CommandRouter.ts
│   │   └── index.ts
│   │
│   ├── composition/                    # Dependency Injection (Composition Root)
│   │   ├── Container.ts                # DI container
│   │   ├── registerPlugins.ts
│   │   ├── registerSubAgents.ts
│   │   ├── registerMemory.ts
│   │   └── bootstrap.ts                # Main bootstrap
│   │
│   └── index.ts                        # Main entry point
│
├── tests/
│   ├── unit/                           # Unit tests (per slice)
│   │   ├── plugins/
│   │   ├── sub-agents/
│   │   └── memory/
│   ├── integration/                    # Integration tests
│   │   ├── plugins-with-mcp.test.ts
│   │   └── sub-agents-with-memory.test.ts
│   └── e2e/                            # End-to-end tests
│       └── full-agent.test.ts
│
├── package.json
├── tsconfig.json
└── README.md
```

---

## Dependency Inversion in Practice

### Core Interfaces (Abstractions)

**src/core/interfaces/ITracer.ts:**
```typescript
export interface ISpan {
    setAttribute(key: string, value: any): void;
    addEvent(name: string, attributes?: Record<string, any>): void;
    end(): void;
}

export interface ITracer {
    /**
     * Create a new span for tracing an operation
     */
    span<T>(name: string, fn: (span: ISpan) => Promise<T>): Promise<T>;
    
    /**
     * Create a child span
     */
    childSpan<T>(
        name: string,
        parentSpan: ISpan,
        fn: (span: ISpan) => Promise<T>
    ): Promise<T>;
}
```

**src/core/interfaces/ILogger.ts:**
```typescript
export interface ILogger {
    debug(message: string, context?: Record<string, any>): void;
    info(message: string, context?: Record<string, any>): void;
    warn(message: string, context?: Record<string, any>): void;
    error(message: string, error?: Error, context?: Record<string, any>): void;
}
```

**src/core/interfaces/IEventBus.ts:**
```typescript
export interface IEventBus {
    publish<T>(event: DomainEvent<T>): Promise<void>;
    subscribe<T>(eventName: string, handler: (event: DomainEvent<T>) => Promise<void>): void;
}
```

---

### Example: Plugin Slice (with DIP)

**Domain Layer (abstractions):**

**src/plugins/domain/entities/Plugin.ts:**
```typescript
import { PluginId } from '../value-objects/PluginId';
import { PluginManifest } from './PluginManifest';

export class Plugin {
    private constructor(
        public readonly id: PluginId,
        public readonly manifest: PluginManifest,
        public readonly path: string,
        public readonly tools: unknown[],
        public readonly loadedAt: Date
    ) {}

    static create(
        id: PluginId,
        manifest: PluginManifest,
        path: string,
        tools: unknown[] = []
    ): Plugin {
        return new Plugin(id, manifest, path, tools, new Date());
    }

    get name(): string {
        return this.manifest.name;
    }

    get version(): string {
        return this.manifest.version;
    }

    isType(type: 'skill' | 'tool' | 'mcp' | 'hybrid'): boolean {
        return this.manifest.type === type;
    }
}
```

**src/plugins/domain/repositories/IPluginRepository.ts:**
```typescript
import { Plugin } from '../entities/Plugin';
import { PluginId } from '../value-objects/PluginId';
import { Result } from '../../../core/types/Result';

/**
 * Plugin repository interface (abstraction)
 * Implementations handle storage/retrieval details
 */
export interface IPluginRepository {
    /**
     * Discover all available plugins from configured sources
     */
    discoverAll(): Promise<Result<Plugin[], Error>>;

    /**
     * Load a specific plugin by path
     */
    loadByPath(path: string): Promise<Result<Plugin, Error>>;

    /**
     * Find a plugin by ID
     */
    findById(id: PluginId): Promise<Result<Plugin | null, Error>>;

    /**
     * Save/update a plugin
     */
    save(plugin: Plugin): Promise<Result<void, Error>>;

    /**
     * Get all loaded plugins
     */
    getAll(): Promise<Result<Plugin[], Error>>;
}
```

**Application Layer (use cases):**

**src/plugins/application/commands/LoadPluginCommand.ts:**
```typescript
export class LoadPluginCommand {
    constructor(public readonly pluginPath: string) {}
}
```

**src/plugins/application/commands/LoadPluginHandler.ts:**
```typescript
import { IPluginRepository } from '../../domain/repositories/IPluginRepository';
import { ITracer } from '../../../core/interfaces/ITracer';
import { ILogger } from '../../../core/interfaces/ILogger';
import { IEventBus } from '../../../core/interfaces/IEventBus';
import { LoadPluginCommand } from './LoadPluginCommand';
import { PluginLoadedEvent } from '../../domain/events/PluginLoadedEvent';
import { Result } from '../../../core/types/Result';
import { Plugin } from '../../domain/entities/Plugin';

/**
 * Handler for LoadPlugin command
 * 
 * Notice: Depends on INTERFACES, not concrete implementations
 */
export class LoadPluginHandler {
    constructor(
        private readonly pluginRepository: IPluginRepository,
        private readonly tracer: ITracer,
        private readonly logger: ILogger,
        private readonly eventBus: IEventBus
    ) {}

    async handle(command: LoadPluginCommand): Promise<Result<Plugin, Error>> {
        return this.tracer.span('plugin.load', async (span) => {
            this.logger.info('Loading plugin', { path: command.pluginPath });
            span.setAttribute('plugin.path', command.pluginPath);

            try {
                // Load plugin via repository (abstraction)
                const result = await this.pluginRepository.loadByPath(command.pluginPath);

                if (result.isFailure()) {
                    this.logger.error('Failed to load plugin', result.error, {
                        path: command.pluginPath,
                    });
                    span.setAttribute('plugin.loaded', false);
                    return result;
                }

                const plugin = result.value;

                // Save to repository
                await this.pluginRepository.save(plugin);

                // Publish event
                await this.eventBus.publish(
                    new PluginLoadedEvent(plugin.id, plugin.name, plugin.version)
                );

                this.logger.info('Plugin loaded successfully', {
                    name: plugin.name,
                    version: plugin.version,
                });

                span.setAttribute('plugin.loaded', true);
                span.setAttribute('plugin.name', plugin.name);

                return Result.ok(plugin);
            } catch (error) {
                span.setAttribute('plugin.loaded', false);
                this.logger.error('Unexpected error loading plugin', error as Error);
                return Result.fail(error as Error);
            }
        });
    }
}
```

**Infrastructure Layer (concrete implementations):**

**src/plugins/infrastructure/FileSystemPluginRepository.ts:**
```typescript
import { IPluginRepository } from '../domain/repositories/IPluginRepository';
import { Plugin } from '../domain/entities/Plugin';
import { PluginId } from '../domain/value-objects/PluginId';
import { PluginManifest } from '../domain/entities/PluginManifest';
import { Result } from '../../core/types/Result';
import fs from 'fs/promises';
import path from 'path';

/**
 * Concrete implementation of IPluginRepository
 * Uses filesystem for plugin discovery and loading
 */
export class FileSystemPluginRepository implements IPluginRepository {
    private plugins = new Map<string, Plugin>();

    constructor(
        private readonly searchPaths: string[]
    ) {}

    async discoverAll(): Promise<Result<Plugin[], Error>> {
        const discovered: Plugin[] = [];

        try {
            for (const searchPath of this.searchPaths) {
                const plugins = await this.discoverInPath(searchPath);
                discovered.push(...plugins);
            }

            return Result.ok(discovered);
        } catch (error) {
            return Result.fail(error as Error);
        }
    }

    async loadByPath(pluginPath: string): Promise<Result<Plugin, Error>> {
        try {
            // Read manifest
            const manifestPath = path.join(pluginPath, 'skill.json');
            const manifestContent = await fs.readFile(manifestPath, 'utf-8');
            const manifestData = JSON.parse(manifestContent);

            const manifest = PluginManifest.fromJSON(manifestData);
            const id = PluginId.create(manifest.name);

            // Load tools (simplified)
            const tools = await this.loadTools(pluginPath, manifest);

            const plugin = Plugin.create(id, manifest, pluginPath, tools);

            return Result.ok(plugin);
        } catch (error) {
            return Result.fail(error as Error);
        }
    }

    async findById(id: PluginId): Promise<Result<Plugin | null, Error>> {
        const plugin = this.plugins.get(id.value);
        return Result.ok(plugin || null);
    }

    async save(plugin: Plugin): Promise<Result<void, Error>> {
        this.plugins.set(plugin.id.value, plugin);
        return Result.ok(undefined);
    }

    async getAll(): Promise<Result<Plugin[], Error>> {
        return Result.ok(Array.from(this.plugins.values()));
    }

    private async discoverInPath(searchPath: string): Promise<Plugin[]> {
        // Implementation...
        return [];
    }

    private async loadTools(pluginPath: string, manifest: PluginManifest): Promise<unknown[]> {
        // Implementation...
        return [];
    }
}
```

**Public API (exports):**

**src/plugins/index.ts:**
```typescript
// Export public interfaces
export type { IPluginRepository } from './domain/repositories/IPluginRepository';

// Export domain entities
export { Plugin } from './domain/entities/Plugin';
export { PluginManifest } from './domain/entities/PluginManifest';
export { PluginId } from './domain/value-objects/PluginId';

// Export commands/queries
export { LoadPluginCommand } from './application/commands/LoadPluginCommand';
export { LoadPluginHandler } from './application/commands/LoadPluginHandler';
export { ListPluginsQuery } from './application/queries/ListPluginsQuery';
export { ListPluginsHandler } from './application/queries/ListPluginsHandler';

// Export orchestrator (main entry point for this slice)
export { PluginOrchestrator } from './application/PluginOrchestrator';

// Export concrete implementations (for DI registration)
export { FileSystemPluginRepository } from './infrastructure/FileSystemPluginRepository';
export { NpmPluginRepository } from './infrastructure/NpmPluginRepository';
```

---

## Dependency Injection Container

**src/composition/Container.ts:**

We'll use **tsyringe** (lightweight DI container for TypeScript):

```bash
npm install tsyringe reflect-metadata
```

**src/composition/Container.ts:**
```typescript
import { container, DependencyContainer } from 'tsyringe';
import 'reflect-metadata';

/**
 * Dependency Injection Container
 * 
 * This is the "Composition Root" - the only place where we wire up
 * concrete implementations to interfaces.
 */
export class Container {
    private static instance: DependencyContainer;

    static getInstance(): DependencyContainer {
        if (!Container.instance) {
            Container.instance = container;
        }
        return Container.instance;
    }

    static reset(): void {
        Container.instance = container.createChildContainer();
    }
}
```

**src/composition/registerPlugins.ts:**
```typescript
import { DependencyContainer } from 'tsyringe';
import { IPluginRepository } from '../plugins/domain/repositories/IPluginRepository';
import { FileSystemPluginRepository } from '../plugins/infrastructure/FileSystemPluginRepository';
import { LoadPluginHandler } from '../plugins/application/commands/LoadPluginHandler';
import { PluginOrchestrator } from '../plugins/application/PluginOrchestrator';

/**
 * Register plugin slice dependencies
 */
export function registerPlugins(container: DependencyContainer, config: any): void {
    // Register concrete repository implementation
    container.register<IPluginRepository>('IPluginRepository', {
        useFactory: () => {
            return new FileSystemPluginRepository(config.plugins.searchPaths);
        },
    });

    // Register command handler
    container.registerSingleton(LoadPluginHandler);

    // Register orchestrator
    container.registerSingleton(PluginOrchestrator);
}
```

**src/composition/bootstrap.ts:**
```typescript
import { Container } from './Container';
import { registerCore } from './registerCore';
import { registerPlugins } from './registerPlugins';
import { registerSubAgents } from './registerSubAgents';
import { registerMemory } from './registerMemory';
import { registerMCP } from './registerMCP';
import { registerTracing } from './registerTracing';

/**
 * Bootstrap the application
 * This is where we wire everything together
 */
export async function bootstrap(config: any): Promise<void> {
    const container = Container.getInstance();

    // Register core services (logger, tracer, event bus)
    registerCore(container, config);

    // Register vertical slices
    registerPlugins(container, config);
    registerSubAgents(container, config);
    registerMemory(container, config);
    registerMCP(container, config);
    registerTracing(container, config);

    // Container is now ready to resolve dependencies!
}
```

---

## Usage Example

**src/cli/commands/PluginsCommand.ts:**
```typescript
import { Container } from '../../composition/Container';
import { LoadPluginHandler } from '../../plugins';
import { LoadPluginCommand } from '../../plugins';

export class PluginsCommand {
    async load(pluginPath: string): Promise<void> {
        const container = Container.getInstance();

        // Resolve handler (with all dependencies injected automatically)
        const handler = container.resolve(LoadPluginHandler);

        // Execute command
        const command = new LoadPluginCommand(pluginPath);
        const result = await handler.handle(command);

        if (result.isSuccess()) {
            const plugin = result.value;
            console.log(`✅ Loaded plugin: ${plugin.name} v${plugin.version}`);
        } else {
            console.error(`❌ Failed to load plugin: ${result.error.message}`);
        }
    }
}
```

---

## Testing with DIP

**tests/unit/plugins/LoadPluginHandler.test.ts:**
```typescript
import { LoadPluginHandler } from '../../../src/plugins/application/commands/LoadPluginHandler';
import { LoadPluginCommand } from '../../../src/plugins/application/commands/LoadPluginCommand';
import { IPluginRepository } from '../../../src/plugins/domain/repositories/IPluginRepository';
import { ITracer } from '../../../src/core/interfaces/ITracer';
import { ILogger } from '../../../src/core/interfaces/ILogger';
import { IEventBus } from '../../../src/core/interfaces/IEventBus';
import { Result } from '../../../src/core/types/Result';
import { Plugin } from '../../../src/plugins/domain/entities/Plugin';

/**
 * Mock implementations (easy because we depend on interfaces!)
 */
class MockPluginRepository implements IPluginRepository {
    private mockPlugin: Plugin | null = null;

    setMockPlugin(plugin: Plugin) {
        this.mockPlugin = plugin;
    }

    async loadByPath(path: string): Promise<Result<Plugin, Error>> {
        if (this.mockPlugin) {
            return Result.ok(this.mockPlugin);
        }
        return Result.fail(new Error('Plugin not found'));
    }

    // Implement other methods...
    async discoverAll() { return Result.ok([]); }
    async findById() { return Result.ok(null); }
    async save() { return Result.ok(undefined); }
    async getAll() { return Result.ok([]); }
}

class MockTracer implements ITracer {
    async span<T>(name: string, fn: any): Promise<T> {
        const mockSpan = {
            setAttribute: () => {},
            addEvent: () => {},
            end: () => {},
        };
        return fn(mockSpan);
    }

    async childSpan<T>(name: string, parentSpan: any, fn: any): Promise<T> {
        return this.span(name, fn);
    }
}

class MockLogger implements ILogger {
    debug() {}
    info() {}
    warn() {}
    error() {}
}

class MockEventBus implements IEventBus {
    async publish() {}
    subscribe() {}
}

describe('LoadPluginHandler', () => {
    it('should load plugin successfully', async () => {
        // Arrange
        const mockRepo = new MockPluginRepository();
        const mockTracer = new MockTracer();
        const mockLogger = new MockLogger();
        const mockEventBus = new MockEventBus();

        const handler = new LoadPluginHandler(
            mockRepo,
            mockTracer,
            mockLogger,
            mockEventBus
        );

        const mockPlugin = Plugin.create(
            /* ... */
        );
        mockRepo.setMockPlugin(mockPlugin);

        const command = new LoadPluginCommand('/path/to/plugin');

        // Act
        const result = await handler.handle(command);

        // Assert
        expect(result.isSuccess()).toBe(true);
        expect(result.value.name).toBe('mock-plugin');
    });

    it('should return failure when plugin not found', async () => {
        // Arrange
        const mockRepo = new MockPluginRepository();
        const mockTracer = new MockTracer();
        const mockLogger = new MockLogger();
        const mockEventBus = new MockEventBus();

        const handler = new LoadPluginHandler(
            mockRepo,
            mockTracer,
            mockLogger,
            mockEventBus
        );

        const command = new LoadPluginCommand('/nonexistent');

        // Act
        const result = await handler.handle(command);

        // Assert
        expect(result.isFailure()).toBe(true);
        expect(result.error.message).toContain('not found');
    });
});
```

**Benefits of testing with DIP:**
- ✅ No need for complex mocking libraries
- ✅ Full control over dependencies
- ✅ Fast (no real I/O, no database)
- ✅ Isolated (tests don't affect each other)

---

## Result Type (Railway-Oriented Programming)

**src/core/types/Result.ts:**
```typescript
/**
 * Result type for error handling
 * Inspired by Rust's Result<T, E>
 */
export class Result<T, E extends Error> {
    private constructor(
        private readonly success: boolean,
        private readonly _value?: T,
        private readonly _error?: E
    ) {}

    static ok<T, E extends Error>(value: T): Result<T, E> {
        return new Result<T, E>(true, value, undefined);
    }

    static fail<T, E extends Error>(error: E): Result<T, E> {
        return new Result<T, E>(false, undefined, error);
    }

    isSuccess(): this is { value: T } {
        return this.success;
    }

    isFailure(): this is { error: E } {
        return !this.success;
    }

    get value(): T {
        if (!this.success) {
            throw new Error('Cannot get value from a failed result');
        }
        return this._value!;
    }

    get error(): E {
        if (this.success) {
            throw new Error('Cannot get error from a successful result');
        }
        return this._error!;
    }

    map<U>(fn: (value: T) => U): Result<U, E> {
        if (this.isSuccess()) {
            return Result.ok(fn(this.value));
        }
        return Result.fail(this.error);
    }

    flatMap<U>(fn: (value: T) => Result<U, E>): Result<U, E> {
        if (this.isSuccess()) {
            return fn(this.value);
        }
        return Result.fail(this.error);
    }

    match<U>(onSuccess: (value: T) => U, onFailure: (error: E) => U): U {
        if (this.isSuccess()) {
            return onSuccess(this.value);
        }
        return onFailure(this.error);
    }
}
```

**Usage:**
```typescript
const result = await handler.handle(command);

// Pattern matching
const message = result.match(
    (plugin) => `Loaded ${plugin.name}`,
    (error) => `Failed: ${error.message}`
);

// Or imperative
if (result.isSuccess()) {
    console.log(result.value.name);
} else {
    console.error(result.error.message);
}

// Chaining
const transformedResult = result
    .map(plugin => plugin.name)
    .map(name => name.toUpperCase());
```

---

## Cross-Slice Communication (Event Bus)

**src/core/interfaces/IEventBus.ts:**
```typescript
export interface DomainEvent<T> {
    readonly eventId: string;
    readonly eventName: string;
    readonly occurredAt: Date;
    readonly payload: T;
}

export interface IEventBus {
    publish<T>(event: DomainEvent<T>): Promise<void>;
    subscribe<T>(
        eventName: string,
        handler: (event: DomainEvent<T>) => Promise<void>
    ): void;
}
```

**Example: Plugin loaded event triggers MCP server start**

**src/plugins/domain/events/PluginLoadedEvent.ts:**
```typescript
import { DomainEvent } from '../../../core/interfaces/IEventBus';
import { PluginId } from '../value-objects/PluginId';

export class PluginLoadedEvent implements DomainEvent<PluginLoadedPayload> {
    readonly eventId: string;
    readonly eventName = 'plugin.loaded';
    readonly occurredAt: Date;

    constructor(
        public readonly payload: PluginLoadedPayload
    ) {
        this.eventId = `plugin-loaded-${Date.now()}-${Math.random()}`;
        this.occurredAt = new Date();
    }
}

export interface PluginLoadedPayload {
    pluginId: PluginId;
    name: string;
    version: string;
}
```

**src/mcp/application/subscribers/PluginLoadedSubscriber.ts:**
```typescript
import { IEventBus, DomainEvent } from '../../../core/interfaces/IEventBus';
import { PluginLoadedPayload } from '../../../plugins/domain/events/PluginLoadedEvent';
import { StartMCPServerHandler } from '../commands/StartMCPServerHandler';

export class PluginLoadedSubscriber {
    constructor(
        private readonly eventBus: IEventBus,
        private readonly startMCPServerHandler: StartMCPServerHandler
    ) {
        this.subscribe();
    }

    private subscribe(): void {
        this.eventBus.subscribe<PluginLoadedPayload>(
            'plugin.loaded',
            async (event) => {
                await this.handlePluginLoaded(event);
            }
        );
    }

    private async handlePluginLoaded(
        event: DomainEvent<PluginLoadedPayload>
    ): Promise<void> {
        // Check if plugin has MCP servers
        // If yes, start them
        // ...
    }
}
```

---

## Module Boundaries

**Each vertical slice exports a clean public API:**

```typescript
// Other slices import ONLY from the public API
import { PluginOrchestrator, Plugin } from '../plugins';
// ✅ Allowed

import { FileSystemPluginRepository } from '../plugins/infrastructure/FileSystemPluginRepository';
// ❌ Forbidden! Never import from infrastructure directly

// Infrastructure is internal to the slice
// Only composition root (DI container) can wire up concrete implementations
```

**Enforce with ESLint:**

**.eslintrc.js:**
```javascript
module.exports = {
    rules: {
        'no-restricted-imports': [
            'error',
            {
                patterns: [
                    {
                        group: ['**/infrastructure/**'],
                        message: 'Do not import from infrastructure directly. Use public API.',
                    },
                    {
                        group: ['**/domain/**'],
                        message: 'Do not import domain internals. Use public API.',
                    },
                ],
            },
        ],
    },
};
```

---

## Slice Orchestrators

**Each slice has a main orchestrator (facade):**

**src/plugins/application/PluginOrchestrator.ts:**
```typescript
import { LoadPluginHandler } from './commands/LoadPluginHandler';
import { ListPluginsHandler } from './queries/ListPluginsHandler';
import { UnloadPluginHandler } from './commands/UnloadPluginHandler';
import { Plugin } from '../domain/entities/Plugin';
import { Result } from '../../core/types/Result';

/**
 * Main entry point for Plugin slice
 * Coordinates commands and queries
 */
export class PluginOrchestrator {
    constructor(
        private readonly loadPluginHandler: LoadPluginHandler,
        private readonly listPluginsHandler: ListPluginsHandler,
        private readonly unloadPluginHandler: UnloadPluginHandler
    ) {}

    async loadPlugin(pluginPath: string): Promise<Result<Plugin, Error>> {
        return this.loadPluginHandler.handle({ pluginPath });
    }

    async listPlugins(): Promise<Result<Plugin[], Error>> {
        return this.listPluginsHandler.handle({});
    }

    async unloadPlugin(pluginName: string): Promise<Result<void, Error>> {
        return this.unloadPluginHandler.handle({ pluginName });
    }
}
```

**Usage:**
```typescript
const container = Container.getInstance();
const pluginOrchestrator = container.resolve(PluginOrchestrator);

// Simple, clean API
const result = await pluginOrchestrator.loadPlugin('/path/to/plugin');
```

---

## Integration Between Slices

**Example: Sub-agent uses plugins:**

```typescript
// Sub-agent slice depends on Plugin slice's public API
import { PluginOrchestrator, Plugin } from '../plugins';

export class SubAgentOrchestrator {
    constructor(
        private readonly pluginOrchestrator: PluginOrchestrator,
        // ... other dependencies
    ) {}

    async spawnSubAgent(task: string): Promise<Result<SubAgent, Error>> {
        // Get available tools from plugins
        const pluginsResult = await this.pluginOrchestrator.listPlugins();
        
        if (pluginsResult.isFailure()) {
            return Result.fail(pluginsResult.error);
        }

        const tools = this.extractTools(pluginsResult.value);

        // Create sub-agent session with tools
        // ...
    }
}
```

**Key point:** Slices depend on each other's **orchestrators** (public APIs), never on internal implementations.

---

## Configuration

**src/core/config/Config.ts:**
```typescript
export interface AppConfig {
    plugins: PluginConfig;
    subAgents: SubAgentConfig;
    memory: MemoryConfig;
    mcp: MCPConfig;
    tracing: TracingConfig;
}

export interface PluginConfig {
    searchPaths: string[];
    autoDiscover: boolean;
    autoUpdate: boolean;
}

export interface SubAgentConfig {
    defaultModel: string;
    maxConcurrent: number;
}

export interface MemoryConfig {
    databasePath: string;
    embeddingProvider: 'openai' | 'local';
    openaiApiKey?: string;
}

export interface MCPConfig {
    enabled: boolean;
    servers: MCPServerConfig[];
}

export interface TracingConfig {
    enabled: boolean;
    level: 'debug' | 'info' | 'warn' | 'error';
    console: boolean;
    file: boolean;
}
```

**Load config:**
```typescript
import fs from 'fs/promises';
import path from 'path';

export async function loadConfig(): Promise<AppConfig> {
    const configPath = path.join(process.cwd(), 'config.json');
    const content = await fs.readFile(configPath, 'utf-8');
    return JSON.parse(content);
}
```

---

## Summary

### Key Principles

1. **Dependency Inversion**
   - Define interfaces for all dependencies
   - Inject via constructor
   - Wire up in composition root only

2. **Vertical Slice Architecture**
   - Organize by feature/capability
   - Each slice is self-contained
   - Minimal coupling between slices

3. **Clean Module Boundaries**
   - Public API via index.ts exports
   - Never import from infrastructure directly
   - Use orchestrators for cross-slice communication

4. **Testability**
   - Mock interfaces easily
   - No complex setup needed
   - Fast, isolated unit tests

5. **Result Type**
   - Explicit error handling
   - No exceptions for expected errors
   - Railway-oriented programming

### Benefits

| Benefit | Description |
|---------|-------------|
| **Maintainability** | Changes to one feature stay within one slice |
| **Testability** | Easy to mock dependencies via interfaces |
| **Flexibility** | Swap implementations without changing consumers |
| **Scalability** | Teams can own individual slices |
| **Clarity** | Clear separation of concerns |
| **Evolution** | Easy to extract slices into separate packages |

### Project Structure Summary

```
src/
├── core/                    # Shared abstractions
│   ├── interfaces/          # Core interfaces (ITracer, ILogger, etc.)
│   ├── types/               # Shared types (Result, Option)
│   └── errors/              # Error types
├── plugins/                 # Vertical slice
│   ├── domain/              # Business logic
│   ├── application/         # Use cases
│   ├── infrastructure/      # Implementation
│   └── index.ts             # Public API
├── sub-agents/              # Vertical slice
├── memory/                  # Vertical slice
├── mcp/                     # Vertical slice
├── tracing/                 # Vertical slice
├── platform/                # Cross-cutting (platform abstraction)
├── composition/             # DI container (composition root)
└── cli/                     # Entry point
```

This architecture ensures OpenClaw Lite is:
- ✅ Maintainable
- ✅ Testable
- ✅ Flexible
- ✅ Scalable
- ✅ Clean

Next: Implement! 🚀
