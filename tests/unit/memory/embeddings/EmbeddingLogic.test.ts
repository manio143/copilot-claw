/**
 * Tests for embedding pure logic (Functional Core)
 * 
 * Tests deterministic, pure functions with 100% coverage goal.
 */

import { CacheKeyGenerator } from '../../../../src/memory/embeddings/logic/CacheKeyGenerator.js';
import { BatchSplitter } from '../../../../src/memory/embeddings/logic/BatchSplitter.js';
import { CostEstimator, type ProviderType } from '../../../../src/memory/embeddings/logic/CostEstimator.js';
import { ProviderSelector } from '../../../../src/memory/embeddings/logic/ProviderSelector.js';
import { ErrorClassifier, type ApiError } from '../../../../src/memory/embeddings/logic/ErrorClassifier.js';
import { EmbeddingConfig } from '../../../../src/memory/domain/embeddings/EmbeddingConfig.js';

describe('EmbeddingLogic - Functional Core', () => {
  describe('CacheKeyGenerator', () => {
    it('should generate same hash for identical text', () => {
      const key1 = CacheKeyGenerator.generate('Hello world');
      const key2 = CacheKeyGenerator.generate('Hello world');
      
      expect(key1).toBe(key2);
      expect(key1).toHaveLength(32); // MD5 hex length
    });

    it('should generate different hashes for different text', () => {
      const key1 = CacheKeyGenerator.generate('Hello world');
      const key2 = CacheKeyGenerator.generate('Hello World'); // Different case
      
      expect(key1).not.toBe(key2);
    });

    it('should handle empty string', () => {
      const key = CacheKeyGenerator.generate('');
      
      expect(key).toBeTruthy();
      expect(key).toHaveLength(32);
    });

    it('should handle unicode characters', () => {
      const key = CacheKeyGenerator.generate('Hello 世界 🌍');
      
      expect(key).toBeTruthy();
      expect(key).toHaveLength(32);
    });

    it('should generate batch of keys', () => {
      const texts = ['a', 'b', 'c'];
      const keys = CacheKeyGenerator.generateBatch(texts);
      
      expect(keys).toHaveLength(3);
      expect(keys[0]).not.toBe(keys[1]);
      expect(keys[1]).not.toBe(keys[2]);
    });
  });

  describe('BatchSplitter', () => {
    it('should split array into batches of specified size', () => {
      const items = ['a', 'b', 'c', 'd', 'e'];
      const batches = BatchSplitter.split(items, 2);
      
      expect(batches).toEqual([
        ['a', 'b'],
        ['c', 'd'],
        ['e'],
      ]);
    });

    it('should handle single batch when items <= batch size', () => {
      const items = ['a', 'b'];
      const batches = BatchSplitter.split(items, 5);
      
      expect(batches).toEqual([['a', 'b']]);
    });

    it('should handle empty input', () => {
      const batches = BatchSplitter.split([], 10);
      
      expect(batches).toEqual([]);
    });

    it('should throw on invalid batch size', () => {
      expect(() => BatchSplitter.split(['a'], 0)).toThrow('greater than 0');
      expect(() => BatchSplitter.split(['a'], -1)).toThrow('greater than 0');
    });

    it('should calculate batch count correctly', () => {
      expect(BatchSplitter.calculateBatchCount(0, 10)).toBe(0);
      expect(BatchSplitter.calculateBatchCount(10, 10)).toBe(1);
      expect(BatchSplitter.calculateBatchCount(11, 10)).toBe(2);
      expect(BatchSplitter.calculateBatchCount(25, 10)).toBe(3);
    });
  });

  describe('CostEstimator', () => {
    it('should calculate OpenAI cost correctly', () => {
      const texts = [
        'a'.repeat(400), // ~100 tokens
        'b'.repeat(400), // ~100 tokens
      ];
      const estimate = CostEstimator.estimate(texts, 'openai');
      
      expect(estimate.provider).toBe('openai');
      expect(estimate.estimatedTokens).toBe(200);
      expect(estimate.cost).toBeCloseTo(0.00002, 5); // 200 tokens * $0.0001/1K
      expect(estimate.currency).toBe('USD');
    });

    it('should return zero cost for local provider', () => {
      const texts = ['a'.repeat(1000)];
      const estimate = CostEstimator.estimate(texts, 'local');
      
      expect(estimate.provider).toBe('local');
      expect(estimate.cost).toBe(0);
      expect(estimate.estimatedTokens).toBe(0);
    });

    it('should handle large batches', () => {
      const texts = new Array(100).fill('a'.repeat(400)); // 100 texts, ~10K tokens
      const estimate = CostEstimator.estimate(texts, 'openai');
      
      expect(estimate.estimatedTokens).toBe(10000);
      expect(estimate.cost).toBeCloseTo(0.001, 5);
    });

    it('should estimate tokens for text', () => {
      const tokens = CostEstimator.estimateTokens('a'.repeat(400));
      
      expect(tokens).toBe(100); // 400 chars / 4
    });

    it('should calculate actual cost from token usage', () => {
      const cost = CostEstimator.calculateActualCost(1000, 'openai');
      
      expect(cost).toBeCloseTo(0.0001, 5);
    });

    it('should return zero for local actual cost', () => {
      const cost = CostEstimator.calculateActualCost(1000, 'local');
      
      expect(cost).toBe(0);
    });
  });

  describe('ProviderSelector', () => {
    it('should select OpenAI when explicitly configured and available', () => {
      const config: EmbeddingConfig = { provider: 'openai' };
      const selection = ProviderSelector.select(config, true);
      
      expect(selection.provider).toBe('openai');
      expect(selection.reason).toContain('explicitly configured');
    });

    it('should throw when OpenAI configured but unavailable', () => {
      const config: EmbeddingConfig = { provider: 'openai' };
      
      expect(() => ProviderSelector.select(config, false))
        .toThrow('API key not available');
    });

    it('should select local when explicitly configured', () => {
      const config: EmbeddingConfig = { provider: 'local' };
      const selection = ProviderSelector.select(config, false);
      
      expect(selection.provider).toBe('local');
      expect(selection.reason).toContain('explicitly configured');
    });

    it('should prefer OpenAI in auto mode when available', () => {
      const config: EmbeddingConfig = { provider: 'auto' };
      const selection = ProviderSelector.select(config, true);
      
      expect(selection.provider).toBe('openai');
      expect(selection.reason).toContain('auto-selected');
      expect(selection.reason).toContain('available');
    });

    it('should fallback to local in auto mode when OpenAI unavailable', () => {
      const config: EmbeddingConfig = { provider: 'auto' };
      const selection = ProviderSelector.select(config, false);
      
      expect(selection.provider).toBe('local');
      expect(selection.reason).toContain('auto-selected');
      expect(selection.reason).toContain('unavailable');
    });

    it('should detect OpenAI availability from config', () => {
      const withKey: EmbeddingConfig = {
        provider: 'auto',
        openai: { apiKey: 'sk-test123' },
      };
      const withoutKey: EmbeddingConfig = {
        provider: 'auto',
        openai: { apiKey: '' },
      };
      
      expect(ProviderSelector.isOpenAIAvailable(withKey)).toBe(true);
      expect(ProviderSelector.isOpenAIAvailable(withoutKey)).toBe(false);
    });

    it('should allow fallback in auto mode', () => {
      expect(ProviderSelector.isFallbackAllowed({ provider: 'auto' })).toBe(true);
      expect(ProviderSelector.isFallbackAllowed({ provider: 'local' })).toBe(true);
      expect(ProviderSelector.isFallbackAllowed({ provider: 'openai' })).toBe(false);
    });
  });

  describe('ErrorClassifier', () => {
    it('should classify rate limit (429) as retryable with backoff', () => {
      const error: ApiError = {
        status: 429,
        message: 'Rate limit exceeded',
      };
      const classification = ErrorClassifier.classify(error);
      
      expect(classification.retryable).toBe(true);
      expect(classification.strategy).toBe('exponential_backoff');
      expect(classification.reason).toContain('Rate limit');
    });

    it('should classify auth error (401) as fallback to local', () => {
      const error: ApiError = {
        status: 401,
        message: 'Invalid API key',
      };
      const classification = ErrorClassifier.classify(error);
      
      expect(classification.retryable).toBe(false);
      expect(classification.strategy).toBe('fallback_to_local');
      expect(classification.reason).toContain('Authentication');
    });

    it('should classify network error as retryable', () => {
      const error: ApiError = {
        code: 'ECONNRESET',
        message: 'Connection reset',
      };
      const classification = ErrorClassifier.classify(error);
      
      expect(classification.retryable).toBe(true);
      expect(classification.strategy).toBe('retry');
      expect(classification.reason).toContain('Network');
    });

    it('should classify client error (400) as fatal', () => {
      const error: ApiError = {
        status: 400,
        message: 'Bad request',
      };
      const classification = ErrorClassifier.classify(error);
      
      expect(classification.retryable).toBe(false);
      expect(classification.strategy).toBe('error');
      expect(classification.reason).toContain('Client error');
    });

    it('should classify server error (500) as retryable', () => {
      const error: ApiError = {
        status: 500,
        message: 'Internal server error',
      };
      const classification = ErrorClassifier.classify(error);
      
      expect(classification.retryable).toBe(true);
      expect(classification.strategy).toBe('retry');
      expect(classification.reason).toContain('Server error');
    });

    it('should detect fallback trigger', () => {
      const authError: ApiError = { status: 401, message: 'Unauthorized' };
      const networkError: ApiError = { code: 'ECONNRESET', message: 'Reset' };
      
      expect(ErrorClassifier.shouldFallbackToLocal(authError)).toBe(true);
      expect(ErrorClassifier.shouldFallbackToLocal(networkError)).toBe(false);
    });

    it('should calculate exponential backoff delays', () => {
      expect(ErrorClassifier.calculateRetryDelay(1, 'exponential_backoff')).toBe(1000);
      expect(ErrorClassifier.calculateRetryDelay(2, 'exponential_backoff')).toBe(2000);
      expect(ErrorClassifier.calculateRetryDelay(3, 'exponential_backoff')).toBe(4000);
      expect(ErrorClassifier.calculateRetryDelay(4, 'exponential_backoff')).toBe(8000);
      expect(ErrorClassifier.calculateRetryDelay(5, 'exponential_backoff')).toBe(16000);
      expect(ErrorClassifier.calculateRetryDelay(6, 'exponential_backoff')).toBe(16000); // Max
    });

    it('should calculate fixed delay for simple retry', () => {
      expect(ErrorClassifier.calculateRetryDelay(1, 'retry')).toBe(1000);
      expect(ErrorClassifier.calculateRetryDelay(5, 'retry')).toBe(1000);
    });

    it('should return zero delay for non-retry strategies', () => {
      expect(ErrorClassifier.calculateRetryDelay(1, 'error')).toBe(0);
      expect(ErrorClassifier.calculateRetryDelay(1, 'fallback_to_local')).toBe(0);
    });
  });
});
