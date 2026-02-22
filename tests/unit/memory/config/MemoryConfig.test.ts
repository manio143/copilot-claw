/**
 * Tests for MemoryConfig
 */

import {
  DEFAULT_MEMORY_CONFIG,
  resolveMemoryConfig,
  validateMemoryConfig,
} from '../../../../src/memory/config/MemoryConfig.js';

describe('MemoryConfig', () => {
  it('should have sensible defaults', () => {
    expect(DEFAULT_MEMORY_CONFIG.database.autoIndex).toBe(true);
    expect(DEFAULT_MEMORY_CONFIG.embeddings.provider).toBe('local');
    expect(DEFAULT_MEMORY_CONFIG.search.defaultMinScore).toBe(0.3);
  });

  it('should merge partial config with defaults', () => {
    const config = resolveMemoryConfig({
      embeddings: { provider: 'openai', apiKey: 'sk-test', batchSize: 10 },
    });

    expect(config.embeddings.provider).toBe('openai');
    expect(config.embeddings.apiKey).toBe('sk-test');
    expect(config.database.autoIndex).toBe(true); // from defaults
  });

  it('should return defaults when no partial provided', () => {
    const config = resolveMemoryConfig();
    expect(config).toEqual(DEFAULT_MEMORY_CONFIG);
  });

  it('should validate valid config', () => {
    const errors = validateMemoryConfig(DEFAULT_MEMORY_CONFIG);
    expect(errors).toHaveLength(0);
  });

  it('should catch invalid chunk sizes', () => {
    const config = { ...DEFAULT_MEMORY_CONFIG, indexing: { ...DEFAULT_MEMORY_CONFIG.indexing, maxChunkSize: 50, minChunkSize: 50 } };
    const errors = validateMemoryConfig(config);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some(e => e.includes('minChunkSize'))).toBe(true);
  });

  it('should catch invalid search config', () => {
    const config = { ...DEFAULT_MEMORY_CONFIG, search: { defaultMaxResults: 0, defaultMinScore: 2 } };
    const errors = validateMemoryConfig(config);
    expect(errors.length).toBe(2);
  });

  it('should warn about missing OpenAI key', () => {
    const config = { ...DEFAULT_MEMORY_CONFIG, embeddings: { ...DEFAULT_MEMORY_CONFIG.embeddings, provider: 'openai' as const } };
    const errors = validateMemoryConfig(config);
    expect(errors.some(e => e.includes('apiKey'))).toBe(true);
  });
});
