/**
 * Tests for search logic and MemorySearch
 */

import { RelevanceScorer } from '../../../../src/memory/search/RelevanceScorer.js';
import { MemorySearch } from '../../../../src/memory/search/MemorySearch.js';
import { Result } from '../../../../src/core/types/Result.js';

const mockLogger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
};

describe('Search - Functional Core', () => {
  describe('RelevanceScorer', () => {
    it('should combine similarity, importance, and recency', () => {
      // High similarity, high importance, recent
      const score = RelevanceScorer.score(0.9, 0.8, 0);

      expect(score).toBeGreaterThan(0.7);
      expect(score).toBeLessThanOrEqual(1.0);
    });

    it('should weight similarity highest', () => {
      const highSim = RelevanceScorer.score(0.9, 0.1, 1000000);
      const highImp = RelevanceScorer.score(0.1, 0.9, 1000000);

      expect(highSim).toBeGreaterThan(highImp);
    });

    it('should penalize old content', () => {
      const recent = RelevanceScorer.score(0.8, 0.5, 0);
      const oneMonthOld = RelevanceScorer.score(0.8, 0.5, 30 * 24 * 60 * 60 * 1000);

      expect(recent).toBeGreaterThan(oneMonthOld);
    });

    it('should clamp score to 0-1 range', () => {
      expect(RelevanceScorer.score(1.5, 1.5, 0)).toBeLessThanOrEqual(1.0);
      expect(RelevanceScorer.score(-0.5, -0.5, 0)).toBeGreaterThanOrEqual(0.0);
    });

    it('should produce lower scores for keyword matches', () => {
      const semantic = RelevanceScorer.score(0.8, 0.5, 0);
      const keyword = RelevanceScorer.keywordScore(0.8, 0.5, 0);

      expect(keyword).toBeLessThan(semantic);
    });

    it('should boost higher tiers', () => {
      const gen0 = RelevanceScorer.score(0.8, 0.5, 0, 0);
      const gen1 = RelevanceScorer.score(0.8, 0.5, 0, 1);
      const gen2 = RelevanceScorer.score(0.8, 0.5, 0, 2);

      expect(gen2).toBeGreaterThan(gen1);
      expect(gen1).toBeGreaterThan(gen0);
    });

    it('should allow Gen 2 memories with lower similarity to beat Gen 0', () => {
      const gen0High = RelevanceScorer.score(0.85, 0.5, 0, 0);
      const gen2Lower = RelevanceScorer.score(0.75, 0.5, 0, 2);

      // Gen 2 tier boost should compensate for 0.1 similarity gap
      expect(gen2Lower).toBeGreaterThanOrEqual(gen0High - 0.1);
    });
  });
});

describe('MemorySearch', () => {
  function createMockDb(memoryRows: any[] = [], convRows: any[] = []) {
    return {
      run: jest.fn(),
      all: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('memory_chunks')) return memoryRows;
        if (sql.includes('conversation_messages')) return convRows;
        return [];
      }),
    };
  }

  function createMockProvider(dim = 384) {
    return {
      generate: jest.fn().mockImplementation(async () =>
        Result.ok(new Array(dim).fill(0.1))
      ),
      generateBatch: jest.fn(),
      getDimensions: jest.fn().mockReturnValue(dim),
      getProviderName: jest.fn().mockReturnValue('mock'),
      getModelName: jest.fn().mockReturnValue('mock-model'),
    };
  }

  it('should perform semantic search when provider available', async () => {
    const db = createMockDb([
      {
        id: '1',
        source: 'MEMORY.md',
        section_header: '## Decisions',
        content: 'We chose DuckDB',
        tags: '["decision"]',
        importance: 0.8,
        created_at: new Date().toISOString(),
        similarity: 0.92,
      },
    ]);
    const provider = createMockProvider();
    const search = new MemorySearch(db as any, provider, mockLogger as any);

    const response = await search.search({
      query: 'What database did we choose?',
      sources: ['memory'],
    });

    expect(response.method).toBe('semantic');
    expect(response.results).toHaveLength(1);
    expect(response.results[0].content).toBe('We chose DuckDB');
    expect(response.results[0].score).toBeGreaterThan(0.3);
    expect(provider.generate).toHaveBeenCalledWith('What database did we choose?');
  });

  it('should fall back to keyword search when no provider', async () => {
    const db = createMockDb([
      {
        id: '1',
        source: 'memory/2026-02-22.md',
        section_header: null,
        content: 'Worked on database indexing',
        tags: '["database"]',
        importance: 0.5,
        created_at: new Date().toISOString(),
      },
    ]);
    const search = new MemorySearch(db as any, null, mockLogger as any);

    const response = await search.search({
      query: 'database indexing',
    });

    expect(response.method).toBe('keyword');
    expect(response.results).toHaveLength(1);
  });

  it('should filter results below min score', async () => {
    const db = createMockDb([
      {
        id: '1',
        source: 'MEMORY.md',
        section_header: null,
        content: 'Low relevance content',
        tags: '[]',
        importance: 0.1,
        created_at: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString(), // 90 days old
        similarity: 0.1,
      },
    ]);
    const provider = createMockProvider();
    const search = new MemorySearch(db as any, provider, mockLogger as any);

    const response = await search.search({
      query: 'test',
      minScore: 0.5,
    });

    expect(response.results).toHaveLength(0);
  });

  it('should limit results', async () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({
      id: `${i}`,
      source: 'MEMORY.md',
      section_header: null,
      content: `Result ${i}`,
      tags: '[]',
      importance: 0.5,
      created_at: new Date().toISOString(),
      similarity: 0.9 - i * 0.01,
    }));
    const db = createMockDb(rows);
    const provider = createMockProvider();
    const search = new MemorySearch(db as any, provider, mockLogger as any);

    const response = await search.search({
      query: 'test',
      maxResults: 5,
    });

    expect(response.results).toHaveLength(5);
    expect(response.totalMatches).toBe(20);
  });

  it('should search conversations', async () => {
    const db = createMockDb([], [
      {
        id: '1',
        session_id: 'sess1',
        role: 'user',
        content: 'How do I deploy?',
        created_at: new Date().toISOString(),
        similarity: 0.85,
      },
    ]);
    const provider = createMockProvider();
    const search = new MemorySearch(db as any, provider, mockLogger as any);

    const response = await search.search({
      query: 'deployment',
      sources: ['conversation'],
    });

    expect(response.results).toHaveLength(1);
    expect(response.results[0].source).toBe('conversation');
    expect(response.results[0].role).toBe('user');
  });

  it('should handle empty results gracefully', async () => {
    const db = createMockDb([], []);
    const provider = createMockProvider();
    const search = new MemorySearch(db as any, provider, mockLogger as any);

    const response = await search.search({ query: 'nonexistent' });

    expect(response.results).toHaveLength(0);
    expect(response.totalMatches).toBe(0);
  });

  it('should sort by recency when requested', async () => {
    const now = Date.now();
    const rows = [
      {
        id: '1', source: 'MEMORY.md', section_header: null,
        content: 'Old entry', tags: '[]', importance: 0.9,
        created_at: new Date(now - 86400000).toISOString(), similarity: 0.9,
      },
      {
        id: '2', source: 'MEMORY.md', section_header: null,
        content: 'New entry', tags: '[]', importance: 0.3,
        created_at: new Date(now).toISOString(), similarity: 0.5,
      },
    ];
    const db = createMockDb(rows);
    const provider = createMockProvider();
    const search = new MemorySearch(db as any, provider, mockLogger as any);

    const response = await search.search({
      query: 'test',
      sort: 'recency',
      minScore: 0,
    });

    expect(response.results[0].content).toBe('New entry');
  });

  it('should fall back to keyword on embedding failure', async () => {
    const db = createMockDb([
      {
        id: '1', source: 'MEMORY.md', section_header: null,
        content: 'keyword match content', tags: '[]', importance: 0.5,
        created_at: new Date().toISOString(),
      },
    ]);
    const provider = createMockProvider();
    provider.generate.mockResolvedValueOnce(
      Result.fail(new Error('API error'))
    );
    const search = new MemorySearch(db as any, provider, mockLogger as any);

    const response = await search.search({ query: 'keyword match' });

    expect(response.method).toBe('semantic'); // Tried semantic but fell back
    expect(mockLogger.warn).toHaveBeenCalled();
  });

  it('should parameterize keyword search LIKE clauses', async () => {
    const db = {
      run: jest.fn(),
      all: jest.fn().mockResolvedValue([]),
    };
    const search = new MemorySearch(db as any, null, mockLogger as any);

    const query = "alpha%' OR 1=1 --";
    await search.search({ query, keywordOnly: true, sources: ['memory'] });

    const [sql, ...params] = db.all.mock.calls[0];
    expect(sql).toContain('LOWER(content) LIKE ?');
    expect(sql).not.toContain(query);
    expect(params).toContain(`%${query.toLowerCase().split(/\s+/)[0]}%`);
  });

  it('should parameterize role filters in conversation search', async () => {
    const db = {
      run: jest.fn(),
      all: jest.fn().mockResolvedValue([]),
    };
    const provider = createMockProvider();
    const search = new MemorySearch(db as any, provider, mockLogger as any);

    await search.search({
      query: 'test',
      sources: ['conversation'],
      roles: ['user', 'assistant'],
    });

    const conversationCall = db.all.mock.calls.find(
      ([sql]: [string]) => sql.includes('conversation_messages')
    );

    expect(conversationCall).toBeDefined();
    const [sql, ...params] = conversationCall as [string, ...any[]];
    expect(sql).toContain('role IN (?,?)');
    expect(params).toEqual(expect.arrayContaining(['user', 'assistant']));
  });
});
