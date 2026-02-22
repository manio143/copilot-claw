-- OpenClaw Lite Memory Database Schema
-- Version: 1.0.0

-- Schema version tracking
CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER NOT NULL,
    applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    description VARCHAR
);

-- Memory chunks: indexed sections from MEMORY.md and memory/*.md files
CREATE TABLE IF NOT EXISTS memory_chunks (
    id VARCHAR PRIMARY KEY,
    source VARCHAR NOT NULL,          -- file path (e.g., 'MEMORY.md', 'memory/2026-02-22.md')
    section_header VARCHAR,           -- markdown header (e.g., '## Decisions')
    content TEXT NOT NULL,             -- chunk text content
    embedding FLOAT[],                -- vector embedding (variable dimensions)
    tags VARCHAR[],                    -- extracted tags
    importance FLOAT DEFAULT 0.5,     -- importance score 0.0-1.0
    chunk_index INTEGER DEFAULT 0,    -- position within source file
    char_count INTEGER DEFAULT 0,     -- character count
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    file_mtime TIMESTAMP              -- source file modification time
);

-- Conversation messages: indexed agent conversation history
CREATE TABLE IF NOT EXISTS conversation_messages (
    id VARCHAR PRIMARY KEY,
    session_id VARCHAR NOT NULL,       -- agent session ID
    role VARCHAR NOT NULL,             -- 'user', 'assistant', 'system'
    content TEXT NOT NULL,             -- message content
    embedding FLOAT[],                 -- vector embedding
    token_count INTEGER DEFAULT 0,     -- approximate token count
    model VARCHAR,                     -- model used (if assistant)
    has_tool_calls BOOLEAN DEFAULT FALSE,
    metadata JSON,                     -- additional metadata
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_chunks_source ON memory_chunks(source);
CREATE INDEX IF NOT EXISTS idx_chunks_created ON memory_chunks(created_at);
CREATE INDEX IF NOT EXISTS idx_chunks_importance ON memory_chunks(importance);
CREATE INDEX IF NOT EXISTS idx_messages_session ON conversation_messages(session_id);
CREATE INDEX IF NOT EXISTS idx_messages_role ON conversation_messages(role);
CREATE INDEX IF NOT EXISTS idx_messages_created ON conversation_messages(created_at);
