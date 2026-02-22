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

// Memory indexing (PBI-3.3)
export { ContentChunker, type ContentChunk, type ChunkerOptions } from './indexing/ContentChunker.js';
export { TagExtractor, type TagExtractionResult } from './indexing/TagExtractor.js';
export { ImportanceScorer, type ImportanceResult } from './indexing/ImportanceScorer.js';
export { MemoryIndexer, type IndexingResult, type IndexingOptions } from './indexing/MemoryIndexer.js';
export { IndexManager, type IndexStats } from './indexing/IndexManager.js';
export { FileWatcher, type FileWatcherOptions } from './indexing/FileWatcher.js';

// Conversation indexing (PBI-3.4)
export type { ConversationMessage, MessageRole, BufferConfig } from './conversation/ConversationMessage.js';
export { ConversationBuffer } from './conversation/ConversationBuffer.js';
export { ConversationIndexer, type ConversationIndexerOptions } from './conversation/ConversationIndexer.js';

// Search (PBI-3.5)
export type { SearchOptions, SearchResult, SearchResponse, SearchSource } from './search/SearchOptions.js';
export { RelevanceScorer, type ScoringWeights } from './search/RelevanceScorer.js';
export { MemorySearch } from './search/MemorySearch.js';

// Agent tools (PBI-3.6)
export { SearchMemoryTool } from './tools/SearchMemoryTool.js';

// Compaction & extraction (PBI-3.7)
export { ExtractionPrompt, type MemoryItem } from './compaction/ExtractionPrompt.js';
export { MemoryWriter } from './compaction/MemoryWriter.js';
export { MemoryExtractor, type IExtractionLLM, type ExtractionConfig } from './compaction/MemoryExtractor.js';

// Configuration (PBI-3.9)
export type { MemoryConfig } from './config/MemoryConfig.js';
export { DEFAULT_MEMORY_CONFIG, resolveMemoryConfig, validateMemoryConfig } from './config/MemoryConfig.js';
