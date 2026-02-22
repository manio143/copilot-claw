/**
 * Memory module - DuckDB foundation + embedding generation
 */

// Database layer (PBI-3.1)
export { DuckDBConnection } from './database/DuckDBConnection.js';
export { DatabasePath } from './database/DatabasePath.js';
export { SchemaManager } from './database/SchemaManager.js';

// Embedding interfaces (PBI-3.2)
export type { IEmbeddingProvider } from './domain/embeddings/IEmbeddingProvider.js';
export type { IEmbeddingCache, CacheStats } from './domain/embeddings/IEmbeddingCache.js';
export type {
  EmbeddingConfig,
  OpenAIEmbeddingConfig,
  LocalEmbeddingConfig,
  EmbeddingCacheConfig,
} from './domain/embeddings/EmbeddingConfig.js';

// Embedding pure logic (PBI-3.2)
export { CacheKeyGenerator } from './embeddings/logic/CacheKeyGenerator.js';
export { BatchSplitter } from './embeddings/logic/BatchSplitter.js';
export { CostEstimator, type CostEstimate } from './embeddings/logic/CostEstimator.js';
export { ProviderSelector, type ProviderSelection } from './embeddings/logic/ProviderSelector.js';
export { ErrorClassifier, type ErrorClassification, type ApiError } from './embeddings/logic/ErrorClassifier.js';

// Embedding implementations (PBI-3.2)
export { OpenAIProvider } from './infrastructure/embeddings/OpenAIProvider.js';
export { LocalProvider } from './infrastructure/embeddings/LocalProvider.js';
export { FileEmbeddingCache } from './infrastructure/embeddings/FileEmbeddingCache.js';

// Embedding service (PBI-3.2)
export { EmbeddingService, type EmbeddingStats } from './application/embeddings/EmbeddingService.js';
