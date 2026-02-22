/**
 * Tests for SearchMemoryTool
 */

import { SearchMemoryTool } from '../../../../src/memory/tools/SearchMemoryTool.js';
import { MemorySearch } from '../../../../src/memory/search/MemorySearch.js';
import type { SearchResponse } from '../../../../src/memory/search/SearchOptions.js';

const mockLogger = {
  info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn(),
};

describe('SearchMemoryTool', () => {
  function createMockSearch(response: Partial<SearchResponse> = {}): MemorySearch {
    const defaultResponse: SearchResponse = {
      results: [],
      totalMatches: 0,
      method: 'semantic',
      durationMs: 10,
      ...response,
    };
    return {
      search: jest.fn().mockResolvedValue(defaultResponse),
    } as any;
  }

  it('should have correct tool metadata', () => {
    const tool = new SearchMemoryTool(createMockSearch());

    expect(tool.name).toBe('search_memory');
    expect(tool.description).toBeTruthy();
    expect(tool.schema.required).toContain('query');
  });

  it('should return formatted search results', async () => {
    const search = createMockSearch({
      results: [
        {
          id: '1',
          source: 'memory',
          sourceRef: 'MEMORY.md',
          header: '## Decisions',
          content: 'We chose DuckDB for storage',
          score: 0.85,
          similarity: 0.9,
          importance: 0.8,
          tags: ['decision', 'database'],
          createdAt: new Date('2026-02-22'),
        },
      ],
      totalMatches: 1,
      method: 'semantic',
      durationMs: 50,
    });
    const tool = new SearchMemoryTool(search);

    const result = await tool.execute({ query: 'What database?' });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.results).toHaveLength(1);
    expect(data.results[0].relevance).toBe('85%');
    expect(data.results[0].section).toBe('## Decisions');
    expect(data.results[0].tags).toContain('decision');
    expect(data.method).toBe('semantic');
  });

  it('should return helpful message for no results', async () => {
    const tool = new SearchMemoryTool(createMockSearch());

    const result = await tool.execute({ query: 'nonexistent' });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.message).toContain('No results');
  });

  it('should truncate long content', async () => {
    const search = createMockSearch({
      results: [{
        id: '1', source: 'memory', sourceRef: 'MEMORY.md',
        content: 'A'.repeat(1000),
        score: 0.8, createdAt: new Date(),
      }],
      totalMatches: 1, method: 'semantic', durationMs: 10,
    });
    const tool = new SearchMemoryTool(search);

    const result = await tool.execute({ query: 'test' });
    const data = result.getValue().getData() as any;

    expect(data.results[0].content.length).toBeLessThanOrEqual(503); // 500 + '...'
  });

  it('should reject empty query', async () => {
    const tool = new SearchMemoryTool(createMockSearch());

    const result = await tool.execute({ query: '' });

    expect(result.isSuccess()).toBe(true);
    expect(result.getValue().isError()).toBe(true);
  });

  it('should pass filters to search', async () => {
    const search = createMockSearch();
    const tool = new SearchMemoryTool(search);

    await tool.execute({
      query: 'test',
      sources: ['memory'],
      max_results: 3,
      tags: ['decision'],
    });

    expect((search.search as jest.Mock).mock.calls[0][0]).toMatchObject({
      query: 'test',
      sources: ['memory'],
      maxResults: 3,
      tags: ['decision'],
    });
  });

  it('should handle search errors gracefully', async () => {
    const search = {
      search: jest.fn().mockRejectedValue(new Error('DB connection failed')),
    } as any;
    const tool = new SearchMemoryTool(search);

    const result = await tool.execute({ query: 'test' });

    expect(result.isSuccess()).toBe(true);
    expect(result.getValue().isError()).toBe(true);
    expect(result.getValue().getError().message).toContain('DB connection failed');
  });
});
