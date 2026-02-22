/**
 * EmbeddingService - Main orchestrator for embedding generation
 * 
 * Coordinates between providers (OpenAI/local), caching, and fallback logic.
 * Part of Application layer.
 */

import { IEmbeddingProvider } from '../../domain/embeddings/IEmbeddingProvider.js';
import { IEmbeddingCache } from '../../domain/embeddings/IEmbeddingCache.js';
import { EmbeddingConfig } from '../../domain/embeddings/EmbeddingConfig.js';
import { ILogger } from '../../../core/interfaces/ILogger.js';
import { Result } from '../../../core/types/Result.js';
import { CacheKeyGenerator } from '../../embeddings/logic/CacheKeyGenerator.js';
import { ProviderSelector } from '../../embeddings/logic/ProviderSelector.js';
import { ErrorClassifier } from '../../embeddings/logic/ErrorClassifier.js';
import { CostEstimator } from '../../embeddings/logic/CostEstimator.js';

export interface EmbeddingStats {
  totalRequests: number;
  cacheHits: number;
  cacheMisses: number;
  openaiCalls: number;
  localCalls: number;
  failedRequests: number;
  estimatedCost: number;
  averageLatencyMs: number;
}

export class EmbeddingService {
  private stats: EmbeddingStats = {
    totalRequests: 0,
    cacheHits: 0,
    cacheMisses: 0,
    openaiCalls: 0,
    localCalls: 0,
    failedRequests: 0,
    estimatedCost: 0,
    averageLatencyMs: 0,
  };

  private totalLatencyMs = 0;

  constructor(
    private readonly config: EmbeddingConfig,
    private readonly openaiProvider: IEmbeddingProvider | null,
    private readonly localProvider: IEmbeddingProvider,
    private readonly cache: IEmbeddingCache,
    private readonly logger: ILogger
  ) {}

  /**
   * Generate embedding for a single text with caching
   * 
   * @param text - Text to embed
   * @returns Result containing embedding vector
   */
  async generate(text: string): Promise<Result<number[], Error>> {
    if (text.trim().length === 0) {
      return Result.fail(new Error('Cannot generate embedding for empty text'));
    }

    const startTime = Date.now();
    this.stats.totalRequests++;

    try {
      // Check cache first (if enabled)
      if (this.config.cache?.enabled !== false) {
        const cacheKey = CacheKeyGenerator.generate(text);
        const cached = await this.cache.get(cacheKey);
        
        if (cached) {
          this.stats.cacheHits++;
          this.updateLatency(Date.now() - startTime);
          
          this.logger.debug('Cache hit for embedding');
          return Result.ok(cached);
        }
        
        this.stats.cacheMisses++;
      }

      // Generate embedding
      const result = await this.generateWithFallback([text]);
      
      if (result.isFailure()) {
        this.stats.failedRequests++;
        return Result.fail(result.getError());
      }

      const embedding = result.getValue()[0];

      // Cache the result (if enabled)
      if (this.config.cache?.enabled !== false) {
        const cacheKey = CacheKeyGenerator.generate(text);
        await this.cache.set(cacheKey, embedding);
      }

      this.updateLatency(Date.now() - startTime);
      return Result.ok(embedding);
    } catch (error) {
      this.stats.failedRequests++;
      this.updateLatency(Date.now() - startTime);
      
      this.logger.error('Unexpected error in embedding generation', error as Error);
      return Result.fail(error as Error);
    }
  }

  /**
   * Generate embeddings for multiple texts with caching
   * 
   * @param texts - Array of texts to embed
   * @returns Result containing array of embeddings
   */
  async generateBatch(texts: string[]): Promise<Result<number[][], Error>> {
    if (texts.length === 0) {
      return Result.ok([]);
    }

    const startTime = Date.now();
    this.stats.totalRequests += texts.length;

    try {
      // Check cache for all texts (if enabled)
      let uncachedIndices: number[] = [];
      const embeddings: (number[] | null)[] = new Array(texts.length).fill(null);

      if (this.config.cache?.enabled !== false) {
        const cacheKeys = CacheKeyGenerator.generateBatch(texts);
        
        for (let i = 0; i < texts.length; i++) {
          const cached = await this.cache.get(cacheKeys[i]);
          
          if (cached) {
            embeddings[i] = cached;
            this.stats.cacheHits++;
          } else {
            uncachedIndices.push(i);
            this.stats.cacheMisses++;
          }
        }

        this.logger.debug('Cache check complete', {
          total: texts.length,
          hits: texts.length - uncachedIndices.length,
          misses: uncachedIndices.length,
        });
      } else {
        uncachedIndices = texts.map((_, i) => i);
      }

      // Generate embeddings for uncached texts
      if (uncachedIndices.length > 0) {
        const uncachedTexts = uncachedIndices.map(i => texts[i]);
        const result = await this.generateWithFallback(uncachedTexts);
        
        if (result.isFailure()) {
          this.stats.failedRequests += uncachedIndices.length;
          return Result.fail(result.getError());
        }

        const newEmbeddings = result.getValue();

        // Store in array and cache
        for (let i = 0; i < uncachedIndices.length; i++) {
          const originalIndex = uncachedIndices[i];
          const embedding = newEmbeddings[i];
          embeddings[originalIndex] = embedding;

          // Cache it (if enabled)
          if (this.config.cache?.enabled !== false) {
            const cacheKey = CacheKeyGenerator.generate(texts[originalIndex]);
            await this.cache.set(cacheKey, embedding);
          }
        }
      }

      this.updateLatency(Date.now() - startTime);
      
      // All embeddings should be populated now
      return Result.ok(embeddings as number[][]);
    } catch (error) {
      this.stats.failedRequests += texts.length;
      this.updateLatency(Date.now() - startTime);
      
      this.logger.error('Unexpected error in batch embedding generation', error as Error);
      return Result.fail(error as Error);
    }
  }

  /**
   * Generate embeddings with automatic fallback logic
   * Tries primary provider, falls back to local on failure if allowed
   */
  private async generateWithFallback(texts: string[]): Promise<Result<number[][], Error>> {
    // Select initial provider
    const openaiAvailable = ProviderSelector.isOpenAIAvailable(this.config);
    const selection = ProviderSelector.select(this.config, openaiAvailable);

    // Try primary provider
    if (selection.provider === 'openai' && this.openaiProvider) {
      this.logger.debug('Using OpenAI provider');
      
      const result = await this.openaiProvider.generateBatch(texts);
      
      if (result.isSuccess()) {
        this.stats.openaiCalls += texts.length;
        
        // Update cost estimate
        const estimate = CostEstimator.estimate(texts, 'openai');
        this.stats.estimatedCost += estimate.cost;
        
        return result;
      }

      // Check if we should fallback
      const error = result.getError() as Error & { status?: number; code?: string };
      const apiError = {
        status: error.status,
        code: error.code,
        message: error.message,
      };

      if (ErrorClassifier.shouldFallbackToLocal(apiError) &&
          ProviderSelector.isFallbackAllowed(this.config)) {
        this.logger.warn('OpenAI failed, falling back to local provider', {
          error: error.message,
        });
        
        // Fall through to local provider
      } else {
        // No fallback allowed or error not fallback-eligible
        return result;
      }
    }

    // Use local provider (either primary or fallback)
    this.logger.debug('Using local provider');
    
    const result = await this.localProvider.generateBatch(texts);
    
    if (result.isSuccess()) {
      this.stats.localCalls += texts.length;
    }

    return result;
  }

  /**
   * Get service statistics
   * 
   * @returns Current stats
   */
  getStats(): EmbeddingStats {
    return { ...this.stats };
  }

  /**
   * Reset statistics
   */
  resetStats(): void {
    this.stats = {
      totalRequests: 0,
      cacheHits: 0,
      cacheMisses: 0,
      openaiCalls: 0,
      localCalls: 0,
      failedRequests: 0,
      estimatedCost: 0,
      averageLatencyMs: 0,
    };
    this.totalLatencyMs = 0;
  }

  private updateLatency(latencyMs: number): void {
    this.totalLatencyMs += latencyMs;
    this.stats.averageLatencyMs = Math.round(
      this.totalLatencyMs / this.stats.totalRequests
    );
  }
}
