# Semantic Memory Search with DuckDB

**Problem:** Agents need to search through previous work, decisions, and context efficiently. File-based memory (MEMORY.md, daily files) isn't easily searchable.

**Solution:** DuckDB + embeddings for semantic search over memory + conversation history.

**Date:** 2026-02-20

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Agent Query Layer                    │
│  "What did we decide about API authentication?"         │
└────────────────────┬────────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────────┐
│              Memory Search Interface                    │
│  - Semantic search (embeddings)                         │
│  - Keyword search (full-text)                           │
│  - Temporal filtering (date ranges)                     │
│  - Source filtering (memory vs conversations)           │
└────────────────────┬────────────────────────────────────┘
                     │
          ┌──────────┴──────────┐
          ↓                     ↓
┌──────────────────────┐ ┌──────────────────────┐
│  DuckDB Database     │ │  Memory Files        │
│  ┌────────────────┐  │ │  ┌────────────────┐  │
│  │ memory_chunks  │  │ │  │ MEMORY.md      │  │
│  │ - text         │  │ │  │ memory/*.md    │  │
│  │ - embedding    │  │ │  └────────────────┘  │
│  │ - timestamp    │  │ │                      │
│  │ - source       │  │ │  (Human-readable)    │
│  │ - metadata     │  │ │                      │
│  └────────────────┘  │ │                      │
│                      │ │                      │
│  (Fast search)       │ │                      │
└──────────────────────┘ └──────────────────────┘
```

**Dual storage:**
1. **Memory files** - Human-readable, version controlled, portable
2. **DuckDB database** - Fast semantic search, embeddings, queryable

---

## Database Schema

```sql
-- Memory chunks table
CREATE TABLE memory_chunks (
    id INTEGER PRIMARY KEY,
    text TEXT NOT NULL,
    embedding FLOAT[1536],  -- Vector embedding (OpenAI ada-002 size)
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    source TEXT NOT NULL,   -- 'memory', 'conversation', 'daily'
    source_file TEXT,        -- e.g., 'MEMORY.md', 'memory/2026-02-20.md'
    chunk_index INTEGER,     -- Position within source file
    importance FLOAT DEFAULT 0.5,  -- 0.0-1.0 importance score
    tags TEXT[],             -- e.g., ['api', 'authentication', 'decision']
    metadata JSON            -- Flexible metadata
);

-- Conversation messages table (for conversation search)
CREATE TABLE conversation_messages (
    id INTEGER PRIMARY KEY,
    session_id TEXT NOT NULL,
    message_index INTEGER NOT NULL,
    role TEXT NOT NULL,      -- 'user', 'assistant', 'system'
    content TEXT NOT NULL,
    embedding FLOAT[1536],
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    metadata JSON
);

-- Indexes for fast search
CREATE INDEX idx_memory_source ON memory_chunks(source);
CREATE INDEX idx_memory_timestamp ON memory_chunks(timestamp);
CREATE INDEX idx_conversation_session ON conversation_messages(session_id);

-- Full-text search index (optional)
CREATE INDEX idx_memory_text_fts ON memory_chunks USING FTS(text);
CREATE INDEX idx_conversation_text_fts ON conversation_messages USING FTS(content);
```

---

## Implementation

### 1. Memory Indexer

**Indexes memory files and conversations into DuckDB:**

```typescript
import duckdb from 'duckdb';
import fs from 'fs/promises';
import path from 'path';

export class MemoryIndexer {
    private db: duckdb.Database;
    private conn: duckdb.Connection;

    constructor(dbPath: string) {
        this.db = new duckdb.Database(dbPath);
        this.conn = this.db.connect();
        this.initializeSchema();
    }

    private async initializeSchema(): Promise<void> {
        await this.conn.run(`
            CREATE TABLE IF NOT EXISTS memory_chunks (
                id INTEGER PRIMARY KEY,
                text TEXT NOT NULL,
                embedding FLOAT[1536],
                timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                source TEXT NOT NULL,
                source_file TEXT,
                chunk_index INTEGER,
                importance FLOAT DEFAULT 0.5,
                tags TEXT[],
                metadata JSON
            );

            CREATE TABLE IF NOT EXISTS conversation_messages (
                id INTEGER PRIMARY KEY,
                session_id TEXT NOT NULL,
                message_index INTEGER NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                embedding FLOAT[1536],
                timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                metadata JSON
            );

            CREATE INDEX IF NOT EXISTS idx_memory_source ON memory_chunks(source);
            CREATE INDEX IF NOT EXISTS idx_memory_timestamp ON memory_chunks(timestamp);
            CREATE INDEX IF NOT EXISTS idx_conversation_session ON conversation_messages(session_id);
        `);
    }

    async indexMemoryFile(filePath: string, source: 'memory' | 'daily'): Promise<void> {
        console.log(`📚 Indexing memory file: ${filePath}`);

        // Read file
        const content = await fs.readFile(filePath, 'utf-8');

        // Split into chunks (by section or paragraph)
        const chunks = this.chunkContent(content);

        // Generate embeddings for each chunk
        const embeddings = await this.generateEmbeddings(chunks.map(c => c.text));

        // Insert into database
        for (let i = 0; i < chunks.length; i++) {
            const chunk = chunks[i];
            const embedding = embeddings[i];

            await this.conn.run(`
                INSERT INTO memory_chunks 
                    (text, embedding, source, source_file, chunk_index, tags, importance)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `, [
                chunk.text,
                embedding,
                source,
                path.basename(filePath),
                i,
                chunk.tags,
                chunk.importance,
            ]);
        }

        console.log(`✅ Indexed ${chunks.length} chunks from ${path.basename(filePath)}`);
    }

    private chunkContent(content: string): MemoryChunk[] {
        // Strategy 1: Split by markdown headers
        const sections = content.split(/^## /m).filter(s => s.trim());

        const chunks: MemoryChunk[] = [];

        for (const section of sections) {
            const lines = section.split('\n');
            const title = lines[0].trim();
            const text = lines.slice(1).join('\n').trim();

            if (text.length < 50) continue;  // Skip tiny chunks

            // Extract tags from text
            const tags = this.extractTags(text);
            const importance = this.scoreImportance(text);

            chunks.push({
                text: `${title}\n${text}`,
                tags,
                importance,
            });

            // If section is long, split further into paragraphs
            if (text.length > 1000) {
                const paragraphs = text.split('\n\n').filter(p => p.trim().length > 100);
                for (const para of paragraphs) {
                    chunks.push({
                        text: `${title} (continued)\n${para}`,
                        tags,
                        importance: importance * 0.8,  // Lower importance for sub-chunks
                    });
                }
            }
        }

        return chunks;
    }

    private extractTags(text: string): string[] {
        const tags = new Set<string>();

        // Extract common keywords
        const keywords = [
            'api', 'authentication', 'database', 'security', 'performance',
            'bug', 'feature', 'decision', 'todo', 'important', 'urgent',
            'code', 'design', 'architecture', 'user', 'preference',
        ];

        for (const keyword of keywords) {
            if (new RegExp(`\\b${keyword}\\b`, 'i').test(text)) {
                tags.add(keyword);
            }
        }

        // Extract hashtags if present
        const hashtagMatches = text.match(/#[\w-]+/g);
        if (hashtagMatches) {
            hashtagMatches.forEach(tag => tags.add(tag.slice(1).toLowerCase()));
        }

        return Array.from(tags);
    }

    private scoreImportance(text: string): number {
        let score = 0.5;  // Baseline

        // High priority indicators
        const highPriority = /\b(important|critical|urgent|must|decided|action|todo)\b/i;
        if (highPriority.test(text)) score += 0.3;

        // User preferences
        if (/\b(prefer|like|dislike|hate)\b/i.test(text)) score += 0.2;

        // Technical decisions
        if (/\b(decided|chose|using|implementing)\b/i.test(text)) score += 0.2;

        // Length bonus (longer = more detailed)
        if (text.length > 500) score += 0.1;

        return Math.min(1.0, score);
    }

    private async generateEmbeddings(texts: string[]): Promise<number[][]> {
        // Use OpenAI embeddings (or local alternative)
        const response = await fetch('https://api.openai.com/v1/embeddings', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
                model: 'text-embedding-ada-002',
                input: texts,
            }),
        });

        const data = await response.json();
        return data.data.map((d: any) => d.embedding);
    }

    async indexConversationHistory(
        sessionId: string,
        messages: ConversationMessage[]
    ): Promise<void> {
        console.log(`💬 Indexing conversation session: ${sessionId}`);

        const texts = messages.map(m => m.content);
        const embeddings = await this.generateEmbeddings(texts);

        for (let i = 0; i < messages.length; i++) {
            const msg = messages[i];
            const embedding = embeddings[i];

            await this.conn.run(`
                INSERT INTO conversation_messages
                    (session_id, message_index, role, content, embedding, timestamp, metadata)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `, [
                sessionId,
                i,
                msg.role,
                msg.content,
                embedding,
                msg.timestamp || new Date().toISOString(),
                JSON.stringify(msg.metadata || {}),
            ]);
        }

        console.log(`✅ Indexed ${messages.length} messages from session ${sessionId}`);
    }

    async reindexAll(): Promise<void> {
        console.log('🔄 Reindexing all memory files...');

        // Clear existing data
        await this.conn.run('DELETE FROM memory_chunks WHERE source IN (?, ?)', ['memory', 'daily']);

        // Index MEMORY.md
        const memoryPath = path.join(PlatformPaths.getWorkspaceDir(), 'MEMORY.md');
        if (await fs.exists(memoryPath)) {
            await this.indexMemoryFile(memoryPath, 'memory');
        }

        // Index daily memory files
        const memoryDir = path.join(PlatformPaths.getWorkspaceDir(), 'memory');
        if (await fs.exists(memoryDir)) {
            const files = await fs.readdir(memoryDir);
            for (const file of files) {
                if (file.endsWith('.md')) {
                    const filePath = path.join(memoryDir, file);
                    await this.indexMemoryFile(filePath, 'daily');
                }
            }
        }

        console.log('✅ Reindexing complete');
    }
}

interface MemoryChunk {
    text: string;
    tags: string[];
    importance: number;
}

interface ConversationMessage {
    role: 'user' | 'assistant' | 'system';
    content: string;
    timestamp?: string;
    metadata?: any;
}
```

---

### 2. Memory Search Interface

**Query the indexed memory:**

```typescript
export class MemorySearch {
    private db: duckdb.Database;
    private conn: duckdb.Connection;

    constructor(dbPath: string) {
        this.db = new duckdb.Database(dbPath);
        this.conn = this.db.connect();
    }

    async semanticSearch(
        query: string,
        options: SearchOptions = {}
    ): Promise<SearchResult[]> {
        const {
            maxResults = 10,
            minScore = 0.7,
            sources = ['memory', 'daily', 'conversation'],
            dateFrom,
            dateTo,
            tags,
        } = options;

        // Generate embedding for query
        const queryEmbedding = await this.generateEmbedding(query);

        // Build SQL query with filters
        let sql = `
            SELECT 
                text,
                source,
                source_file,
                timestamp,
                tags,
                importance,
                array_cosine_similarity(embedding, ?) as similarity
            FROM memory_chunks
            WHERE source IN (${sources.map(() => '?').join(',')})
        `;

        const params: any[] = [queryEmbedding, ...sources];

        // Add date filters
        if (dateFrom) {
            sql += ' AND timestamp >= ?';
            params.push(dateFrom);
        }
        if (dateTo) {
            sql += ' AND timestamp <= ?';
            params.push(dateTo);
        }

        // Add tag filter
        if (tags && tags.length > 0) {
            sql += ' AND array_has_any(tags, ?)';
            params.push(tags);
        }

        // Order by similarity and importance
        sql += `
            HAVING similarity >= ?
            ORDER BY (similarity * 0.7 + importance * 0.3) DESC
            LIMIT ?
        `;
        params.push(minScore, maxResults);

        // Execute query
        const results = await this.conn.all(sql, params);

        return results.map(r => ({
            text: r.text,
            source: r.source,
            sourceFile: r.source_file,
            timestamp: r.timestamp,
            tags: r.tags,
            score: r.similarity,
            importance: r.importance,
        }));
    }

    async searchConversations(
        query: string,
        options: ConversationSearchOptions = {}
    ): Promise<ConversationSearchResult[]> {
        const {
            maxResults = 10,
            minScore = 0.7,
            sessionId,
            dateFrom,
            dateTo,
        } = options;

        const queryEmbedding = await this.generateEmbedding(query);

        let sql = `
            SELECT 
                session_id,
                message_index,
                role,
                content,
                timestamp,
                array_cosine_similarity(embedding, ?) as similarity
            FROM conversation_messages
            WHERE 1=1
        `;

        const params: any[] = [queryEmbedding];

        if (sessionId) {
            sql += ' AND session_id = ?';
            params.push(sessionId);
        }

        if (dateFrom) {
            sql += ' AND timestamp >= ?';
            params.push(dateFrom);
        }

        if (dateTo) {
            sql += ' AND timestamp <= ?';
            params.push(dateTo);
        }

        sql += `
            HAVING similarity >= ?
            ORDER BY similarity DESC
            LIMIT ?
        `;
        params.push(minScore, maxResults);

        const results = await this.conn.all(sql, params);

        return results.map(r => ({
            sessionId: r.session_id,
            messageIndex: r.message_index,
            role: r.role,
            content: r.content,
            timestamp: r.timestamp,
            score: r.similarity,
        }));
    }

    async keywordSearch(
        keywords: string[],
        options: SearchOptions = {}
    ): Promise<SearchResult[]> {
        const {
            maxResults = 10,
            sources = ['memory', 'daily', 'conversation'],
        } = options;

        // Full-text search
        const sql = `
            SELECT 
                text,
                source,
                source_file,
                timestamp,
                tags,
                importance
            FROM memory_chunks
            WHERE source IN (${sources.map(() => '?').join(',')})
              AND (${keywords.map(() => 'text ILIKE ?').join(' OR ')})
            ORDER BY importance DESC, timestamp DESC
            LIMIT ?
        `;

        const params = [
            ...sources,
            ...keywords.map(k => `%${k}%`),
            maxResults,
        ];

        const results = await this.conn.all(sql, params);

        return results.map(r => ({
            text: r.text,
            source: r.source,
            sourceFile: r.source_file,
            timestamp: r.timestamp,
            tags: r.tags,
            score: 0.8,  // Fixed score for keyword search
            importance: r.importance,
        }));
    }

    async getRecentMemories(
        days: number = 7,
        maxResults: number = 20
    ): Promise<SearchResult[]> {
        const dateFrom = new Date();
        dateFrom.setDate(dateFrom.getDate() - days);

        const sql = `
            SELECT 
                text,
                source,
                source_file,
                timestamp,
                tags,
                importance
            FROM memory_chunks
            WHERE timestamp >= ?
            ORDER BY importance DESC, timestamp DESC
            LIMIT ?
        `;

        const results = await this.conn.all(sql, [dateFrom.toISOString(), maxResults]);

        return results.map(r => ({
            text: r.text,
            source: r.source,
            sourceFile: r.source_file,
            timestamp: r.timestamp,
            tags: r.tags,
            score: 1.0,
            importance: r.importance,
        }));
    }

    private async generateEmbedding(text: string): Promise<number[]> {
        const response = await fetch('https://api.openai.com/v1/embeddings', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
                model: 'text-embedding-ada-002',
                input: text,
            }),
        });

        const data = await response.json();
        return data.data[0].embedding;
    }
}

interface SearchOptions {
    maxResults?: number;
    minScore?: number;
    sources?: ('memory' | 'daily' | 'conversation')[];
    dateFrom?: string;
    dateTo?: string;
    tags?: string[];
}

interface ConversationSearchOptions {
    maxResults?: number;
    minScore?: number;
    sessionId?: string;
    dateFrom?: string;
    dateTo?: string;
}

interface SearchResult {
    text: string;
    source: string;
    sourceFile?: string;
    timestamp: string;
    tags: string[];
    score: number;
    importance: number;
}

interface ConversationSearchResult {
    sessionId: string;
    messageIndex: number;
    role: string;
    content: string;
    timestamp: string;
    score: number;
}
```

---

### 3. Agent Integration

**Expose search as a tool:**

```typescript
import { defineTool } from '@github/copilot-sdk';

export function createMemorySearchTool(memorySearch: MemorySearch) {
    return defineTool('search_memory', {
        description: 'Search through previous work, decisions, and context using semantic search',
        parameters: {
            type: 'object',
            properties: {
                query: {
                    type: 'string',
                    description: 'Natural language search query (e.g., "What did we decide about API authentication?")',
                },
                sources: {
                    type: 'array',
                    items: { type: 'string', enum: ['memory', 'daily', 'conversation'] },
                    description: 'Which sources to search (default: all)',
                },
                maxResults: {
                    type: 'number',
                    description: 'Maximum number of results (default: 10)',
                },
                dateFrom: {
                    type: 'string',
                    description: 'Search from this date (ISO format)',
                },
            },
            required: ['query'],
        },
        handler: async (args: {
            query: string;
            sources?: string[];
            maxResults?: number;
            dateFrom?: string;
        }) => {
            const results = await memorySearch.semanticSearch(args.query, {
                sources: args.sources as any,
                maxResults: args.maxResults,
                dateFrom: args.dateFrom,
            });

            // Format results for agent
            const formatted = results.map(r => ({
                text: r.text.slice(0, 500),  // Truncate long results
                source: r.source,
                file: r.sourceFile,
                date: r.timestamp.split('T')[0],
                relevance: (r.score * 100).toFixed(0) + '%',
            }));

            return {
                found: results.length,
                results: formatted,
            };
        },
    });
}

// Usage in session creation
const memorySearch = new MemorySearch(dbPath);

const session = await client.createSession({
    model: 'gpt-5',
    tools: [
        createMemorySearchTool(memorySearch),
        // ... other tools
    ],
});
```

**Agent can now search memory:**

```
User: What did we decide about API authentication last week?

Agent: Let me search my memory...
[Calls search_memory tool]

Agent: Based on my search, we made these decisions about API authentication:

1. Decided to use JWT tokens (from MEMORY.md, Feb 15)
   - Access token expires after 1 hour
   - Refresh token expires after 7 days

2. Added rate limiting (from memory/2026-02-18.md)
   - 100 requests per minute per user
   - 429 status code when exceeded

3. Security consideration (from conversation, Feb 19)
   - Store JWT secret in environment variable
   - Use bcrypt for password hashing
```

---

### 4. Automatic Indexing

**Index memory files on change:**

```typescript
import chokidar from 'chokidar';

export class AutoMemoryIndexer {
    private indexer: MemoryIndexer;
    private watcher: chokidar.FSWatcher | null = null;

    constructor(indexer: MemoryIndexer) {
        this.indexer = indexer;
    }

    startWatching(): void {
        const watchPaths = [
            path.join(PlatformPaths.getWorkspaceDir(), 'MEMORY.md'),
            path.join(PlatformPaths.getWorkspaceDir(), 'memory', '*.md'),
        ];

        this.watcher = chokidar.watch(watchPaths, {
            persistent: true,
            ignoreInitial: true,
            awaitWriteFinish: {
                stabilityThreshold: 1000,
                pollInterval: 100,
            },
        });

        this.watcher.on('add', (filePath) => this.handleFileChange(filePath));
        this.watcher.on('change', (filePath) => this.handleFileChange(filePath));

        console.log('👁️ Watching memory files for changes...');
    }

    private async handleFileChange(filePath: string): Promise<void> {
        console.log(`📝 Memory file changed: ${path.basename(filePath)}`);

        try {
            // Determine source type
            const source = filePath.includes('MEMORY.md') ? 'memory' : 'daily';

            // Reindex this file
            await this.indexer.indexMemoryFile(filePath, source);

            console.log(`✅ Reindexed ${path.basename(filePath)}`);
        } catch (error) {
            console.error(`❌ Failed to reindex ${filePath}:`, error);
        }
    }

    stopWatching(): void {
        if (this.watcher) {
            this.watcher.close();
            this.watcher = null;
        }
    }
}
```

---

### 5. Conversation Auto-Indexing

**Index conversations as they happen:**

```typescript
export class ConversationAutoIndexer {
    private indexer: MemoryIndexer;
    private buffer: ConversationMessage[] = [];
    private sessionId: string;

    constructor(indexer: MemoryIndexer, sessionId: string) {
        this.indexer = indexer;
        this.sessionId = sessionId;
    }

    attachToSession(session: CopilotSession): void {
        // Buffer messages
        session.on('user.message', (event) => {
            this.buffer.push({
                role: 'user',
                content: event.data.content,
                timestamp: new Date().toISOString(),
            });
        });

        session.on('assistant.message', (event) => {
            this.buffer.push({
                role: 'assistant',
                content: event.data.content,
                timestamp: new Date().toISOString(),
            });
        });

        // Index periodically (every 10 messages or 5 minutes)
        session.on('session.idle', () => {
            if (this.buffer.length >= 10) {
                this.flushBuffer();
            }
        });

        setInterval(() => this.flushBuffer(), 5 * 60 * 1000);
    }

    private async flushBuffer(): Promise<void> {
        if (this.buffer.length === 0) return;

        console.log(`💾 Indexing ${this.buffer.length} conversation messages...`);

        try {
            await this.indexer.indexConversationHistory(this.sessionId, this.buffer);
            this.buffer = [];  // Clear buffer
        } catch (error) {
            console.error('❌ Failed to index conversation:', error);
        }
    }
}

// Usage
const indexer = new MemoryIndexer(dbPath);
const conversationIndexer = new ConversationAutoIndexer(indexer, session.sessionId);
conversationIndexer.attachToSession(session);
```

---

## Integration with Compaction

**Before compaction, ensure conversation is indexed:**

```typescript
session.on('session.compaction_start', async () => {
    console.log('🗜️ Compaction starting - indexing conversation first...');

    // Flush any buffered messages
    await conversationIndexer.flushBuffer();

    // Extract memories (existing logic)
    await extractAndSaveMemories();

    console.log('✅ Conversation indexed before compaction');
});
```

---

## Cross-Platform Database Location

```typescript
export class MemoryDatabasePath {
    static getPath(): string {
        const dataDir = PlatformPaths.getDataDir();
        return path.join(dataDir, 'memory.duckdb');
    }

    static async initialize(): Promise<void> {
        const dbPath = this.getPath();
        const dbDir = path.dirname(dbPath);

        // Ensure directory exists
        await fs.mkdir(dbDir, { recursive: true });

        console.log(`💾 Memory database: ${dbPath}`);
    }
}
```

**Platform-specific paths:**
- **Linux:** `~/.local/share/openclaw-lite/memory.duckdb`
- **Windows:** `%LOCALAPPDATA%\openclaw-lite\memory.duckdb`

---

## CLI Commands for Users

```bash
# Reindex all memory files
openclaw-lite memory reindex

# Search memory
openclaw-lite memory search "API authentication decisions"

# Search conversations
openclaw-lite memory search-conversations "bug fixes last week"

# Show recent memories
openclaw-lite memory recent --days 7

# Database stats
openclaw-lite memory stats
```

**Implementation:**

```typescript
export class MemoryCLI {
    async reindex(): Promise<void> {
        const indexer = new MemoryIndexer(MemoryDatabasePath.getPath());
        await indexer.reindexAll();
    }

    async search(query: string, options: any = {}): Promise<void> {
        const search = new MemorySearch(MemoryDatabasePath.getPath());
        const results = await search.semanticSearch(query, options);

        console.log(`\n🔍 Found ${results.length} results:\n`);

        for (const result of results) {
            console.log(`📄 ${result.sourceFile || result.source} (${result.timestamp.split('T')[0]})`);
            console.log(`   Relevance: ${(result.score * 100).toFixed(0)}%`);
            console.log(`   ${result.text.slice(0, 200)}...\n`);
        }
    }

    async stats(): Promise<void> {
        const db = new duckdb.Database(MemoryDatabasePath.getPath());
        const conn = db.connect();

        const memoryCount = await conn.get('SELECT COUNT(*) as count FROM memory_chunks');
        const conversationCount = await conn.get('SELECT COUNT(*) as count FROM conversation_messages');

        console.log(`\n📊 Memory Database Statistics:\n`);
        console.log(`   Memory chunks: ${memoryCount.count}`);
        console.log(`   Conversation messages: ${conversationCount.count}`);
        console.log(`   Database size: ${await this.getDbSize()}\n`);
    }

    private async getDbSize(): Promise<string> {
        const dbPath = MemoryDatabasePath.getPath();
        const stats = await fs.stat(dbPath);
        const mb = (stats.size / 1024 / 1024).toFixed(2);
        return `${mb} MB`;
    }
}
```

---

## Alternative: Local Embeddings (No OpenAI)

**For privacy or offline use, use local embeddings:**

```typescript
import { pipeline } from '@xenova/transformers';

export class LocalEmbeddings {
    private model: any;

    async initialize(): Promise<void> {
        // Load local embedding model (runs in Node.js)
        this.model = await pipeline(
            'feature-extraction',
            'Xenova/all-MiniLM-L6-v2'  // Lightweight, fast
        );
    }

    async generate(texts: string[]): Promise<number[][]> {
        const embeddings = [];

        for (const text of texts) {
            const output = await this.model(text, {
                pooling: 'mean',
                normalize: true,
            });

            embeddings.push(Array.from(output.data));
        }

        return embeddings;
    }
}

// Usage
const embeddings = new LocalEmbeddings();
await embeddings.initialize();

const vectors = await embeddings.generate([
    'What is API authentication?',
    'How do we handle user sessions?',
]);
```

**Pros:**
- ✅ No API costs
- ✅ Privacy (no data sent to OpenAI)
- ✅ Works offline

**Cons:**
- ⚠️ Lower quality than OpenAI ada-002
- ⚠️ Different embedding dimensions (384 vs 1536)

---

## Performance Optimization

### 1. Batch Embedding Generation

```typescript
async indexMemoryFiles(filePaths: string[]): Promise<void> {
    const allChunks: MemoryChunk[] = [];

    // Read all files
    for (const filePath of filePaths) {
        const content = await fs.readFile(filePath, 'utf-8');
        const chunks = this.chunkContent(content);
        allChunks.push(...chunks.map(c => ({ ...c, filePath })));
    }

    // Generate embeddings in batch (faster)
    const texts = allChunks.map(c => c.text);
    const embeddings = await this.generateEmbeddings(texts);

    // Insert all at once
    for (let i = 0; i < allChunks.length; i++) {
        await this.insertChunk(allChunks[i], embeddings[i]);
    }
}
```

### 2. Incremental Indexing

```typescript
async indexMemoryFileIncremental(filePath: string): Promise<void> {
    // Get file modification time
    const stats = await fs.stat(filePath);
    const mtime = stats.mtime.toISOString();

    // Check if already indexed
    const existing = await this.conn.get(
        'SELECT MAX(timestamp) as last_indexed FROM memory_chunks WHERE source_file = ?',
        [path.basename(filePath)]
    );

    if (existing?.last_indexed && existing.last_indexed >= mtime) {
        console.log(`⏭️ ${path.basename(filePath)} already indexed, skipping`);
        return;
    }

    // Delete old chunks from this file
    await this.conn.run(
        'DELETE FROM memory_chunks WHERE source_file = ?',
        [path.basename(filePath)]
    );

    // Reindex
    await this.indexMemoryFile(filePath, 'daily');
}
```

### 3. Caching

```typescript
class EmbeddingCache {
    private cache = new Map<string, number[]>();

    async getEmbedding(text: string): Promise<number[]> {
        const hash = this.hash(text);

        if (this.cache.has(hash)) {
            return this.cache.get(hash)!;
        }

        const embedding = await this.generateEmbedding(text);
        this.cache.set(hash, embedding);
        return embedding;
    }

    private hash(text: string): string {
        // Simple hash for cache key
        return crypto.createHash('md5').update(text).digest('hex');
    }
}
```

---

## Configuration

```json
{
  "memory": {
    "database": {
      "path": "auto",
      "autoIndex": true,
      "indexInterval": 300000
    },
    "embeddings": {
      "provider": "openai",
      "model": "text-embedding-ada-002",
      "apiKey": "${OPENAI_API_KEY}",
      "localFallback": true
    },
    "indexing": {
      "watchFiles": true,
      "indexConversations": true,
      "chunkSize": 1000,
      "minChunkSize": 100
    },
    "search": {
      "defaultMaxResults": 10,
      "defaultMinScore": 0.7,
      "includeConversations": true
    }
  }
}
```

---

## Summary

**Three-Tier Memory System:**

1. **Memory Files** (Human-readable)
   - MEMORY.md, memory/*.md
   - Version controlled, portable
   - Manually edited

2. **DuckDB Index** (Fast search)
   - Embeddings + metadata
   - Semantic search
   - Auto-indexed

3. **Conversation Buffer** (Recent context)
   - Current session history
   - Auto-indexed periodically
   - Preserved during compaction

**Agent Workflow:**

```
User: "What did we decide about X?"
    ↓
Agent: [Calls search_memory tool]
    ↓
DuckDB: Semantic search across memory + conversations
    ↓
Returns: Top 10 relevant chunks with context
    ↓
Agent: Synthesizes and responds with sources
```

**Benefits:**
- ✅ Fast semantic search (embeddings)
- ✅ Search across memory + conversations
- ✅ Automatic indexing (file watching)
- ✅ No manual management needed
- ✅ Cross-platform (DuckDB works everywhere)
- ✅ Optional local embeddings (privacy)

Next: Implement MemoryIndexer + MemorySearch classes!
