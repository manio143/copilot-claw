/**
 * LocalProvider - Local embedding provider using Xenova transformers
 * 
 * Implements IEmbeddingProvider using local transformer models.
 * Runs inference locally without API calls (privacy, offline, no cost).
 * Part of Imperative Shell (I/O operations).
 */

import { IEmbeddingProvider } from '../../domain/embeddings/IEmbeddingProvider.js';
import { LocalEmbeddingConfig } from '../../domain/embeddings/EmbeddingConfig.js';
import { ILogger } from '../../../core/interfaces/ILogger.js';
import { Result } from '../../../core/types/Result.js';
import { BatchSplitter } from '../../embeddings/logic/BatchSplitter.js';

// Xenova transformers types (simplified)
interface FeatureExtractionPipeline {
  (text: string | string[], options?: { pooling?: string; normalize?: boolean }): Promise<{
    data: Float32Array;
  }>;
}

export class LocalProvider implements IEmbeddingProvider {
  private static readonly DEFAULT_MODEL = 'Xenova/all-MiniLM-L6-v2';
  private static readonly EMBEDDING_DIMENSIONS = 384;
  private static readonly MAX_BATCH_SIZE = 32; // Conservative for local inference

  private model: FeatureExtractionPipeline | null = null;
  private readonly modelName: string;
  private readonly device: 'cpu' | 'gpu';
  private readonly maxBatchSize: number;

  constructor(
    config: LocalEmbeddingConfig,
    private readonly logger: ILogger
  ) {
    this.modelName = config.model || LocalProvider.DEFAULT_MODEL;
    this.device = config.device || 'cpu';
    this.maxBatchSize = config.maxBatchSize || LocalProvider.MAX_BATCH_SIZE;
  }

  /**
   * Initialize the local model
   * Downloads model on first use (cached afterwards)
   */
  private async ensureModel(): Promise<Result<void, Error>> {
    if (this.model) {
      return Result.ok(undefined);
    }

    try {
      this.logger.info('Loading local embedding model', {
        model: this.modelName,
        device: this.device,
      });

      // Dynamic import of @xenova/transformers
      const { pipeline } = await import('@xenova/transformers');

      const startTime = Date.now();
      
      this.model = await pipeline(
        'feature-extraction' as any,
        this.modelName
      ) as FeatureExtractionPipeline;

      const duration = Date.now() - startTime;

      this.logger.info('Local embedding model loaded', {
        model: this.modelName,
        durationMs: duration,
      });

      return Result.ok(undefined);
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to load local embedding model', err, {
        model: this.modelName,
      });
      
      return Result.fail(
        new Error(`Failed to load local model ${this.modelName}: ${err.message}`)
      );
    }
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

    // Ensure model is loaded
    const initResult = await this.ensureModel();
    if (initResult.isFailure()) {
      return Result.fail(initResult.getError());
    }

    this.logger.info('Generating embeddings locally', {
      count: texts.length,
      model: this.modelName,
    });

    try {
      // Split into batches for memory efficiency
      const batches = BatchSplitter.split(texts, this.maxBatchSize);
      const allEmbeddings: number[][] = [];

      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        
        this.logger.debug('Processing local batch', {
          batchIndex: i + 1,
          batchCount: batches.length,
          batchSize: batch.length,
        });

        const batchEmbeddings = await this.processBatch(batch);
        allEmbeddings.push(...batchEmbeddings);
      }

      this.logger.info('Local embeddings generated successfully', {
        count: texts.length,
        batches: batches.length,
      });

      return Result.ok(allEmbeddings);
    } catch (error) {
      this.logger.error('Error generating local embeddings', error as Error);
      return Result.fail(error as Error);
    }
  }

  private async processBatch(texts: string[]): Promise<number[][]> {
    const embeddings: number[][] = [];

    // Process each text in batch
    // (Xenova pipeline doesn't batch well, so we iterate)
    for (const text of texts) {
      const output = await this.model!(text, {
        pooling: 'mean',
        normalize: true,
      });

      // Convert tensor to array
      const embedding = Array.from(output.data as Float32Array);
      embeddings.push(embedding);
    }

    return embeddings;
  }

  getDimensions(): number {
    return LocalProvider.EMBEDDING_DIMENSIONS;
  }

  getProviderName(): string {
    return 'local';
  }

  getModelName(): string {
    return this.modelName;
  }
}
