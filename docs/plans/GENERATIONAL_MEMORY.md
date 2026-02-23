# Generational Memory System

**Status:** Proposal  
**Date:** 2026-02-23  
**Inspired by:** Generational Garbage Collection (JVM G1/ZGC, .NET GC)

---

## Problem: Memory Stagnation

Current memory system indexes chunks with a static `importance` score at creation time.
Over months:
- Database fills with ephemeral noise (one-off questions, debugging sessions)
- Truly important facts (architecture decisions, user preferences) drown in volume
- No way to distinguish "mentioned once 6 months ago" from "referenced every week"
- Search quality degrades as corpus grows

## Solution: Three-Tier Generational Memory

### Tiers

| Tier | Analogy | Contents | Retention | Cleanup |
|------|---------|----------|-----------|---------|
| **Short-term** (Gen 0) | Young generation / Nursery | Raw conversation chunks, recent context | 7-30 days | Frequent (daily) |
| **Medium-term** (Gen 1) | Old generation / Tenured | Facts referenced multiple times, extracted decisions | 90-365 days | Periodic (weekly) |
| **Long-term** (Gen 2) | Permanent generation / Roots | Core preferences, identity, key decisions | Indefinite | Rare (manual/quarterly) |

### Lifecycle

```
Conversation → [index] → SHORT-TERM (Gen 0)
                              │
                    ┌─────────┴──────────┐
                    │  accessed N times   │  no access for X days
                    │  OR explicitly      │
                    │  promoted           │
                    ▼                     ▼
              MEDIUM-TERM (Gen 1)    [garbage collected]
                    │
          ┌─────────┴──────────┐
          │  sustained access   │  no access for Y days
          │  OR high importance │
          │  OR user pinned     │
          ▼                     ▼
      LONG-TERM (Gen 2)    [demoted → Gen 0]
          │                 OR [garbage collected]
          │
     [rarely collected]
     [only manual/quarterly review]
```

### Schema Changes

```sql
ALTER TABLE memory_chunks ADD COLUMN tier INTEGER DEFAULT 0;
  -- 0 = short-term, 1 = medium-term, 2 = long-term

ALTER TABLE memory_chunks ADD COLUMN access_count INTEGER DEFAULT 0;
  -- Incremented each time chunk appears in search results

ALTER TABLE memory_chunks ADD COLUMN last_accessed_at TIMESTAMP;
  -- Updated when chunk is returned in search results

ALTER TABLE memory_chunks ADD COLUMN promoted_at TIMESTAMP;
  -- When chunk was last promoted to a higher tier

ALTER TABLE memory_chunks ADD COLUMN promotion_reason VARCHAR;
  -- 'access_threshold' | 'explicit' | 'importance' | 'compaction_extract'

-- Index for GC queries
CREATE INDEX idx_chunks_tier ON memory_chunks(tier);
CREATE INDEX idx_chunks_last_accessed ON memory_chunks(last_accessed_at);
CREATE INDEX idx_chunks_access_count ON memory_chunks(access_count);
```

### Promotion Rules (Write Barrier)

**Gen 0 → Gen 1 (Short → Medium):**
- `access_count >= 3` within 7 days (frequently accessed = important)
- OR `importance >= 0.8` at creation (high-value content auto-promoted)
- OR explicitly promoted via user command ("remember this")
- OR extracted during compaction (MemoryExtractor output)

**Gen 1 → Gen 2 (Medium → Long):**
- `access_count >= 10` lifetime (sustained importance)
- OR `access_count >= 3` within last 30 days AND `importance >= 0.6`
- OR user-pinned (explicit "this is permanent")
- OR in MEMORY.md (user-curated long-term memory = always Gen 2)

### Garbage Collection

**Minor GC (daily, fast — like young gen collection):**
- Target: Gen 0 only
- Remove chunks where:
  - `age > 30 days` AND `access_count == 0`
  - `age > 14 days` AND `access_count == 0` AND `importance < 0.3`
- Expected: ~80% of Gen 0 chunks are garbage (most conversations are ephemeral)
- Fast because Gen 0 is small and short-lived

**Major GC (weekly, thorough — like old gen collection):**
- Target: Gen 1
- Demote to Gen 0 (for next minor GC) where:
  - `last_accessed_at` is null OR `> 90 days ago`
  - AND `access_count < 5`
  - AND NOT user-pinned
- Remove from Gen 1 where:
  - `last_accessed_at > 180 days ago` AND `access_count < 3`
- Compact: merge related chunks that are frequently co-accessed

**Full GC (quarterly, manual trigger — like full GC):**
- Target: Gen 2
- Review long-term memories for relevance
- Agent-assisted: "Are these still relevant?" prompt
- User approval required for deletion
- Archive (don't delete) to `memory/archive/`

### Access Tracking

When `search_memory` returns results, for each result chunk:
```typescript
UPDATE memory_chunks 
SET access_count = access_count + 1,
    last_accessed_at = CURRENT_TIMESTAMP
WHERE id = ?;
```

This is cheap (single UPDATE per result) and provides the signal needed for promotion/GC decisions.

### Search Tier Boosting

Search relevance scoring should factor in tier:
```
final_score = similarity * 0.6 + importance * 0.2 + tier_boost * 0.2

where tier_boost:
  Gen 2 (long-term): 1.0
  Gen 1 (medium-term): 0.6
  Gen 0 (short-term): 0.3
```

This ensures long-term memories surface even if their embedding similarity is slightly lower — they've proven their worth through repeated access.

### Configuration

```typescript
interface GenerationalMemoryConfig {
  tiers: {
    shortTerm: {
      maxAgeDays: number;        // default: 30
      promotionThreshold: number; // default: 3 accesses
      promotionWindowDays: number; // default: 7
    };
    mediumTerm: {
      maxInactiveDays: number;   // default: 90
      promotionThreshold: number; // default: 10 lifetime accesses
      demotionThreshold: number; // default: 180 days inactive
    };
    longTerm: {
      reviewIntervalDays: number; // default: 90
      requireUserApproval: boolean; // default: true
    };
  };
  gc: {
    minorIntervalHours: number;  // default: 24
    majorIntervalDays: number;   // default: 7
    fullIntervalDays: number;    // default: 90
  };
}
```

### Implementation Plan

1. **Schema migration** — Add tier, access_count, last_accessed_at columns
2. **Access tracking** — Update SearchMemoryTool to track accesses
3. **Promotion engine** — Background job checking promotion criteria
4. **Minor GC** — Cron job for daily Gen 0 cleanup
5. **Major GC** — Weekly Gen 1 review
6. **Search tier boosting** — Update RelevanceScorer
7. **CLI commands** — `memory gc`, `memory promote`, `memory stats --tiers`
8. **Full GC** — Quarterly review with agent assistance

### Relation to Existing Components

- **ImportanceScorer** — Still used for initial importance at indexing time (Gen 0 entry score)
- **MemoryExtractor** — Compaction extracts auto-promote to Gen 1 (they're already filtered for importance)
- **MemorySearch** — Gets tier-aware scoring + access tracking
- **SearchMemoryTool** — Transparently benefits from better relevance
- **ConversationIndexer** — All new chunks enter Gen 0

### Why Generational?

The key insight from GC theory: **most objects die young**. Similarly, most conversation chunks are ephemeral — questions answered, debugging sessions, one-off lookups. Only a small fraction represents lasting knowledge.

By separating tiers:
- Gen 0 cleanup is fast (most chunks, but short-lived)
- Gen 1 has fewer chunks but more durable value
- Gen 2 is small, curated, and almost never garbage collected
- Total memory stays bounded without losing important information

### Metrics

Track and expose:
- Chunks per tier (Gen 0/1/2 counts)
- Promotion rate (chunks/week promoted Gen 0→1, Gen 1→2)
- GC yield (chunks removed per minor/major GC)
- Search hit distribution (which tier serves results?)
- Average access_count per tier
