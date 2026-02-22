/**
 * Tests for memory indexing pure logic (Functional Core)
 */

import { ContentChunker } from '../../../../src/memory/indexing/ContentChunker.js';
import { TagExtractor } from '../../../../src/memory/indexing/TagExtractor.js';
import { ImportanceScorer } from '../../../../src/memory/indexing/ImportanceScorer.js';

describe('IndexingLogic - Functional Core', () => {
  describe('ContentChunker', () => {
    it('should return empty array for empty content', () => {
      expect(ContentChunker.chunk('')).toEqual([]);
      expect(ContentChunker.chunk('  ')).toEqual([]);
    });

    it('should return single chunk for short content without headers', () => {
      const text = 'This is a simple paragraph with enough characters to pass the minimum size filter easily.';
      const chunks = ContentChunker.chunk(text);

      expect(chunks).toHaveLength(1);
      expect(chunks[0].header).toBeNull();
      expect(chunks[0].content).toBe(text);
      expect(chunks[0].chunkIndex).toBe(0);
    });

    it('should split by h2 headers', () => {
      const text = `## First Section

Content of first section is long enough to pass min size.

## Second Section

Content of second section is also long enough to pass.`;

      const chunks = ContentChunker.chunk(text);

      expect(chunks).toHaveLength(2);
      expect(chunks[0].header).toBe('## First Section');
      expect(chunks[0].content).toContain('Content of first section');
      expect(chunks[1].header).toBe('## Second Section');
      expect(chunks[1].content).toContain('Content of second section');
    });

    it('should include header in chunk content for context', () => {
      const text = `## My Section

Some content that is definitely long enough to pass the minimum chunk size filter.`;

      const chunks = ContentChunker.chunk(text);

      expect(chunks[0].content).toContain('## My Section');
      expect(chunks[0].content).toContain('Some content');
    });

    it('should split long sections into paragraphs', () => {
      const longParagraph = 'A'.repeat(600);
      const text = `## Long Section

${longParagraph}

${longParagraph}`;

      const chunks = ContentChunker.chunk(text, { maxChunkSize: 800 });

      expect(chunks.length).toBeGreaterThan(1);
    });

    it('should filter out chunks below minimum size', () => {
      const text = `## Short

Hi

## Long Section

This section has enough content to pass the minimum chunk size threshold easily.`;

      const chunks = ContentChunker.chunk(text, { minChunkSize: 50 });

      // "Hi" section should be filtered out
      const headers = chunks.map(c => c.header);
      expect(headers).not.toContain('## Short');
      expect(headers).toContain('## Long Section');
    });

    it('should assign sequential chunk indices', () => {
      const text = `## A

Content A is long enough to be a valid chunk in the system.

## B

Content B is also long enough to be a valid chunk here.

## C

Content C rounds out our three chunks for testing.`;

      const chunks = ContentChunker.chunk(text);

      expect(chunks.map(c => c.chunkIndex)).toEqual([0, 1, 2]);
    });

    it('should handle content before first header', () => {
      const text = `Some preamble text that exists before any headers appear in the document.

## First Header

Content after the first header with enough text.`;

      const chunks = ContentChunker.chunk(text);

      expect(chunks.length).toBeGreaterThanOrEqual(2);
      expect(chunks[0].header).toBeNull();
      expect(chunks[0].content).toContain('preamble');
    });

    it('should handle h1 and h3 headers', () => {
      const text = `# Title

Title content is present here with enough characters.

### Subsection

Subsection content with plenty of text to pass the filter.`;

      const chunks = ContentChunker.chunk(text);

      expect(chunks.length).toBe(2);
      expect(chunks[0].header).toBe('# Title');
      expect(chunks[1].header).toBe('### Subsection');
    });

    it('should respect custom header levels', () => {
      const text = `# Title

Title content.

## Section

Section content is long enough to pass the minimum size filter.

### Subsection

Subsection content also long enough for the filter.`;

      // Only split on h1
      const chunks = ContentChunker.chunk(text, { splitOnHeaders: [1], minChunkSize: 20 });

      expect(chunks).toHaveLength(1);
      expect(chunks[0].header).toBe('# Title');
    });

    it('should calculate correct charCount', () => {
      const text = 'A paragraph that is definitely long enough for testing character counts in chunks.';
      const chunks = ContentChunker.chunk(text);

      expect(chunks[0].charCount).toBe(chunks[0].content.length);
    });
  });

  describe('TagExtractor', () => {
    it('should extract hashtags', () => {
      const result = TagExtractor.extract('This is #important and #todo');

      expect(result.hashTags).toContain('important');
      expect(result.hashTags).toContain('todo');
      expect(result.tags).toContain('important');
    });

    it('should extract keyword-based tags', () => {
      const result = TagExtractor.extract('We decided to use the new API endpoint');

      expect(result.keywordTags).toContain('decision');
      expect(result.keywordTags).toContain('api');
    });

    it('should deduplicate tags', () => {
      const result = TagExtractor.extract('#decision We decided on this');

      // Both hashtag "decision" and keyword "decision" match
      const decisionCount = result.tags.filter(t => t === 'decision').length;
      expect(decisionCount).toBe(1);
    });

    it('should handle text with no tags', () => {
      const result = TagExtractor.extract('Just some plain text here');

      expect(result.tags).toEqual([]);
      expect(result.hashTags).toEqual([]);
      expect(result.keywordTags).toEqual([]);
    });

    it('should be case-insensitive for keywords', () => {
      const result = TagExtractor.extract('This is CRITICAL and URGENT');

      expect(result.keywordTags).toContain('important');
    });

    it('should extract database-related tags', () => {
      const result = TagExtractor.extract('Updated the database schema migration');

      expect(result.keywordTags).toContain('database');
    });

    it('should extract auth tags', () => {
      const result = TagExtractor.extract('Fixed authentication with OAuth tokens');

      expect(result.keywordTags).toContain('auth');
    });

    it('should support custom keywords', () => {
      const custom = {
        custom_category: ['foobar', 'bazqux'],
      };
      const result = TagExtractor.extract('Testing foobar integration', custom);

      expect(result.keywordTags).toContain('custom_category');
    });

    it('should not match partial words', () => {
      // "api" should not match "capital"
      const result = TagExtractor.extract('The capital city is large');

      expect(result.keywordTags).not.toContain('api');
    });
  });

  describe('ImportanceScorer', () => {
    it('should return 0 for empty text', () => {
      expect(ImportanceScorer.score('').score).toBe(0);
      expect(ImportanceScorer.score('  ').score).toBe(0);
    });

    it('should give base score to plain text', () => {
      const result = ImportanceScorer.score('Just some regular text');

      expect(result.score).toBeGreaterThan(0);
      expect(result.score).toBeLessThanOrEqual(0.2); // base + maybe length
    });

    it('should score decisions highly', () => {
      const result = ImportanceScorer.score('We decided to use DuckDB for storage');

      expect(result.score).toBeGreaterThan(0.3);
      expect(result.factors.find(f => f.name === 'decision')?.matched).toBe(true);
    });

    it('should score critical items highly', () => {
      const result = ImportanceScorer.score('This is a critical security vulnerability');

      expect(result.score).toBeGreaterThan(0.25);
      expect(result.factors.find(f => f.name === 'critical')?.matched).toBe(true);
    });

    it('should give length bonus for detailed content', () => {
      const short = ImportanceScorer.score('Short text');
      const long = ImportanceScorer.score('A'.repeat(600));

      expect(long.score).toBeGreaterThan(short.score);
    });

    it('should accumulate multiple factors', () => {
      const result = ImportanceScorer.score(
        'We decided this is critical and must implement the new architecture immediately'
      );

      // Should match: decision + critical + technical
      const matchedFactors = result.factors.filter(f => f.matched);
      expect(matchedFactors.length).toBeGreaterThanOrEqual(2);
      expect(result.score).toBeGreaterThan(0.4);
    });

    it('should clamp score to 1.0 max', () => {
      // Try to trigger all patterns + long text
      const text = 'We decided this critical important urgent todo fixme need to ' +
        'implement architecture design meeting discussed call with prefer like ' +
        'A'.repeat(1000);

      const result = ImportanceScorer.score(text);

      expect(result.score).toBeLessThanOrEqual(1.0);
    });

    it('should batch score multiple texts', () => {
      const results = ImportanceScorer.scoreBatch([
        'Simple text',
        'Critical decision made here',
      ]);

      expect(results).toHaveLength(2);
      expect(results[1].score).toBeGreaterThan(results[0].score);
    });

    it('should return score between 0.0 and 1.0', () => {
      const texts = [
        '',
        'hello',
        'We decided to use this critical architecture',
        'A'.repeat(2000),
      ];

      for (const text of texts) {
        const result = ImportanceScorer.score(text);
        expect(result.score).toBeGreaterThanOrEqual(0.0);
        expect(result.score).toBeLessThanOrEqual(1.0);
      }
    });
  });
});
