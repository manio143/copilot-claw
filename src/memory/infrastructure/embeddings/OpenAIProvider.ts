/**
 * OpenAIProvider - OpenAI API embedding provider implementation
 * 
 * Implements IEmbeddingProvider using OpenAI's text-embedding-ada-002 model.
 * Part of Imperative Shell (I/O operations).
 */

import { IEmbeddingProvider } from '../../domain/embeddings/IEmbeddingProvider.js';
import { OpenAIEmbeddingConfig } from '../../domain/embeddings/EmbeddingConfig.js';
import { ILogger } from '../../../core/interfaces/ILogger.js';
import { Result } from '../../../core/types/Result.js';
import { CostEstimator } from '../../embeddings/logic/CostEstimator.js';
import { ErrorClassifier, type ApiError } from '../../embeddings/logic/ErrorClassifier.js';
import { BatchSplitter } from '../../embeddings/logic/BatchSplitter.js';

interface OpenAIEmbeddingResponse {
  data: Array<{
    embedding: number[];
    index: number;
  }>;
  usage: {
    total_tokens: number;
  };
}

interface OpenAIError {
  error: {
    message: string;
    type: string;
    code?: string;
  };
}

export class OpenAIProvider implements IEmbeddingProvider {
  private static readonly DEFAULT_MODEL = 'text-embedding-ada-002';
  private static readonly DEFAULT_BASE_URL = 'https://api.openai.com';
  private static readonly MAX_BATCH_SIZE = 100; // OpenAI limit
  private static readonly EMBEDDING_DIMENSIONS = 1536;

  private readonly model: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;

  constructor(
    private readonly config: OpenAIEmbeddingConfig,
    private readonly logger: ILogger
  ) {
    this.model = config.model || OpenAIProvider.DEFAULT_MODEL;
    this.baseUrl = config.baseUrl || OpenAIProvider.DEFAULT_BASE_URL;
    this.timeoutMs = config.timeoutMs || 30000;
    this.maxRetries = config.maxRetries || 3;
  }

  async generate(text: string): Promise<Result<number[], Error>> {
    const result = await this.generateBatch([text]);
    
    if (result.isFailure()) {
      return Result.fail(result.getError());
    }

    return Result.ok(result.getValue()[0]);
  }

  async generateBatch(texts: string[]): Promise<Result<number[][], Error>> {
    if (texts.length === 0) {
      return Result.ok([]);
    }

    // Empty text handling
    if (texts.some(t => t.trim().length === 0)) {
      return Result.fail(new Error('Cannot generate embedding for empty text'));
    }

    this.logger.info('Generating embeddings via OpenAI', {
      count: texts.length,
      model: this.model,
    });

    // Split into batches if needed
    const batches = BatchSplitter.split(texts, OpenAIProvider.MAX_BATCH_SIZE);
    const allEmbeddings: number[][] = [];

    try {
      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        
        this.logger.debug('Processing batch', {
          batchIndex: i + 1,
          batchCount: batches.length,
          batchSize: batch.length,
        });

        const result = await this.generateBatchInternal(batch);
        
        if (result.isFailure()) {
          return result;
        }

        const batchEmbeddings = result.getValue();
        allEmbeddings.push(...batchEmbeddings);
      }

      this.logger.info('OpenAI embeddings generated successfully', {
        count: texts.length,
        batches: batches.length,
      });

      return Result.ok(allEmbeddings);
    } catch (error) {
      this.logger.error('Unexpected error generating embeddings', error as Error);
      return Result.fail(error as Error);
    }
  }

  private async generateBatchInternal(
    texts: string[],
    attemptNumber = 1
  ): Promise<Result<number[][], Error>> {
    try {
      const response = await this.callAPI(texts);

      // Sort by index to ensure correct order
      const sorted = response.data.sort((a, b) => a.index - b.index);
      const embeddings = sorted.map(item => item.embedding);

      // Update cost estimate
      const cost = CostEstimator.calculateActualCost(response.usage.total_tokens, 'openai');
      this.logger.debug('Batch embeddings generated', {
        count: texts.length,
        tokens: response.usage.total_tokens,
        cost: `$${cost.toFixed(5)}`,
      });

      return Result.ok(embeddings);
    } catch (error) {
      const err = error as Error & { status?: number; code?: string };
      
      const apiError: ApiError = {
        status: err.status,
        code: err.code,
        message: err.message,
      };

      const classification = ErrorClassifier.classify(apiError);

      // Handle retryable errors
      if (classification.retryable && attemptNumber <= this.maxRetries) {
        const delay = ErrorClassifier.calculateRetryDelay(
          attemptNumber,
          classification.strategy
        );

        this.logger.warn(`Retry attempt ${attemptNumber}/${this.maxRetries}`, {
          error: err.message,
          delayMs: delay,
          strategy: classification.strategy,
        });

        await this.sleep(delay);
        return this.generateBatchInternal(texts, attemptNumber + 1);
      }

      // Non-retryable or max retries exceeded
      this.logger.error('OpenAI embedding generation failed', err, {
        classification,
        attemptNumber,
      });

      return Result.fail(
        new Error(`${classification.reason}: ${err.message}`)
      );
    }
  }

  private async callAPI(texts: string[]): Promise<OpenAIEmbeddingResponse> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}/v1/embeddings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          input: texts,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorData = await response.json() as OpenAIError;
        const error = new Error(errorData.error.message) as Error & { 
          status: number;
          code?: string;
        };
        error.status = response.status;
        error.code = errorData.error.code;
        throw error;
      }

      return await response.json() as OpenAIEmbeddingResponse;
    } catch (error) {
      clearTimeout(timeoutId);
      
      // Handle abort (timeout)
      if ((error as Error).name === 'AbortError') {
        const timeoutError = new Error('Request timeout') as Error & { code: string };
        timeoutError.code = 'ETIMEDOUT';
        throw timeoutError;
      }
      
      throw error;
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  getDimensions(): number {
    return OpenAIProvider.EMBEDDING_DIMENSIONS;
  }

  getProviderName(): string {
    return 'openai';
  }

  getModelName(): string {
    return this.model;
  }
}
