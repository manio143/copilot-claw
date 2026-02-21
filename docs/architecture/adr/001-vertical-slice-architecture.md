# ADR 001: Vertical Slice Architecture

## Status

**Accepted** (2026-02-20)

## Context

We needed to choose an architectural pattern for organizing OpenClaw Lite's codebase. Traditional layered architecture (controllers, services, repositories) can lead to high coupling and difficult feature modifications.

## Decision

We will organize the codebase using **Vertical Slice Architecture**, where code is organized by feature/capability rather than technical layer.

## Structure

```
src/
├── core/           # Shared abstractions (cross-cutting)
├── plugins/        # Plugin slice
│   ├── domain/
│   ├── application/
│   └── infrastructure/
├── agent/          # Agent slice
├── mcp/            # MCP slice
├── tools/          # Tools slice
└── tracing/        # Tracing slice
```

## Rationale

### Benefits

1. **Feature Cohesion**  
   All code related to a feature lives together. Changes to plugins stay in `plugins/`, changes to MCP stay in `mcp/`.

2. **Clear Boundaries**  
   Each slice has its own domain model and interfaces. Dependencies between slices are explicit and controlled.

3. **Parallel Development**  
   Teams can work on different slices without conflicts. No shared "service layer" bottleneck.

4. **Testability**  
   Each slice can be tested in isolation. Domain logic doesn't depend on infrastructure.

5. **Deployment Flexibility**  
   Slices can theoretically be extracted into separate services if needed.

### Trade-offs

**Cons:**
- More directories than layered architecture
- Some duplication across slices (accepted)
- Developers must understand the slice boundaries

**Mitigations:**
- `core/` contains shared types and interfaces
- Clear documentation on slice responsibilities
- Dependency rules enforced via interfaces

## Alternatives Considered

### 1. Traditional Layered Architecture
```
src/
├── controllers/
├── services/
├── repositories/
└── models/
```

**Rejected:** High coupling between layers. Feature changes touch multiple layers. Hard to test without full stack.

### 2. Onion Architecture
```
src/
├── core/
│   ├── domain/
│   ├── application/
│   └── infrastructure/
```

**Rejected:** All features in one namespace. Becomes unwieldy as codebase grows.

### 3. Hexagonal Architecture
```
src/
├── domain/
├── ports/
└── adapters/
```

**Rejected:** Too abstract for team familiarity. Vertical slices provide similar benefits with clearer organization.

## Consequences

### Positive

- ✅ **Feature autonomy:** Entire feature lifecycle in one place
- ✅ **Reduced coupling:** Slices depend only on interfaces
- ✅ **Better testability:** Domain logic isolated from I/O
- ✅ **Easier onboarding:** New developers can focus on one slice

### Negative

- ❌ **More files:** More directories to navigate
- ❌ **Potential duplication:** Some code might be similar across slices
- ❌ **Learning curve:** Developers must understand slice boundaries

### Neutral

- ⚠️ **Shared core:** `core/` remains a shared dependency (necessary evil)
- ⚠️ **Interface discipline:** Must use interfaces for cross-slice dependencies

## Implementation Notes

1. **Each slice exports a public API** via `index.ts`
2. **Cross-slice dependencies** go through interfaces only
3. **Domain layer** never imports from infrastructure
4. **Application layer** orchestrates domain and infrastructure
5. **DI container** wires everything together at composition root

## References

- [Feature Slices - Jimmy Bogard](https://www.jimmybogard.com/vertical-slice-architecture/)
- [Clean Architecture - Robert C. Martin](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html)
- [Vertical Slice Architecture - Derek Comartin](https://www.youtube.com/watch?v=SUiWfhAhgQw)

## Related ADRs

- [ADR 002: OpenTelemetry for Tracing](./002-opentelemetry-tracing.md)
- [ADR 003: Zod for Validation](./003-zod-validation.md)
- [ADR 004: TSyringe for DI](./004-tsyringe-di.md)
