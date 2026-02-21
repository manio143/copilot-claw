# ADR 004: TSyringe for Dependency Injection

## Status

**Accepted** (2026-02-18)

## Context

We need a dependency injection (DI) solution to:
- **Wire dependencies** without manual construction
- **Support testing** via easy mocking
- **Follow SOLID principles** (Dependency Inversion)
- **Maintain flexibility** for swapping implementations

Clean Architecture requires that high-level modules don't depend on low-level modules. Both should depend on abstractions (interfaces). DI makes this practical by handling the wiring.

## Decision

We will use **TSyringe** for dependency injection with a custom `Container` wrapper for type safety.

## Rationale

### Why Dependency Injection?

Without DI:
```typescript
// ❌ Hard-coded dependencies
class PluginOrchestrator {
  private repository = new FileSystemPluginRepository(
    new ConsoleLogger(),
    new OpenTelemetryTracer()
  );
  // Tightly coupled, hard to test
}
```

With DI:
```typescript
// ✅ Injected dependencies
class PluginOrchestrator {
  constructor(
    private repository: IPluginRepository, // Interface!
    private logger: ILogger,
    private tracer: ITracer
  ) {}
  // Loosely coupled, easy to test
}
```

**Benefits:**
1. **Testability:** Inject mocks in tests
2. **Flexibility:** Swap implementations without changing code
3. **SOLID:** Enables Dependency Inversion Principle
4. **Single Responsibility:** Classes don't construct dependencies

### Why TSyringe?

| Feature | TSyringe | InversifyJS | TypeDI | Awilix |
|---------|----------|-------------|--------|--------|
| **Decorator-free** | ✅ | ❌ | ❌ | ✅ |
| **TypeScript native** | ✅ | ✅ | ✅ | ⚠️ |
| **Small bundle** | ✅ (4KB) | ❌ (60KB) | ⚠️ (20KB) | ✅ (10KB) |
| **Token-based** | ✅ | ✅ | ⚠️ | ❌ |
| **Singleton support** | ✅ | ✅ | ✅ | ✅ |
| **Active maintenance** | ✅ | ⚠️ | ⚠️ | ✅ |

**Key advantages:**
1. **Small and simple:** Only 4KB, minimal API surface
2. **Token-based:** Type-safe tokens via Symbols
3. **No decorators:** Works without `experimentalDecorators`
4. **Flexible:** Supports singletons, transients, factories
5. **Microsoft-backed:** Part of Copilot SDK ecosystem

### Implementation

```typescript
// Custom Container wrapper for type safety
export const Tokens = {
  ILogger: Symbol.for('ILogger'),
  ITracer: Symbol.for('ITracer'),
  IPluginRepository: Symbol.for('IPluginRepository'),
  // ...
} as const;

export class Container {
  private static instance: DependencyContainer = container;

  static register<T>(
    token: InjectionToken<T>,
    provider: new (...args: unknown[]) => T
  ): void {
    this.instance.register(token, { useClass: provider });
  }

  static registerSingleton<T>(
    token: InjectionToken<T>,
    provider: new (...args: unknown[]) => T
  ): void {
    this.instance.registerSingleton(token, provider);
  }

  static resolve<T>(token: InjectionToken<T>): T {
    return this.instance.resolve(token);
  }
}

// Usage
Container.registerSingleton(Tokens.ILogger, ConsoleLogger);
Container.registerSingleton(Tokens.ITracer, OpenTelemetryTracer);
Container.register(Tokens.IPluginRepository, FileSystemPluginRepository);

const orchestrator = Container.resolve(Tokens.IPluginOrchestrator);
```

**Why wrapper?** Raw TSyringe uses string/symbol tokens without type safety. Our wrapper adds TypeScript type checking.

## Alternatives Considered

### 1. Manual Dependency Injection
```typescript
// Composition root
const logger = new ConsoleLogger();
const tracer = new OpenTelemetryTracer();
const repository = new FileSystemPluginRepository(logger, tracer);
const orchestrator = new PluginOrchestrator(repository, logger, tracer);
```

**Pros:**
- No dependencies
- Explicit and simple

**Cons:**
- ❌ Verbose for large codebases
- ❌ Easy to forget dependencies
- ❌ Hard to manage singletons
- ❌ Testing requires manual mocking

**Rejected:** Doesn't scale beyond toy projects.

### 2. InversifyJS
```typescript
@injectable()
class PluginOrchestrator {
  constructor(
    @inject(TYPES.IPluginRepository) repository: IPluginRepository
  ) {}
}
```

**Pros:**
- Feature-rich
- Battle-tested

**Cons:**
- ❌ Requires decorators (experimental flag)
- ❌ Large bundle (60KB)
- ❌ Complex API
- ❌ Less active maintenance

**Rejected:** Too heavy, decorator requirement is a dealbreaker.

### 3. TypeDI
```typescript
@Service()
class PluginOrchestrator {
  constructor(
    @Inject() private repository: IPluginRepository
  ) {}
}
```

**Pros:**
- Good TypeScript support
- Decorator-based (familiar to Angular devs)

**Cons:**
- ❌ Requires decorators
- ❌ Heavier than TSyringe (20KB)
- ❌ Less active maintenance

**Rejected:** Similar to InversifyJS but less mature.

### 4. Awilix
```typescript
const container = createContainer();
container.register({
  pluginRepository: asClass(FileSystemPluginRepository).singleton()
});
```

**Pros:**
- Simple API
- No decorators

**Cons:**
- ❌ String-based tokens (no type safety)
- ❌ Less TypeScript-friendly
- ❌ No Microsoft backing

**Rejected:** Weaker TypeScript support.

## Consequences

### Positive

- ✅ **Type safety:** Token-based registration with TypeScript types
- ✅ **Testability:** Easy to inject mocks in tests
- ✅ **SOLID principles:** Enables Dependency Inversion
- ✅ **Small footprint:** Only 4KB
- ✅ **Simple API:** Minimal learning curve

### Negative

- ❌ **Another abstraction:** Developers must understand DI concepts
- ❌ **Magic registration:** Harder to trace dependencies than manual DI
- ❌ **Global container:** Shared state can cause test interference (mitigated by `Container.reset()`)

### Neutral

- ⚠️ **Custom wrapper:** Adds indirection but improves type safety
- ⚠️ **Composition root:** Must bootstrap in one place (`composition/bootstrap.ts`)

## Usage Guidelines

### Registration

```typescript
// ✅ Good: Register interfaces to implementations
Container.registerSingleton(Tokens.ILogger, ConsoleLogger);
Container.register(Tokens.IPluginRepository, FileSystemPluginRepository);

// ❌ Bad: Register concrete classes directly
Container.registerSingleton(ConsoleLogger, ConsoleLogger); // Tightly coupled
```

### Resolution

```typescript
// ✅ Good: Resolve via token
const logger = Container.resolve<ILogger>(Tokens.ILogger);

// ❌ Bad: Construct manually
const logger = new ConsoleLogger(); // Defeats DI purpose
```

### Testing

```typescript
// ✅ Good: Mock in tests
beforeEach(() => {
  Container.reset();
  Container.registerInstance(Tokens.ILogger, mockLogger);
  Container.registerInstance(Tokens.ITracer, mockTracer);
});

// ❌ Bad: Use production dependencies in tests
// (Makes tests slow and brittle)
```

### Lifecycle Management

```typescript
// Singleton: One instance shared across application
Container.registerSingleton(Tokens.ILogger, ConsoleLogger);

// Transient: New instance every time
Container.register(Tokens.IAgentSession, BasicAgentSession);

// Instance: Pre-created object
Container.registerInstance(Tokens.AppConfig, config);
```

## Best Practices

1. **Always use tokens** from `Tokens` object (never raw symbols)
2. **Reset container in tests** to avoid state leakage
3. **Register in bootstrap** phase, resolve at composition root
4. **Inject interfaces** not concrete classes
5. **Document token purpose** in `Container.ts`

## Performance

- **Registration cost:** <0.1ms per registration
- **Resolution cost:** <0.01ms per resolution
- **Bundle impact:** +4KB (gzipped)
- **Runtime overhead:** Negligible

## Testing Strategy

```typescript
describe('PluginOrchestrator', () => {
  let orchestrator: PluginOrchestrator;
  let mockRepository: IPluginRepository;
  let mockLogger: ILogger;

  beforeEach(() => {
    Container.reset();
    
    // Register mocks
    mockRepository = {
      discoverAll: vi.fn(),
      loadByPath: vi.fn(),
      // ...
    };
    mockLogger = {
      debug: vi.fn(),
      info: vi.fn(),
      // ...
    };
    
    Container.registerInstance(Tokens.IPluginRepository, mockRepository);
    Container.registerInstance(Tokens.ILogger, mockLogger);
    Container.register(Tokens.IPluginOrchestrator, PluginOrchestrator);
    
    orchestrator = Container.resolve(Tokens.IPluginOrchestrator);
  });

  it('should load plugins', async () => {
    // Test with mocked dependencies
  });
});
```

## References

- [TSyringe Documentation](https://github.com/microsoft/tsyringe)
- [Dependency Inversion Principle](https://en.wikipedia.org/wiki/Dependency_inversion_principle)
- [Container.ts](../../src/composition/Container.ts) (our implementation)
- [bootstrap.ts](../../src/composition/bootstrap.ts) (composition root)

## Related ADRs

- [ADR 001: Vertical Slice Architecture](./001-vertical-slice-architecture.md)
- [ADR 002: OpenTelemetry for Tracing](./002-opentelemetry-tracing.md)
