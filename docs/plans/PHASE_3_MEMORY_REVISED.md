# Phase 3: Memory & Search - Detailed Plan (REVISED)

**Phase:** 3 of 6  
**Duration:** 3-4 weeks  
**Goal:** Implement semantic memory and search capabilities  
**Date Created:** 2026-02-20  
**Last Revised:** 2026-02-22

---

## Revision Notes

**2026-02-22:** Phase 3 split into two sequential tracks:
- **Phase 3A (this doc):** Memory & Search (PBI-3.1 through 3.10)
- **Phase 3B:** Agent Communication (`PHASE_3_AGENT_COMMUNICATION.md`, PBI-3B.1 through 3B.5)
  - Covers: Message Broker, Mid-Execution Steering, Agent State Introspection, Progress Reporting, Shared State & Coordination

**2026-02-20:** Original revision:
1. **Phase handoff checklist** for clear completion criteria
2. **Integration points** clarified with Phase 1 and Phase 2 dependencies
3. **Cross-phase integration testing** requirements

---

## Overview

This phase implements a dual-storage memory system:
1. **Human-readable memory files** (MEMORY.md, memory/*.md) - version controlled, portable
2. **DuckDB semantic index** - fast embeddings-based search

**Architecture:**
```
Memory Files (Human) ←→ DuckDB Index (Search) ←→ Agent Search Tool
     ↓                        ↓                         ↓
MEMORY.md              Embeddings              "What did we decide?"
memory/*.md            Full-text search         → Relevant results
```

**Key Technologies:**
- DuckDB (embedded database)
- OpenAI embeddings (ada-002) with local fallback (Xenova/transformers)
- File watching (chokidar)
- Copilot SDK infinite sessions integration

---

## Integration with Previous Phases

**From Phase 0 (MVP):**
- Configuration system (extended with memory-specific config)
- Event bus (for memory-related events)
- Tool integration framework (memory search exposed as tools)

**From Phase 1 (Core Architecture):**
- **PlatformPaths abstraction** - Used for database path resolution (Linux/Windows)
- **Event bus** - Memory indexing events, search events
- **Plugin architecture** - Memory system as integrated component

**From Phase 2 (Sub-Agents):**
- **SessionManager** - Hooks for compaction events
- **Context compaction** - Triggers memory extraction
- **Sub-agent sessions** - Memory extraction uses sub-agent capabilities

> **Note:** Memory extraction (PBI-3.7) depends on Phase 2's sub-agent spawning and context compaction events.

---

## Success Criteria

- ✅ Agent can search previous conversations semantically
- ✅ Memory files automatically indexed on change
- ✅ Search results are relevant (>70% user satisfaction in testing)
- ✅ Works with local embeddings (no API required)
- ✅ Cross-platform (Windows + Linux)
- ✅ Integrates with SDK compaction events
- ✅ CLI commands for manual memory management

---

## Product Backlog Items (PBIs)

### PBI-3.1: DuckDB Foundation
**Priority:** Critical  
**Estimate:** 3 days  
**Dependencies:** None (Phase 1 PlatformPaths)

**Description:**
Set up DuckDB integration with schema, connection management, and platform-specific paths.

**Acceptance Criteria:**
- Database initializes on first run
- Schema created correctly (memory_chunks, conversation_messages)
- Indexes created for fast queries
- Cross-platform path resolution (Linux/Windows) using Phase 1's PlatformPaths
- Connection pooling/management
- Error handling and recovery

**Tasks:**
- [ ] **Task 3.1.1:** Create `src/memory/database/DuckDBConnection.ts`
  - Implement connection class with singleton pattern
  - Handle database initialization
  - **Platform-specific path resolution using PlatformPaths from Phase 1**
  - Connection lifecycle management (open/close)
  - Error handling and logging

- [ ] **Task 3.1.2:** Create `src/memory/database/schema.sql`
  - Define `memory_chunks` table (text, embedding, timestamp, source, metadata)
  - Define `conversation_messages` table (session_id, role, content, embedding)
  - Create indexes (source, timestamp, session_id)
  - Add full-text search indexes (optional, FTS extension)

- [ ] **Task 3.1.3:** Implement `src/memory/database/SchemaManager.ts`
  - Initialize schema on first run
  - Schema version tracking
  - Migration support for future schema changes
  - Verify schema integrity on startup

- [ ] **Task 3.1.4:** Create `src/memory/database/DatabasePath.ts`
  - Platform-specific database path resolution
  - `~/.local/share/openclaw-lite/memory.duckdb` (Linux)
  - `%LOCALAPPDATA%\openclaw-lite\memory.duckdb` (Windows)
  - **Use PlatformPaths.getDataDir() from Phase 1**
  - Ensure parent directories exist
  - Validate write permissions

- [ ] **Task 3.1.5:** Write unit tests for DuckDB foundation
  - Connection open/close
  - Schema initialization
  - Path resolution (mock platform detection)
  - Error scenarios (permission denied, corrupt database)

---

### PBI-3.2: Embedding Service
**Priority:** Critical  
**Estimate:** 4 days  
**Dependencies:** PBI-3.1

**Description:**
Implement embedding generation with OpenAI API and local fallback using Xenova transformers.

**Acceptance Criteria:**
- Generate embeddings via OpenAI (text-embedding-ada-002)
- Fallback to local model (Xenova/all-MiniLM-L6-v2) when API unavailable
- Batch processing support (multiple texts at once)
- Caching layer to avoid regenerating embeddings
- Configurable provider selection
- Cost tracking for API calls

**Tasks:**
- [ ] **Task 3.2.1:** Create `src/memory/embeddings/EmbeddingProvider.ts` interface
  - Define provider interface (generate, generateBatch)
  - Configuration options (model, dimensions, apiKey)
  - Error handling contract

- [ ] **Task 3.2.2:** Implement `src/memory/embeddings/OpenAIProvider.ts`
  - OpenAI API integration (text-embedding-ada-002)
  - Batch processing (up to 100 texts per request)
  - Rate limiting and retry logic
  - API key from environment variable
  - Cost estimation and logging

- [ ] **Task 3.2.3:** Implement `src/memory/embeddings/LocalProvider.ts`
  - Xenova transformers integration
  - Model download and caching
  - Batch processing (optimized for local compute)
  - Memory-efficient inference
  - Progress reporting for initial model download

- [ ] **Task 3.2.4:** Create `src/memory/embeddings/EmbeddingService.ts`
  - Provider selection logic (OpenAI primary, local fallback)
  - Automatic fallback on API failure
  - Caching layer (text hash → embedding)
  - Cache persistence (file-based LRU cache)
  - Statistics tracking (API calls, cache hits, cost)

- [ ] **Task 3.2.5:** Create configuration schema in config
  - `embeddings.provider` (openai, local, auto)
  - `embeddings.openai.model` (text-embedding-ada-002)
  - `embeddings.openai.apiKey` (env var reference)
  - `embeddings.local.model` (Xenova/all-MiniLM-L6-v2)
  - `embeddings.cache.enabled` (default: true)
  - **Extend Phase 0's configuration system**

- [ ] **Task 3.2.6:** Write comprehensive tests
  - OpenAI provider (mock API responses)
  - Local provider (actual inference)
  - Fallback logic (API failure → local)
  - Caching behavior
  - Batch processing

---

### PBI-3.3: Memory File Indexing
**Priority:** Critical  
**Estimate:** 5 days  
**Dependencies:** PBI-3.1, PBI-3.2

**Description:**
Implement indexing of memory files (MEMORY.md, memory/*.md) into DuckDB with embeddings.

**Acceptance Criteria:**
- Index MEMORY.md and daily memory files
- Chunk content intelligently (by markdown sections)
- Generate embeddings for each chunk
- Store in DuckDB with metadata
- Extract tags and importance scores
- Incremental indexing (only changed files)
- Reindex command for full refresh

**Tasks:**
- [ ] **Task 3.3.1:** Create `src/memory/indexing/ContentChunker.ts`
  - Split markdown by headers (## sections)
  - Handle nested headers appropriately
  - Split long sections into paragraphs if >1000 chars
  - Preserve context (include header in chunk text)
  - Minimum chunk size filter (skip <50 chars)

- [ ] **Task 3.3.2:** Create `src/memory/indexing/TagExtractor.ts`
  - Keyword-based tag extraction (api, authentication, bug, etc.)
  - Hashtag extraction (#important, #todo)
  - Configurable keyword dictionary
  - Case-insensitive matching

- [ ] **Task 3.3.3:** Create `src/memory/indexing/ImportanceScorer.ts`
  - Score chunks based on patterns
  - High priority: decided, critical, important, urgent
  - User preferences: prefer, like, dislike
  - Technical decisions: using, implementing, chose
  - Length bonus (longer = more detailed)
  - Return score 0.0-1.0

- [ ] **Task 3.3.4:** Implement `src/memory/indexing/MemoryIndexer.ts`
  - Main indexing orchestrator
  - Read memory file → chunk → extract tags → score → embed → store
  - Batch embedding generation for efficiency
  - Transaction support (rollback on error)
  - Progress reporting for large files
  - Deduplication logic (avoid reindexing unchanged chunks)

- [ ] **Task 3.3.5:** Implement `src/memory/indexing/FileWatcher.ts`
  - Watch MEMORY.md and memory/*.md for changes (chokidar)
  - Debounce rapid changes (1 second stability threshold)
  - Trigger incremental reindex on file change
  - Handle file deletions (remove from index)
  - Graceful error handling (continue watching on index failure)

- [ ] **Task 3.3.6:** Create `src/memory/indexing/IndexManager.ts`
  - High-level API: indexFile, indexAll, reindexAll
  - Track last indexed timestamp per file
  - Skip unchanged files (compare mtime)
  - Clear and rebuild index functionality
  - Statistics (files indexed, chunks created, embeddings generated)

- [ ] **Task 3.3.7:** Write integration tests
  - Index single file
  - Index multiple files
  - Incremental indexing (file change detection)
  - File watcher behavior
  - Chunking various markdown formats
  - Tag and importance extraction accuracy

---

### PBI-3.4: Conversation Indexing
**Priority:** High  
**Estimate:** 4 days  
**Dependencies:** PBI-3.1, PBI-3.2, Phase 2 SessionManager

**Description:**
Implement automatic indexing of conversation history with embeddings.

**Integration Point:** Hooks into Phase 2's SessionManager for conversation events.

**Acceptance Criteria:**
- Index user and assistant messages
- Generate embeddings for searchability
- Buffer messages (batch indexing every 10 messages or 5 minutes)
- Associate with session ID
- Timestamp and role tracking
- Flush buffer on session end or compaction
- **Integrates with Phase 2's session lifecycle events**

**Tasks:**
- [ ] **Task 3.4.1:** Create `src/memory/conversation/ConversationMessage.ts` types
  - Define ConversationMessage interface
  - Role enum (user, assistant, system)
  - Metadata structure (tool calls, context info)
  - Timestamp handling

- [ ] **Task 3.4.2:** Implement `src/memory/conversation/ConversationBuffer.ts`
  - Buffer messages in memory
  - Trigger flush at configurable threshold (default: 10 messages)
  - Time-based flush (default: 5 minutes since last flush)
  - Manual flush method
  - Thread-safe buffering

- [ ] **Task 3.4.3:** Implement `src/memory/conversation/ConversationIndexer.ts`
  - Index conversation messages into DuckDB
  - Batch embedding generation
  - Associate with session ID
  - Store metadata (model used, token count, etc.)
  - Deduplication by message content + timestamp

- [ ] **Task 3.4.4:** Create `src/memory/conversation/SessionIntegration.ts`
  - **Hook into Phase 2's SessionManager events**
  - Listen to user.message and assistant.message
  - Add messages to buffer
  - Flush on session.idle
  - Flush on session end or compaction

- [ ] **Task 3.4.5:** Handle SDK compaction events
  - Listen to session.compaction_start (from Phase 2)
  - Flush conversation buffer before compaction
  - Ensure all messages indexed before history is compacted
  - Log compaction stats (messages indexed)

- [ ] **Task 3.4.6:** Write tests
  - Message buffering and flushing
  - Batch indexing
  - Session event integration (mock Phase 2 events)
  - Compaction hook behavior
  - Concurrent message handling

---

### PBI-3.5: Semantic Search Implementation
**Priority:** Critical  
**Estimate:** 5 days  
**Dependencies:** PBI-3.1, PBI-3.2, PBI-3.3, PBI-3.4

**Description:**
Implement semantic search over memory and conversation history using embeddings.

**Acceptance Criteria:**
- Semantic search using cosine similarity
- Keyword/full-text search fallback
- Source filtering (memory, daily, conversation)
- Date range filtering
- Tag filtering
- Configurable result count and minimum score
- Combined relevance scoring (similarity + importance)

**Tasks:**
- [ ] **Task 3.5.1:** Create `src/memory/search/SearchOptions.ts` types
  - Define SearchOptions interface
  - Source filters (memory, daily, conversation)
  - Date range (from/to)
  - Tag filters
  - Max results, min score
  - Sort options (relevance, recency, importance)

- [ ] **Task 3.5.2:** Implement `src/memory/search/MemorySearch.ts`
  - Main search orchestrator
  - Generate query embedding
  - Build DuckDB query with filters
  - Calculate cosine similarity using DuckDB's vector functions
  - Combined scoring: `similarity * 0.7 + importance * 0.3`
  - Return ranked results

- [ ] **Task 3.5.3:** Implement semantic search for memory
  - Query memory_chunks table
  - Vector similarity search (array_cosine_similarity)
  - Apply filters (source, date, tags)
  - Order by combined score
  - Limit results

- [ ] **Task 3.5.4:** Implement semantic search for conversations
  - Query conversation_messages table
  - Session ID filtering
  - Role filtering (user only, assistant only, or both)
  - Date range filtering
  - Return with context (surrounding messages)

- [ ] **Task 3.5.5:** Implement keyword/full-text search
  - Fallback when embeddings unavailable
  - ILIKE queries for keyword matching
  - Optional: DuckDB FTS extension integration
  - Combine with tag filtering
  - Lower relevance scores than semantic

- [ ] **Task 3.5.6:** Implement hybrid search
  - Combine semantic and keyword results
  - Deduplicate overlapping results
  - Re-rank combined results
  - Boost for matches in multiple search types

- [ ] **Task 3.5.7:** Create `src/memory/search/SearchResultFormatter.ts`
  - Format results for agent consumption
  - Truncate long text (preview)
  - Highlight matched keywords
  - Include metadata (source, date, relevance)
  - JSON and markdown output formats

- [ ] **Task 3.5.8:** Write comprehensive search tests
  - Semantic search accuracy
  - Filter combinations
  - Edge cases (empty results, no embeddings)
  - Performance (search on large dataset)
  - Relevance ranking

---

### PBI-3.6: Agent Search Tool
**Priority:** Critical  
**Estimate:** 3 days  
**Dependencies:** PBI-3.5, Phase 0 Tool Framework

**Description:**
Expose memory search as a tool available to the agent via Copilot SDK.

**Integration Point:** Uses Phase 0's tool registration framework.

**Acceptance Criteria:**
- Tool definition following SDK conventions
- Natural language query parameter
- Optional filters (sources, dates, max results)
- Formatted results for agent context
- Error handling and user-friendly messages
- Usage examples in documentation
- **Registered in Phase 0's ToolRegistry**

**Tasks:**
- [ ] **Task 3.6.1:** Create `src/memory/tools/SearchMemoryTool.ts`
  - Define tool using Copilot SDK defineTool
  - Parameter schema (query, sources, maxResults, dateFrom, dateTo)
  - Tool description optimized for LLM understanding
  - Handler implementation calling MemorySearch

- [ ] **Task 3.6.2:** Format search results for agent
  - Truncate long text to 500 chars
  - Include source file and date
  - Show relevance percentage
  - Group by source type
  - Limit total token usage in response

- [ ] **Task 3.6.3:** Implement error handling
  - Database connection errors
  - Embedding generation failures
  - Empty result handling
  - Invalid query parameters
  - Return helpful error messages to agent

- [ ] **Task 3.6.4:** Create `src/memory/tools/SearchConversationsTool.ts`
  - Separate tool for conversation-specific search
  - Session ID parameter (search within specific session)
  - Return with surrounding context (messages before/after)
  - Link to original conversation location

- [ ] **Task 3.6.5:** Register tools in session creation
  - **Add to default tool list in SessionManager (Phase 0)**
  - Conditional registration (only if memory indexing enabled)
  - Pass MemorySearch instance to tool factories
  - Include in tool usage statistics

- [ ] **Task 3.6.6:** Write tool usage examples
  - Example queries for documentation
  - Best practices for effective search
  - Filter usage examples
  - Integration with agent workflows

- [ ] **Task 3.6.7:** Test tool integration
  - Mock agent queries
  - Verify result formatting
  - Test with actual Copilot session
  - Performance (tool call latency)
  - Token usage measurement

---

### PBI-3.7: Memory Extraction on Compaction
**Priority:** High  
**Estimate:** 4 days  
**Dependencies:** PBI-3.2, PBI-3.4, Phase 2 Sub-Agent System

**Description:**
Integrate with Copilot SDK's infinite sessions to extract important memories before compaction.

**Critical Integration:** Depends on Phase 2's sub-agent spawning capability for memory extraction.

**Acceptance Criteria:**
- Listen to session.compaction_start event (from Phase 2)
- Extract important facts/decisions from conversation
- **Use Phase 2's sub-agent spawning to analyze conversation**
- Write to daily memory files (memory/YYYY-MM-DD.md)
- Preserve user preferences and decisions
- Avoid duplicating information already in MEMORY.md

**Tasks:**
- [ ] **Task 3.7.1:** Create `src/memory/compaction/MemoryExtractor.ts`
  - Listen to session.compaction_start event (Phase 2)
  - Get recent conversation history (last 50 messages)
  - Format for analysis
  - **Spawn sub-agent (Phase 2) to extract important facts**
  - Parse extracted memories

- [ ] **Task 3.7.2:** Design extraction prompt
  - Identify key decisions made
  - Extract user preferences revealed
  - Find important facts learned
  - Detect action items/TODOs
  - Skip small talk and temporary context
  - Output as structured bullets

- [ ] **Task 3.7.3:** Implement `src/memory/compaction/MemoryWriter.ts`
  - Write extracted memories to daily file
  - Create memory/ directory if not exists
  - Append to memory/YYYY-MM-DD.md
  - Include timestamp and "extracted during compaction" label
  - Avoid duplicates (check existing content)

- [ ] **Task 3.7.4:** Create `src/memory/compaction/CompactionIntegration.ts`
  - Hook into SessionManager (Phase 2)
  - Register compaction listeners for all sessions
  - Coordinate memory extraction flow
  - Log compaction events and stats
  - Handle errors gracefully (don't block compaction)

- [ ] **Task 3.7.5:** Implement deduplication logic
  - Load existing daily file content
  - Check if extracted memory already present (fuzzy match)
  - Skip if similar entry exists
  - Merge if partial overlap

- [ ] **Task 3.7.6:** Add configuration options
  - Enable/disable memory extraction
  - Minimum importance threshold
  - Extraction model (cheaper model for cost savings)
  - Max memories to extract per compaction
  - Daily file path customization
  - **Extend Phase 0's configuration system**

- [ ] **Task 3.7.7:** Test extraction quality
  - Manual review of extracted memories
  - Precision (all extracted are relevant)
  - Recall (important things not missed)
  - Deduplication effectiveness
  - Performance impact on compaction time
  - **Integration test with Phase 2's sub-agent system**

---

### PBI-3.8: CLI Memory Management
**Priority:** Medium  
**Estimate:** 3 days  
**Dependencies:** PBI-3.3, PBI-3.5

**Description:**
Provide CLI commands for users to manage memory index and search manually.

**Integration Point:** Extends Phase 0's CLI framework.

**Acceptance Criteria:**
- `openclaw-lite memory reindex` - rebuild full index
- `openclaw-lite memory search <query>` - search from CLI
- `openclaw-lite memory stats` - show database statistics
- `openclaw-lite memory recent` - show recent memories
- Help text and examples
- Pretty formatted output
- **Uses Phase 0's CLI command registration system**

**Tasks:**
- [ ] **Task 3.8.1:** Create `src/cli/commands/MemoryCommand.ts`
  - Command structure using CLI framework (Phase 0)
  - Subcommand routing (reindex, search, stats, recent)
  - Common options (--help, --verbose)
  - Error handling and user feedback

- [ ] **Task 3.8.2:** Implement `reindex` subcommand
  - Clear existing index option (--clear)
  - Verbose progress output
  - Show stats (files processed, chunks created, time taken)
  - Confirm prompt for destructive operations

- [ ] **Task 3.8.3:** Implement `search` subcommand
  - Query parameter (required)
  - Optional filters (--source, --from, --to, --tags)
  - Max results option (--limit)
  - Formatted output (table or JSON)
  - Highlight matches in results

- [ ] **Task 3.8.4:** Implement `stats` subcommand
  - Memory chunks count
  - Conversation messages count
  - Database size (MB)
  - Last indexed timestamp per file
  - Embedding provider stats (API usage, cost)

- [ ] **Task 3.8.5:** Implement `recent` subcommand
  - Show recent memories (default: last 7 days)
  - Days parameter (--days)
  - Max results option (--limit)
  - Group by source (memory, daily, conversation)
  - Formatted with dates and relevance

- [ ] **Task 3.8.6:** Add to main CLI router
  - **Register memory command group in Phase 0's CLI router**
  - Add to help text
  - Include in CLI documentation

- [ ] **Task 3.8.7:** Write CLI tests
  - Integration tests for each subcommand
  - Mock database for fast tests
  - Output format validation
  - Error handling (no database, invalid query)

---

### PBI-3.9: Configuration & Documentation
**Priority:** Medium  
**Estimate:** 2 days  
**Dependencies:** All previous PBIs

**Description:**
Provide comprehensive configuration options and user documentation.

**Acceptance Criteria:**
- Configuration schema for all memory features
- Default configuration works out-of-box
- Environment variable support (API keys)
- Documentation for all features
- Examples and best practices
- Troubleshooting guide
- **Configuration extends Phase 0's system**

**Tasks:**
- [ ] **Task 3.9.1:** Create memory configuration schema
  - `memory.database.path` (auto or custom)
  - `memory.database.autoIndex` (default: true)
  - `memory.embeddings.*` (provider, model, apiKey)
  - `memory.indexing.*` (watchFiles, chunkSize, etc.)
  - `memory.search.*` (defaultMaxResults, minScore)
  - `memory.compaction.*` (extractMemories, minImportance)
  - **Extend Phase 0's ConfigurationSchema**

- [ ] **Task 3.9.2:** Implement configuration validation
  - Schema validation on load
  - Environment variable resolution
  - Default value fallbacks
  - Validation error messages

- [ ] **Task 3.9.3:** Write user documentation
  - Overview of memory system architecture
  - How semantic search works
  - Memory file conventions (MEMORY.md, daily files)
  - Search query best practices
  - CLI command reference
  - Configuration options reference

- [ ] **Task 3.9.4:** Create setup guide
  - First-time setup instructions
  - OpenAI API key configuration
  - Local embeddings setup (no API)
  - Indexing initial memory files
  - Testing search functionality

- [ ] **Task 3.9.5:** Write troubleshooting guide
  - Database issues (permissions, corruption)
  - Embedding generation failures
  - Slow search performance
  - Missing search results
  - API rate limits
  - Local model download issues

- [ ] **Task 3.9.6:** Create example workflows
  - Daily memory workflow (write → auto-index → search)
  - Compaction memory extraction
  - Cross-session knowledge retrieval
  - Finding old decisions/conversations

---

### PBI-3.10: Testing & Performance
**Priority:** High  
**Estimate:** 3 days  
**Dependencies:** All implementation PBIs

**Description:**
Comprehensive testing and performance optimization for memory system.

**Acceptance Criteria:**
- Unit test coverage >80%
- Integration tests for end-to-end flows
- Performance benchmarks (indexing, search)
- Memory usage profiling
- Cross-platform testing (Linux + Windows)
- Load testing (large datasets)
- **Cross-phase integration tests** (per review recommendations)

**Tasks:**
- [ ] **Task 3.10.1:** Write unit tests for all components
  - DuckDB connection and schema
  - Embedding providers (mock API)
  - Content chunking and scoring
  - Search algorithms
  - CLI commands

- [ ] **Task 3.10.2:** Create integration test suite
  - End-to-end: write memory file → index → search
  - Conversation indexing flow
  - Compaction memory extraction
  - Tool usage in agent session
  - File watcher behavior

- [ ] **Task 3.10.3:** Implement performance benchmarks
  - Index 100 memory files (measure time, tokens)
  - Search query latency (cold and warm)
  - Embedding generation throughput
  - Database query performance
  - Memory usage over time

- [ ] **Task 3.10.4:** Performance optimization
  - Batch embedding generation (reduce API calls)
  - Database query optimization (indexes, prepared statements)
  - Caching layer (embeddings, search results)
  - Lazy loading (don't index until first use)
  - Connection pooling

- [ ] **Task 3.10.5:** Cross-platform testing
  - Run test suite on Linux
  - Run test suite on Windows
  - Verify path resolution (PlatformPaths from Phase 1)
  - Check file watching behavior
  - Database file compatibility

- [ ] **Task 3.10.6:** Load testing
  - Index 1000+ memory files
  - 10,000+ conversation messages
  - Concurrent search queries
  - Memory footprint measurement
  - Stress test embedding generation

- [ ] **Task 3.10.7:** Cross-phase integration tests (NEW)
  - **Test: Sub-agent conversations indexed to memory**
  - **Test: Memory search includes sub-agent results**
  - **Test: Memory extraction works with sub-agents**
  - **Test: Tool registration works with Phase 0 framework**
  - **Test: Configuration extends Phase 0's config correctly**

- [ ] **Task 3.10.8:** Create performance baseline report
  - Document baseline metrics
  - Identify bottlenecks
  - Set performance targets
  - Track regression over time

---

## Implementation Order

```mermaid
graph TD
    A[PBI-3.1: DuckDB Foundation] --> B[PBI-3.2: Embedding Service]
    B --> C[PBI-3.3: Memory Indexing]
    B --> D[PBI-3.4: Conversation Indexing]
    C --> E[PBI-3.5: Semantic Search]
    D --> E
    E --> F[PBI-3.6: Agent Search Tool]
    B --> G[PBI-3.7: Memory Extraction]
    D --> G
    C --> H[PBI-3.8: CLI Commands]
    E --> H
    H --> I[PBI-3.9: Config & Docs]
    F --> I
    G --> I
    I --> J[PBI-3.10: Testing & Performance]
```

**Week 1:** PBI-3.1, PBI-3.2, start PBI-3.3  
**Week 2:** Complete PBI-3.3, PBI-3.4, PBI-3.5  
**Week 3:** PBI-3.6, PBI-3.7, PBI-3.8  
**Week 4:** PBI-3.9, PBI-3.10, buffer/polish

---

## Risk Management

### Technical Risks

1. **DuckDB vector support limitations**
   - Mitigation: Test early, fallback to custom similarity calculation
   - Contingency: Use separate vector store (FAISS, Qdrant)

2. **Embedding API costs**
   - Mitigation: Implement caching, batch processing
   - Contingency: Default to local embeddings, only use API on user request

3. **Search result relevance**
   - Mitigation: Iterative tuning of scoring algorithm
   - Contingency: Hybrid search (combine semantic + keyword)

4. **Performance with large datasets**
   - Mitigation: Early load testing, optimize queries
   - Contingency: Pagination, index partitioning

5. **Cross-platform path issues**
   - Mitigation: Use PlatformPaths abstraction consistently (Phase 1)
   - Contingency: Extensive testing on both platforms

### Schedule Risks

1. **Embedding generation slower than expected**
   - Mitigation: Start with small test dataset, optimize early
   - Buffer: Have local fallback ready early

2. **Search accuracy requires iteration**
   - Mitigation: Build feedback mechanism, tune continuously
   - Buffer: Week 4 reserved for polish and tuning

---

## Testing Strategy

### Unit Tests
- Each component in isolation
- Mock external dependencies (DB, API, file system)
- Fast execution (<5 min full suite)

### Integration Tests
- End-to-end flows
- Real database (in-memory or temp file)
- Real embedding generation (local model)
- Medium speed (10-15 min full suite)

### Cross-Phase Integration Tests (NEW)
- Memory indexing works with Phase 2 sub-agent sessions
- Tool registration works with Phase 0 framework
- Configuration extends Phase 0's system correctly
- Platform paths from Phase 1 work correctly

### Manual Testing
- Search result relevance (human evaluation)
- CLI usability
- Agent tool usage in real conversations
- Cross-platform behavior

### Performance Tests
- Benchmark suite
- Load testing
- Memory profiling
- Run nightly or before release

---

## Definition of Done

A PBI is considered "done" when:
- ✅ All tasks completed and code reviewed
- ✅ Unit tests written and passing (>80% coverage)
- ✅ Integration tests passing
- ✅ Documentation updated (code comments + user docs)
- ✅ Manual testing performed
- ✅ Cross-platform tested (Linux + Windows)
- ✅ Performance acceptable (meets targets)
- ✅ No high-priority bugs
- ✅ Code merged to main branch

---

## Deliverables Checklist

- [ ] DuckDB integration with schema and connection management
- [ ] Embedding service with OpenAI and local providers
- [ ] Memory file indexer with chunking and tagging
- [ ] Conversation auto-indexer with buffering
- [ ] Semantic search implementation
- [ ] Agent search tools (memory + conversations)
- [ ] Memory extraction on compaction
- [ ] CLI memory management commands
- [ ] Configuration schema and defaults
- [ ] User documentation and guides
- [ ] Test suite (unit + integration + cross-phase)
- [ ] Performance benchmarks and optimization
- [ ] Cross-platform validation

---

## Dependencies on Other Phases

**From Phase 0 (MVP):**
- Configuration system (extended with memory config)
- Tool registration framework (memory search tools)
- Event bus (memory-related events)
- CLI framework (memory commands)

**From Phase 1 (Core Architecture):**
- **PlatformPaths abstraction** (path resolution)
- **Event bus** (for cross-slice communication)

**From Phase 2 (Sub-Agents):**
- **SessionManager** (for compaction hooks)
- **Sub-agent spawning** (for memory extraction)
- **Context compaction events** (trigger memory extraction)

**For Phase 4 (Observability):**
- Tracing integration (memory operations should be traced)
- Metrics (search latency, index size, API usage)
- Memory operations appear in Phase 4's instrumentation

---

## Success Metrics

**Functional:**
- Agent can find relevant information from past conversations (>70% success rate)
- Search returns results <1 second (90th percentile)
- Memory files indexed automatically within 2 seconds of change

**Technical:**
- Unit test coverage >80%
- No memory leaks (stable usage over 24h operation)
- Database size <100MB for typical usage (1 year of conversations)

**User Experience:**
- CLI commands intuitive (based on user feedback)
- Search results relevant and well-formatted
- Configuration simple (works with defaults)

---

## Phase 3 Completion Checklist

Before starting Phase 4, verify:

### Core Deliverables
- [ ] All Phase 3 PBIs marked complete (PBI-3.1 through PBI-3.10)
- [ ] DuckDB foundation operational on both Linux and Windows
- [ ] Embedding service working (OpenAI + local fallback tested)
- [ ] Memory file indexing functional (MEMORY.md, memory/*.md)
- [ ] Conversation indexing integrated with Phase 2 sessions
- [ ] Semantic search returning relevant results
- [ ] Agent search tools registered and functional
- [ ] Memory extraction on compaction working
- [ ] All CLI commands implemented and tested

### Testing & Quality
- [ ] All tests passing (unit, integration, e2e)
- [ ] Code coverage meets target (>80% for memory module)
- [ ] Cross-platform validation complete (Windows + Linux tested)
- [ ] Performance benchmarks recorded:
  - [ ] Indexing throughput (files/sec)
  - [ ] Search query latency (<1s p90)
  - [ ] Embedding generation time
  - [ ] Database size for sample dataset
- [ ] Load testing passed (1000+ memory files, 10,000+ messages)
- [ ] No P0/P1 bugs remaining
- [ ] Memory leak testing passed (24h stability test)

### Integration Points
- [ ] Memory system integrates with Phase 0 configuration
- [ ] Memory tools registered in Phase 0 tool framework
- [ ] PlatformPaths (Phase 1) used correctly for all file paths
- [ ] Session events (Phase 2) triggering conversation indexing
- [ ] Compaction hooks (Phase 2) triggering memory extraction
- [ ] Sub-agent spawning (Phase 2) working for memory extraction

### Cross-Phase Integration Tests
- [ ] Sub-agent conversations indexed to memory database
- [ ] Memory search tool finds sub-agent results
- [ ] Memory extraction uses sub-agent correctly
- [ ] Configuration extends Phase 0's system without conflicts
- [ ] CLI commands work with Phase 0's CLI framework

### Documentation
- [ ] User documentation complete (setup, usage, best practices)
- [ ] API documentation for memory search
- [ ] CLI command reference with examples
- [ ] Configuration options documented
- [ ] Troubleshooting guide complete
- [ ] Integration points with other phases documented

### Operational Readiness
- [ ] Examples working on fresh installations
- [ ] Default configuration works out-of-box
- [ ] Error messages clear and actionable
- [ ] Performance acceptable for typical usage:
  - [ ] <2s to index typical memory file
  - [ ] <1s for typical search query (p90)
  - [ ] <100MB database size for 1 year usage
- [ ] Cross-platform paths working correctly
- [ ] File watching stable (no crashes on rapid changes)

### Known Issues & Handoff
- [ ] Known issues documented in KNOWN_ISSUES.md
- [ ] Performance baseline data recorded for Phase 4 comparison
- [ ] Phase 4 team briefed on memory system capabilities
- [ ] Phase 4 team briefed on instrumentation requirements:
  - [ ] Memory indexing operations to trace
  - [ ] Search query operations to trace
  - [ ] Embedding generation to trace
  - [ ] Database operations to trace

### Phase 3 Handoff Artifacts

**Required Deliverables:**
1. **Phase 3 Summary Document** (`docs/phase3-summary.md`)
   - Features delivered
   - Architecture decisions made
   - Integration points established
   - Lessons learned

2. **Known Issues List** (`docs/phase3-known-issues.md`)
   - Non-critical bugs
   - Limitations
   - Future improvements
   - Workarounds

3. **Performance Baseline Data** (`docs/phase3-performance.md`)
   - Indexing benchmarks
   - Search latency measurements
   - Database size projections
   - Memory usage patterns
   - Embedding API usage and costs

4. **Integration Guide for Phase 4** (`docs/phase3-phase4-integration.md`)
   - Memory operations to instrument
   - Tracing requirements
   - Metrics to collect
   - Expected span attributes

**Optional:**
- Demo video showing memory search in action
- User feedback from manual testing

---

## Notes & Considerations

### Memory vs Search Trade-offs
- **More chunking:** Better granularity, more embeddings (cost/time)
- **Fewer chunks:** Faster indexing, less precise search
- **Decision:** Medium chunks (500-1000 chars), tunable via config

### Embedding Provider Selection
- **OpenAI:** Best quality, API cost, requires internet
- **Local:** Free, privacy, lower quality, initial download
- **Decision:** Auto-fallback (try OpenAI, use local on failure)

### Index Update Strategy
- **Immediate:** Index on every file change (responsive, resource-intensive)
- **Batched:** Index periodically (efficient, slight delay)
- **Decision:** Immediate with debouncing (best of both)

### Conversation Buffer Size
- **Small buffer (5-10):** Frequent indexing, lower latency on search
- **Large buffer (50+):** Fewer API calls, risk losing data on crash
- **Decision:** Medium (10 messages or 5 minutes), tunable

---

## Future Enhancements (Post-Phase 3)

- **Large tool output handling:** When tools return >2KB output, save to temp file and give agent metadata so it can decide whether to read full/partial content. Reduces context window consumption and gives agent autonomy. See `docs/FEATURE_BACKLOG.md` for full spec.
- **Graph-based memory:** Link related memories, build knowledge graph
- **Temporal reasoning:** "What was I working on last Tuesday?"
- **Multi-modal memory:** Index images, audio, files (not just text)
- **Collaborative memory:** Share memory across multiple agents
- **Forgetting mechanism:** Prune old, irrelevant memories
- **Smart summarization:** Auto-consolidate daily files into MEMORY.md

---

**Status:** ✅ Ready for implementation  
**Next Step:** Begin PBI-3.1 (DuckDB Foundation)  
**Estimated Completion:** March 13-20, 2026 (3-4 weeks from Feb 20)  
**Phase 4 Readiness:** Phase 4 can begin when completion checklist is satisfied
