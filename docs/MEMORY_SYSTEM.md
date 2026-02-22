# Memory System

OpenClaw-Lite includes a semantic memory system that automatically indexes your workspace memory files and conversation history, making them searchable by meaning — not just keywords.

## Architecture

```
Memory Files (MEMORY.md, memory/*.md)
         │
    ┌────▼────┐
    │ Chunker  │  Split into sections
    │ Tagger   │  Extract topics
    │ Scorer   │  Rate importance
    └────┬────┘
         │
    ┌────▼────────┐
    │ Embeddings   │  Generate vectors (local or OpenAI)
    └────┬────────┘
         │
    ┌────▼────┐
    │ DuckDB   │  Store chunks + vectors
    └────┬────┘
         │
    ┌────▼────────┐
    │ Search       │  Cosine similarity + keyword fallback
    └─────────────┘
```

## Quick Start

The memory system works out of the box with local embeddings (no API key needed).

### CLI Commands

```bash
# Rebuild the memory index
openclaw-lite memory reindex

# Search your memories
openclaw-lite memory search "what database did we choose"

# Search with filters
openclaw-lite memory search "deployment" --source conversation --limit 10

# Show database stats
openclaw-lite memory stats

# Show recent memories
openclaw-lite memory recent --days 14
```

### Agent Search Tool

The agent can search memories using the `search_memory` tool:

```
Agent: Let me check what we decided about the database...
[Tool: search_memory] query="database decision"
→ [85%] MEMORY.md ## Decisions - "Chose DuckDB for vector search support"
```

## Configuration

Add to your config file under `memory`:

```json
{
  "memory": {
    "database": {
      "autoIndex": true
    },
    "embeddings": {
      "provider": "local",
      "batchSize": 20
    },
    "indexing": {
      "watchFiles": true,
      "maxChunkSize": 2000,
      "minChunkSize": 50,
      "patterns": ["MEMORY.md", "memory/*.md"]
    },
    "search": {
      "defaultMaxResults": 10,
      "defaultMinScore": 0.3
    },
    "compaction": {
      "extractMemories": true,
      "maxMemories": 20
    }
  }
}
```

### Using OpenAI Embeddings

For higher quality search, use OpenAI's embedding model:

```json
{
  "memory": {
    "embeddings": {
      "provider": "openai",
      "model": "text-embedding-3-small",
      "apiKey": "${OPENAI_API_KEY}"
    }
  }
}
```

Or set the environment variable: `export OPENAI_API_KEY=sk-...`

## Memory File Conventions

- **MEMORY.md** — Long-term curated memories (decisions, preferences, key facts)
- **memory/YYYY-MM-DD.md** — Daily notes and raw logs
- Use markdown headers (`##`) to organize content — the chunker splits on them
- Use hashtags (`#decision`, `#preference`) for tagging

## How Search Works

1. **Semantic search**: Your query is embedded into a vector, then compared against stored chunk vectors using cosine similarity
2. **Keyword fallback**: If embeddings aren't available, falls back to ILIKE matching
3. **Scoring**: Results are ranked by `similarity × 0.7 + importance × 0.2 + recency × 0.1`
4. **Filtering**: Filter by source (memory/daily/conversation), date range, tags

## Memory Extraction

During conversation compaction (when the context window fills up), important facts are automatically extracted and saved to daily memory files. This preserves decisions, preferences, and action items that would otherwise be lost.

## Troubleshooting

| Issue | Solution |
|-------|----------|
| No search results | Run `openclaw-lite memory reindex` to rebuild the index |
| Slow search | Check database size with `memory stats`; consider reducing chunk count |
| Embedding failures | Check API key if using OpenAI; local embeddings need no config |
| Missing memories | Ensure files match indexing patterns (default: `MEMORY.md`, `memory/*.md`) |
