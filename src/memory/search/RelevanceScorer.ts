/**
 * RelevanceScorer - Combines similarity and importance scores
 * 
 * Pure function: deterministic, no I/O.
 */

export interface ScoringWeights {
  /** Weight for cosine similarity (default: 0.7) */
  similarity: number;
  /** Weight for importance (default: 0.2) */
  importance: number;
  /** Weight for recency (default: 0.1) */
  recency: number;
}

const DEFAULT_WEIGHTS: ScoringWeights = {
  similarity: 0.7,
  importance: 0.2,
  recency: 0.1,
};

export class RelevanceScorer {
  /**
   * Calculate combined relevance score
   */
  static score(
    similarity: number,
    importance: number,
    ageMs: number,
    weights: ScoringWeights = DEFAULT_WEIGHTS
  ): number {
    // Recency: exponential decay over 30 days
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const recency = Math.exp(-ageMs / thirtyDaysMs);

    const score =
      similarity * weights.similarity +
      importance * weights.importance +
      recency * weights.recency;

    return Math.min(1.0, Math.max(0.0, Math.round(score * 1000) / 1000));
  }

  /**
   * Score for keyword search (no similarity, use keyword match quality)
   */
  static keywordScore(
    matchQuality: number, // 0-1 based on match type
    importance: number,
    ageMs: number,
    weights: ScoringWeights = DEFAULT_WEIGHTS
  ): number {
    // Keyword matches get 80% of the similarity weight
    return RelevanceScorer.score(
      matchQuality * 0.8,
      importance,
      ageMs,
      weights
    );
  }
}
