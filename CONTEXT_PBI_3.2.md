# PBI-3.2 Context Summary

**Date:** 2026-02-22 13:36 UTC  
**Agent:** M Bot (Opus 4.6)  
**Working Directory:** `/home/node/.openclaw/workspace/openclaw-lite`

---

## Feature Goal

Implement embedding generation service that:
1. Generates embeddings via OpenAI API (text-embedding-ada-002)
2. Falls back to local Xenova model when API unavailable
3. Caches embeddings to reduce costs
4. Supports batch processing for efficiency
5. Tracks costs and statistics
6. Provides clean abstraction for memory indexing

**Value delivered:** Enables semantic search over memory and conversations in Phase 3.

---

## Acceptance Criteria

✅ Generate embeddings via OpenAI (text-embedding-ada-002)  
✅ Fallback to local model (Xenova/all-MiniLM-L6-v2) when API unavailable  
✅ Batch processing support (multiple texts at once)  
✅ Caching layer to avoid regenerating embeddings  
✅ Configurable provider selection  
✅ Cost tracking for API calls

---

## Vertical Slice

**Working in:** `src/memory/` (Memory & Search slice)

**Subdirectories:**
- `domain/` - Business logic and interfaces
- `application/` - Use cases and orchestrators
- `infrastructure/` - Concrete implementations (API, model)

---

## Interfaces to Define (DIP)

1. **IEmbeddingProvider** (domain)
   - `generate(text: string): Promise<Result<number[], Error>>`
   - `generateBatch(texts: string[]): Promise<Result<number[][], Error>>`
   - `getDimensions(): number`
   - `getProviderName(): string`

2. **IEmbeddingCache** (domain)
   - `get(key: string): Promise<number[] | null>`
   - `set(key: string, embedding: number[]): Promise<void>`
   - `has(key: string): Promise<boolean>`
   - `clear(): Promise<void>`

---

## Dependencies

**From PBI-3.1:**
- DuckDBConnection (database access)
- DatabasePath (platform-specific paths)
- SchemaManager (schema already has embedding columns)

**From Phase 0:**
- Configuration system (will extend with embedding config)
- ILogger (logging)
- ITracer (tracing - if needed)

**From Phase 1:**
- PlatformPaths (for cache directory)

**New dependencies:**
- `@xenova/transformers` (local embeddings)
- `node-fetch` or native fetch (OpenAI API)

---

## Files to Create

**Domain (interfaces + pure logic):**
- `src/memory/domain/embeddings/IEmbeddingProvider.ts`
- `src/memory/domain/embeddings/IEmbeddingCache.ts`
- `src/memory/domain/embeddings/EmbeddingConfig.ts`
- `src/memory/embeddings/logic/ProviderSelector.ts` (pure)
- `src/memory/embeddings/logic/CacheKeyGenerator.ts` (pure)
- `src/memory/embeddings/logic/BatchSplitter.ts` (pure)
- `src/memory/embeddings/logic/CostEstimator.ts` (pure)
- `src/memory/embeddings/logic/ErrorClassifier.ts` (pure)

**Application (use cases):**
- `src/memory/application/embeddings/EmbeddingService.ts` (orchestrator)

**Infrastructure (implementations):**
- `src/memory/infrastructure/embeddings/OpenAIProvider.ts`
- `src/memory/infrastructure/embeddings/LocalProvider.ts`
- `src/memory/infrastructure/embeddings/FileEmbeddingCache.ts`

**Configuration:**
- Extend `src/core/config/Config.ts` with embedding fields

**Tests:**
- `tests/unit/memory/embeddings/EmbeddingLogic.test.ts` (pure functions)
- `tests/integration/memory/embeddings/OpenAIProvider.test.ts`
- `tests/integration/memory/embeddings/LocalProvider.test.ts`
- `tests/integration/memory/embeddings/EmbeddingService.test.ts`
- Test fixtures in `tests/fixtures/embeddings/`

---

## Cross-Platform Considerations

**Embedding cache location:**
- Linux: `~/.cache/openclaw-lite/embeddings/`
- Windows: `%LOCALAPPDATA%\openclaw-lite\cache\embeddings\`
- Use PlatformPaths.getCacheDir() from Phase 1

**File paths:** Use path.join() consistently, not string concatenation

**Model storage (Xenova):**
- Default: `~/.cache/huggingface/` (handled by Xenova)
- Should work on both platforms automatically

---

## Testing Approach (FCIS)

**Functional Core:**
- Provider selection logic → pure function → 100% coverage
- Cache key generation → pure function → 100% coverage
- Batch splitting → pure function → 100% coverage
- Cost estimation → pure function → 100% coverage
- Error classification → pure function → 100% coverage

**Imperative Shell:**
- OpenAI API calls → mock with nock
- Xenova model → mock or use real (integration test)
- File cache → real temp files
- EmbeddingService → mock providers

**Result:** Fast, deterministic unit tests + slower integration tests

---

## Architecture Pattern

```typescript
// Domain (interface)
export interface IEmbeddingProvider {
  generate(text: string): Promise<Result<number[], Error>>;
  // ...
}

// Infrastructure (concrete)
export class OpenAIProvider implements IEmbeddingProvider {
  constructor(
    private readonly apiKey: string,
    private readonly logger: ILogger,
    private readonly costEstimator: CostEstimator  // Inject pure logic
  ) {}
  
  async generate(text: string): Promise<Result<number[], Error>> {
    // I/O operation - calls OpenAI API
  }
}

// Application (orchestrator)
export class EmbeddingService {
  constructor(
    private readonly primaryProvider: IEmbeddingProvider,
    private readonly fallbackProvider: IEmbeddingProvider,
    private readonly cache: IEmbeddingCache,
    private readonly providerSelector: ProviderSelector,  // Pure logic
    private readonly logger: ILogger
  ) {}
  
  async generate(text: string): Promise<Result<number[], Error>> {
    // Orchestrate: check cache → select provider → generate → cache result
  }
}
```

---

## Understanding Summary (Checklist)

- [x] **Feature goal:** Enable embedding generation for semantic search
- [x] **Acceptance criteria:** OpenAI primary, local fallback, caching, batching
- [x] **Vertical slice:** memory/ (domain/application/infrastructure)
- [x] **Interfaces:** IEmbeddingProvider, IEmbeddingCache
- [x] **Dependencies:** PBI-3.1 (DuckDB), Phase 0 (config), Phase 1 (PlatformPaths)
- [x] **Files to create:** 10 source files, 4+ test files
- [x] **Cross-platform:** Use PlatformPaths for cache directory
- [x] **Testing strategy:** FCIS - pure logic 100% coverage, I/O with mocks

---

## Ready for Implementation

**Next step:** Begin Step 3 (Implementation) following this plan:

1. Create domain interfaces (IEmbeddingProvider, IEmbeddingCache)
2. Write pure logic functions (ProviderSelector, CacheKeyGenerator, etc.)
3. Write tests for pure logic (verify 100% coverage)
4. Implement OpenAIProvider with tests
5. Implement LocalProvider with tests
6. Implement EmbeddingService with tests
7. Extend configuration schema
8. Run all tests (verify passing)
9. Update documentation

**Estimated time:** 4-6 hours (following inner loop)

---

**Context gathered:** 2026-02-22 13:36 UTC  
**Status:** ✅ Ready to implement
