# Test Plan: PBI-3.2 Embedding Service

**Date:** 2026-02-22  
**PBI:** 3.2 - Embedding Service  
**Estimate:** 4 days

---

## Overview

Implement embedding generation with OpenAI API primary and local (Xenova) fallback, following FCIS pattern and DIP.

**Components:**
1. **IEmbeddingProvider** interface (domain abstraction)
2. **OpenAIProvider** (infrastructure)
3. **LocalProvider** (infrastructure - Xenova transformers)
4. **EmbeddingService** (application - orchestrator with caching)
5. **Configuration** schema extension

---

## Testing Strategy

### Functional Core (Pure Logic - 100% coverage goal)

**Pure functions to extract:**
- Provider selection logic (OpenAI vs local, auto-fallback)
- Embedding cache key generation (text hash)
- Batch size calculation/splitting
- Cost estimation (API calls × rate)
- Error classification (retryable vs fatal)

### Imperative Shell (I/O - Integration tests with mocks)

**I/O operations:**
- OpenAI API calls
- Xenova model loading/inference
- File-based cache read/write
- Configuration loading

---

## Functional Core Tests

**File:** `tests/unit/memory/embeddings/EmbeddingLogic.test.ts`

### Test Suite 1: Provider Selection Logic

```typescript
describe('ProviderSelector', () => {
  // Input: config, API availability
  // Output: selected provider type
});
```

**Tests:**

1. **Test: Should select OpenAI when configured and available**
   - Input: `{ provider: 'openai', apiKey: 'sk-xxx' }`, `apiAvailable: true`
   - Expected: `{ provider: 'openai', reason: 'configured' }`
   - Validates: Configuration preference respected

2. **Test: Should fallback to local when OpenAI unavailable**
   - Input: `{ provider: 'auto', apiKey: 'sk-xxx' }`, `apiAvailable: false`
   - Expected: `{ provider: 'local', reason: 'api_unavailable' }`
   - Validates: Automatic fallback on API failure

3. **Test: Should select local when explicitly configured**
   - Input: `{ provider: 'local' }`
   - Expected: `{ provider: 'local', reason: 'configured' }`
   - Validates: Local-only mode works

4. **Test: Should respect 'auto' mode preference for OpenAI**
   - Input: `{ provider: 'auto', apiKey: 'sk-xxx' }`, `apiAvailable: true`
   - Expected: `{ provider: 'openai', reason: 'auto_selected' }`
   - Validates: Auto mode prefers OpenAI when available

### Test Suite 2: Cache Key Generation

```typescript
describe('CacheKeyGenerator', () => {
  // Input: text string
  // Output: deterministic hash
});
```

**Tests:**

1. **Test: Should generate same hash for identical text**
   - Input: `"Hello world"` × 2
   - Expected: Both hashes equal
   - Validates: Deterministic hashing

2. **Test: Should generate different hashes for different text**
   - Input: `"Hello world"` vs `"Hello World"`
   - Expected: Different hashes
   - Validates: Case-sensitive hashing

3. **Test: Should handle empty string**
   - Input: `""`
   - Expected: Valid hash (non-empty)
   - Validates: Edge case handling

4. **Test: Should handle unicode characters**
   - Input: `"Hello 世界 🌍"`
   - Expected: Valid hash
   - Validates: Unicode support

### Test Suite 3: Batch Processing Logic

```typescript
describe('BatchSplitter', () => {
  // Input: array of texts, batch size
  // Output: array of batches
});
```

**Tests:**

1. **Test: Should split texts into batches of specified size**
   - Input: `['a', 'b', 'c', 'd', 'e']`, `batchSize: 2`
   - Expected: `[['a','b'], ['c','d'], ['e']]`
   - Validates: Correct batch splitting

2. **Test: Should handle single batch**
   - Input: `['a', 'b']`, `batchSize: 5`
   - Expected: `[['a','b']]`
   - Validates: No unnecessary splits

3. **Test: Should handle empty input**
   - Input: `[]`, `batchSize: 10`
   - Expected: `[]`
   - Validates: Empty array handling

4. **Test: Should validate batch size**
   - Input: `['a']`, `batchSize: 0`
   - Expected: Error or default to 1
   - Validates: Invalid input rejection

### Test Suite 4: Cost Estimation

```typescript
describe('CostEstimator', () => {
  // Input: text count, provider type
  // Output: estimated cost
});
```

**Tests:**

1. **Test: Should calculate OpenAI cost correctly**
   - Input: `{ texts: 100, provider: 'openai', tokensPerText: 50 }`
   - Expected: `{ cost: 0.0005, currency: 'USD' }` (based on ada-002 pricing)
   - Validates: Accurate cost calculation

2. **Test: Should return zero cost for local provider**
   - Input: `{ texts: 100, provider: 'local' }`
   - Expected: `{ cost: 0, currency: 'USD' }`
   - Validates: Local is free

3. **Test: Should handle large batches**
   - Input: `{ texts: 10000, provider: 'openai', tokensPerText: 100 }`
   - Expected: Correct cost (linear scaling)
   - Validates: Large-scale cost estimation

### Test Suite 5: Error Classification

```typescript
describe('ErrorClassifier', () => {
  // Input: error object
  // Output: { retryable: boolean, strategy: string }
});
```

**Tests:**

1. **Test: Should classify rate limit as retryable**
   - Input: `{ status: 429, message: 'Rate limit exceeded' }`
   - Expected: `{ retryable: true, strategy: 'exponential_backoff' }`
   - Validates: Rate limit handling

2. **Test: Should classify auth error as fatal**
   - Input: `{ status: 401, message: 'Invalid API key' }`
   - Expected: `{ retryable: false, strategy: 'fallback_to_local' }`
   - Validates: Auth error triggers fallback

3. **Test: Should classify network error as retryable**
   - Input: `{ code: 'ECONNRESET' }`
   - Expected: `{ retryable: true, strategy: 'retry' }`
   - Validates: Network issues handled

4. **Test: Should classify malformed request as fatal**
   - Input: `{ status: 400, message: 'Bad request' }`
   - Expected: `{ retryable: false, strategy: 'error' }`
   - Validates: Client errors not retried

---

## Integration Tests

### File: `tests/integration/memory/embeddings/OpenAIProvider.test.ts`

**Mocked dependencies:** OpenAI API via nock/msw

**Setup:** Mock HTTP responses for embeddings endpoint

1. **Test: Should generate embedding via OpenAI API**
   - Setup: Mock successful API response with sample embedding
   - Input: `"Hello world"`
   - Expected: Returns array of 1536 floats
   - Validates: API integration works

2. **Test: Should handle batch requests**
   - Setup: Mock batch API response
   - Input: `["text1", "text2", "text3"]`
   - Expected: Returns 3 embeddings (1536 floats each)
   - Validates: Batch processing

3. **Test: Should retry on rate limit (429)**
   - Setup: Mock 429 response first, success second
   - Input: `"test"`
   - Expected: Retries and succeeds
   - Validates: Retry logic

4. **Test: Should fail on auth error (401)**
   - Setup: Mock 401 response
   - Input: `"test"`
   - Expected: Result.fail with auth error
   - Validates: Auth error handling

5. **Test: Should respect batch size limit (100)**
   - Setup: Mock API responses
   - Input: 150 texts
   - Expected: Makes 2 API calls (100 + 50)
   - Validates: Batch size enforcement

6. **Test: Should include API key in request headers**
   - Setup: Spy on fetch call
   - Input: `"test"`, apiKey: `"sk-test123"`
   - Expected: Header includes `Authorization: Bearer sk-test123`
   - Validates: Auth header correct

### File: `tests/integration/memory/embeddings/LocalProvider.test.ts`

**Mocked dependencies:** Xenova model loading (or use real for integration)

1. **Test: Should initialize Xenova model**
   - Setup: Mock pipeline creation
   - Expected: Model loaded successfully
   - Validates: Model initialization

2. **Test: Should generate embedding via local model**
   - Setup: Mock model inference
   - Input: `"Hello world"`
   - Expected: Returns array of 384 floats (MiniLM-L6-v2 size)
   - Validates: Local generation works

3. **Test: Should handle model loading failure**
   - Setup: Mock pipeline failure
   - Expected: Result.fail with clear error
   - Validates: Model load error handling

4. **Test: Should process batch locally**
   - Setup: Mock model
   - Input: `["text1", "text2", "text3"]`
   - Expected: 3 embeddings generated
   - Validates: Batch processing

5. **Test: Should normalize embeddings**
   - Setup: Mock model output
   - Expected: L2 normalized vectors (magnitude = 1.0)
   - Validates: Normalization for cosine similarity

### File: `tests/integration/memory/embeddings/EmbeddingService.test.ts`

**Mocked dependencies:** IEmbeddingProvider (mock both OpenAI and Local)

1. **Test: Should use OpenAI provider when configured**
   - Setup: Mock OpenAI provider returns success
   - Config: `{ provider: 'openai', apiKey: 'sk-test' }`
   - Input: `"test"`
   - Expected: Uses OpenAI provider, not local
   - Validates: Provider selection

2. **Test: Should fallback to local when OpenAI fails**
   - Setup: Mock OpenAI fails, local succeeds
   - Config: `{ provider: 'auto' }`
   - Input: `"test"`
   - Expected: Attempts OpenAI, falls back to local
   - Validates: Auto-fallback logic

3. **Test: Should cache embeddings**
   - Setup: Mock provider
   - Input: `"test"` × 2 (same text twice)
   - Expected: Provider called once, second returns cached
   - Validates: Caching works

4. **Test: Should batch multiple texts**
   - Setup: Mock provider with batch support
   - Input: `["a", "b", "c"]`
   - Expected: Single batch call, not 3 separate calls
   - Validates: Batch optimization

5. **Test: Should track statistics**
   - Setup: Mock providers
   - Operations: Generate 5 embeddings (3 cached)
   - Expected: Stats show 5 total, 3 cache hits, 2 misses
   - Validates: Statistics tracking

6. **Test: Should estimate costs**
   - Setup: Mock OpenAI provider
   - Input: 100 texts
   - Expected: Cost estimate included in stats
   - Validates: Cost tracking

7. **Test: Should handle empty text gracefully**
   - Input: `""`
   - Expected: Result.fail or returns zero vector
   - Validates: Empty input handling

8. **Test: Should handle very long text**
   - Input: 10,000 char string
   - Expected: Truncates or chunks appropriately
   - Validates: Long text handling

---

## Test Fixtures

### Fixture 1: Mock OpenAI API Responses

**Location:** `tests/fixtures/embeddings/openai-responses.json`

```json
{
  "single": {
    "data": [{ "embedding": [0.1, 0.2, ...] }],
    "usage": { "total_tokens": 8 }
  },
  "batch": {
    "data": [
      { "embedding": [0.1, 0.2, ...] },
      { "embedding": [0.3, 0.4, ...] },
      { "embedding": [0.5, 0.6, ...] }
    ],
    "usage": { "total_tokens": 24 }
  },
  "rate_limit": {
    "error": {
      "message": "Rate limit exceeded",
      "type": "rate_limit_error",
      "code": "rate_limit_exceeded"
    }
  },
  "auth_error": {
    "error": {
      "message": "Invalid API key",
      "type": "invalid_request_error",
      "code": "invalid_api_key"
    }
  }
}
```

### Fixture 2: Sample Embeddings

**Location:** `tests/fixtures/embeddings/sample-embeddings.ts`

```typescript
export const SAMPLE_EMBEDDINGS = {
  // 1536-dimensional (OpenAI)
  openai: new Array(1536).fill(0).map(() => Math.random()),
  
  // 384-dimensional (MiniLM-L6-v2)
  local: new Array(384).fill(0).map(() => Math.random()),
  
  // Normalized (for testing)
  normalized: (size: number) => {
    const vec = new Array(size).fill(0).map(() => Math.random() - 0.5);
    const magnitude = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
    return vec.map(v => v / magnitude);
  },
};
```

### Fixture 3: Test Texts

**Location:** `tests/fixtures/embeddings/test-texts.ts`

```typescript
export const TEST_TEXTS = {
  short: "Hello world",
  medium: "The quick brown fox jumps over the lazy dog. This is a medium-length test text for embedding generation.",
  long: "Lorem ipsum...".repeat(100), // ~10000 chars
  empty: "",
  unicode: "Hello 世界 🌍",
  markdown: "# Title\n\n## Section\n\nContent with **bold** and *italic*.",
};
```

---

## Edge Cases to Cover

### Empty/Invalid Input
- [ ] Empty string
- [ ] Null/undefined
- [ ] Whitespace-only string
- [ ] Very long text (>10000 chars)
- [ ] Unicode/emoji heavy text

### API Errors
- [ ] Rate limit (429) - should retry
- [ ] Auth error (401) - should fallback
- [ ] Network timeout - should retry
- [ ] Malformed response - should error
- [ ] API down (500) - should retry then fallback

### Local Model
- [ ] Model download on first use
- [ ] Model loading failure
- [ ] Inference error
- [ ] Memory constraints (large batches)

### Caching
- [ ] Cache hit (same text)
- [ ] Cache miss (new text)
- [ ] Cache persistence (save/load from disk)
- [ ] Cache eviction (LRU when full)
- [ ] Cache corruption handling

### Batching
- [ ] Batch size exactly at limit (100 for OpenAI)
- [ ] Batch size over limit (splits into multiple)
- [ ] Single text (no batching needed)
- [ ] Empty batch

---

## Integration Test Setup

### Mock HTTP Client (for OpenAI)

```typescript
import nock from 'nock';

const mockOpenAISuccess = (texts: string | string[]) => {
  const input = Array.isArray(texts) ? texts : [texts];
  nock('https://api.openai.com')
    .post('/v1/embeddings')
    .reply(200, {
      data: input.map(() => ({
        embedding: new Array(1536).fill(0.1),
      })),
      usage: { total_tokens: input.length * 8 },
    });
};

const mockOpenAIRateLimit = () => {
  nock('https://api.openai.com')
    .post('/v1/embeddings')
    .reply(429, {
      error: {
        message: 'Rate limit exceeded',
        type: 'rate_limit_error',
      },
    });
};
```

### Mock Xenova Pipeline

```typescript
jest.mock('@xenova/transformers', () => ({
  pipeline: jest.fn().mockResolvedValue({
    // Mock model inference
    __call__: jest.fn().mockResolvedValue({
      data: new Array(384).fill(0.1),
    }),
  }),
}));
```

---

## Test Execution Plan

### Phase 1: Functional Core (Pure Logic)
**Duration:** 2 hours  
**Coverage target:** 100%

1. Write pure functions for provider selection
2. Write tests for provider selection logic
3. Write pure functions for cache key generation
4. Write tests for cache key generation
5. Write pure functions for batch splitting
6. Write tests for batch splitting
7. Write pure functions for cost estimation
8. Write tests for cost estimation
9. Write pure functions for error classification
10. Write tests for error classification

**Validation:** Run `npm test -- tests/unit/memory/embeddings/EmbeddingLogic.test.ts`  
**Expected:** All tests passing, 100% coverage

### Phase 2: OpenAI Provider Implementation
**Duration:** 3 hours  
**Coverage target:** 90%

1. Create IEmbeddingProvider interface (domain)
2. Implement OpenAIProvider (infrastructure)
3. Write integration tests with mocked HTTP
4. Test batch processing
5. Test retry logic
6. Test error handling

**Validation:** Run `npm test -- tests/integration/memory/embeddings/OpenAIProvider.test.ts`  
**Expected:** All tests passing

### Phase 3: Local Provider Implementation
**Duration:** 3 hours  
**Coverage target:** 85%

1. Implement LocalProvider (infrastructure)
2. Write integration tests (mock or real Xenova)
3. Test model initialization
4. Test inference
5. Test batch processing
6. Test error handling

**Validation:** Run `npm test -- tests/integration/memory/embeddings/LocalProvider.test.ts`  
**Expected:** All tests passing

### Phase 4: EmbeddingService Orchestrator
**Duration:** 4 hours  
**Coverage target:** 95%

1. Implement EmbeddingService (application)
2. Inject pure logic functions
3. Coordinate providers
4. Add caching layer
5. Add statistics tracking
6. Write integration tests
7. Test fallback logic
8. Test caching behavior

**Validation:** Run `npm test -- tests/integration/memory/embeddings/EmbeddingService.test.ts`  
**Expected:** All tests passing

### Phase 5: Configuration Integration
**Duration:** 1 hour

1. Extend config schema
2. Add validation
3. Update ConfigLoader tests
4. Write config parsing tests

**Validation:** Run `npm test -- tests/unit/core/config/`  
**Expected:** All tests passing

---

## Validation Checklist

Before proceeding to implementation:

- [x] Every test has **specific, verifiable assertions** (no `.toBeDefined()` only)
- [x] Each test validates a **concrete requirement from PBI**
- [x] Edge cases covered (empty, errors, large inputs)
- [x] Test fixtures are realistic and complete
- [x] Mock strategy is clear (HTTP for OpenAI, mock module for Xenova)
- [x] FCIS pattern followed (pure logic separated from I/O)
- [x] Test organization matches code structure (unit vs integration)

---

## Success Metrics

**Test counts (estimated):**
- Functional Core: 15 tests
- OpenAI Provider: 8 tests
- Local Provider: 6 tests
- EmbeddingService: 12 tests
- Configuration: 5 tests
- **Total:** ~46 new tests

**Coverage targets:**
- Functional core: 100%
- Integration: 90%
- Overall: 95%+

**Performance targets:**
- Unit tests: <5 seconds total
- Integration tests: <15 seconds total
- No timeouts or hangs

---

## Next Step: Implementation

With this test plan, I'll implement:
1. Pure logic first (functional core)
2. Tests for pure logic (verify determinism)
3. I/O implementations (imperative shell)
4. Integration tests (with mocks)

**All code will be test-driven: tests written alongside or before implementation.**

---

**Plan created:** 2026-02-22 13:35 UTC  
**Ready for:** Step 3 (Implementation)
