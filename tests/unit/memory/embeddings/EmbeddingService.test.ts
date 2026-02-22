/**
 * Integration tests for EmbeddingService orchestrator
 * 
 * Tests caching, fallback, and provider coordination using mocks.
 */

import { EmbeddingService } from '../../../../src/memory/application/embeddings/EmbeddingService.js';
import { IEmbeddingProvider } from '../../../../src/memory/domain/embeddings/IEmbeddingProvider.js';
import { IEmbeddingCache } from '../../../../src/memory/domain/embeddings/IEmbeddingCache.js';
import { EmbeddingConfig } from '../../../../src/memory/domain/embeddings/EmbeddingConfig.js';
import { Result } from '../../../../src/core/types/Result.js';

// Mock logger
const mockLogger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
};

// Helper: create a mock provider
function createMockProvider(name: string, dimensions: number): jest.Mocked<IEmbeddingProvider> {
  const fakeEmbedding = () => new Array(dimensions).fill(0).map(() => Math.random());

  return {
    generate: jest.fn().mockImplementation(async (_text: string) =>
      Result.ok(fakeEmbedding())
    ),
    generateBatch: jest.fn().mockImplementation(async (texts: string[]) =>
      Result.ok(texts.map(() => fakeEmbedding()))
    ),
    getDimensions: jest.fn().mockReturnValue(dimensions),
    getProviderName: jest.fn().mockReturnValue(name),
    getModelName: jest.fn().mockReturnValue(`${name}-model`),
  };
}

// Helper: create a mock cache
function createMockCache(): jest.Mocked<IEmbeddingCache> {
  const store = new Map<string, number[]>();

  return {
    get: jest.fn().mockImplementation(async (key: string) => store.get(key) ?? null),
    set: jest.fn().mockImplementation(async (key: string, embedding: number[]) => {
      store.set(key, embedding);
    }),
    has: jest.fn().mockImplementation(async (key: string) => store.has(key)),
    clear: jest.fn().mockImplementation(async () => store.clear()),
    getStats: jest.fn().mockResolvedValue({ hits: 0, misses: 0, size: 0, sizeBytes: 0 }),
  };
}

describe('EmbeddingService', () => {
  let openaiProvider: jest.Mocked<IEmbeddingProvider>;
  let localProvider: jest.Mocked<IEmbeddingProvider>;
  let cache: jest.Mocked<IEmbeddingCache>;

  beforeEach(() => {
    jest.clearAllMocks();
    openaiProvider = createMockProvider('openai', 1536);
    localProvider = createMockProvider('local', 384);
    cache = createMockCache();
  });

  function createService(config: EmbeddingConfig): EmbeddingService {
    return new EmbeddingService(
      config,
      config.provider === 'local' ? null : openaiProvider,
      localProvider,
      cache,
      mockLogger as any
    );
  }

  describe('generate (single text)', () => {
    it('should generate embedding and cache it', async () => {
      const service = createService({
        provider: 'openai',
        openai: { apiKey: 'sk-test' },
        cache: { enabled: true },
      });

      const result = await service.generate('Hello world');

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toHaveLength(1536);
      expect(openaiProvider.generateBatch).toHaveBeenCalledWith(['Hello world']);
      expect(cache.set).toHaveBeenCalled();
    });

    it('should return cached embedding on second call', async () => {
      const service = createService({
        provider: 'openai',
        openai: { apiKey: 'sk-test' },
        cache: { enabled: true },
      });

      const result1 = await service.generate('Hello world');
      expect(result1.isSuccess()).toBe(true);

      const result2 = await service.generate('Hello world');
      expect(result2.isSuccess()).toBe(true);

      // Provider should only be called once (second call hits cache)
      expect(openaiProvider.generateBatch).toHaveBeenCalledTimes(1);
    });

    it('should reject empty text', async () => {
      const service = createService({ provider: 'local' });

      const result = await service.generate('  ');

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('empty');
    });

    it('should skip cache when disabled', async () => {
      const service = createService({
        provider: 'local',
        cache: { enabled: false },
      });

      await service.generate('Hello');

      expect(cache.get).not.toHaveBeenCalled();
      expect(cache.set).not.toHaveBeenCalled();
    });
  });

  describe('generateBatch', () => {
    it('should generate batch embeddings', async () => {
      const service = createService({
        provider: 'openai',
        openai: { apiKey: 'sk-test' },
      });

      const texts = ['Hello', 'World', 'Test'];
      const result = await service.generateBatch(texts);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toHaveLength(3);
      expect(openaiProvider.generateBatch).toHaveBeenCalledWith(texts);
    });

    it('should return empty array for empty input', async () => {
      const service = createService({ provider: 'local' });

      const result = await service.generateBatch([]);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toEqual([]);
    });

    it('should use cache for previously seen texts', async () => {
      const service = createService({
        provider: 'openai',
        openai: { apiKey: 'sk-test' },
        cache: { enabled: true },
      });

      // First call: all miss cache
      await service.generateBatch(['A', 'B']);

      // Second call: 'A' should be cached, only 'C' needs generation
      const result = await service.generateBatch(['A', 'C']);

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toHaveLength(2);
      
      // Second generateBatch call should only request 'C'
      expect(openaiProvider.generateBatch).toHaveBeenCalledTimes(2);
      const secondCallTexts = openaiProvider.generateBatch.mock.calls[1][0];
      expect(secondCallTexts).toEqual(['C']);
    });
  });

  describe('provider selection & fallback', () => {
    it('should use local provider when configured', async () => {
      const service = createService({ provider: 'local' });

      const result = await service.generate('Hello');

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toHaveLength(384); // Local dimensions
      expect(localProvider.generateBatch).toHaveBeenCalled();
      expect(openaiProvider.generateBatch).not.toHaveBeenCalled();
    });

    it('should fallback to local on OpenAI auth failure in auto mode', async () => {
      openaiProvider.generateBatch.mockResolvedValueOnce(
        Result.fail(Object.assign(new Error('Invalid API key'), { status: 401 }))
      );

      const service = createService({
        provider: 'auto',
        openai: { apiKey: 'sk-invalid' },
        cache: { enabled: false },
      });

      const result = await service.generate('Hello');

      expect(result.isSuccess()).toBe(true);
      expect(openaiProvider.generateBatch).toHaveBeenCalled();
      expect(localProvider.generateBatch).toHaveBeenCalled();
    });

    it('should NOT fallback when provider is explicitly openai', async () => {
      openaiProvider.generateBatch.mockResolvedValueOnce(
        Result.fail(Object.assign(new Error('Invalid API key'), { status: 401 }))
      );

      const service = createService({
        provider: 'openai',
        openai: { apiKey: 'sk-invalid' },
        cache: { enabled: false },
      });

      const result = await service.generate('Hello');

      expect(result.isFailure()).toBe(true);
      expect(localProvider.generateBatch).not.toHaveBeenCalled();
    });
  });

  describe('statistics', () => {
    it('should track request counts', async () => {
      const service = createService({
        provider: 'local',
        cache: { enabled: false },
      });

      await service.generate('A');
      await service.generate('B');

      const stats = service.getStats();
      expect(stats.totalRequests).toBe(2);
      expect(stats.localCalls).toBe(2);
    });

    it('should track cache hits and misses', async () => {
      const service = createService({
        provider: 'local',
        cache: { enabled: true },
      });

      await service.generate('A'); // miss
      await service.generate('A'); // hit

      const stats = service.getStats();
      expect(stats.cacheHits).toBe(1);
      expect(stats.cacheMisses).toBe(1);
    });

    it('should reset stats', async () => {
      const service = createService({
        provider: 'local',
        cache: { enabled: false },
      });

      await service.generate('A');
      service.resetStats();

      const stats = service.getStats();
      expect(stats.totalRequests).toBe(0);
    });
  });
});
