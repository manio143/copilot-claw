/**
 * Tests for conversation indexing
 */

import { ConversationBuffer } from '../../../../src/memory/conversation/ConversationBuffer.js';
import { ConversationIndexer } from '../../../../src/memory/conversation/ConversationIndexer.js';
import { ConversationMessage } from '../../../../src/memory/conversation/ConversationMessage.js';
import { Result } from '../../../../src/core/types/Result.js';

const mockLogger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
};

function createMockDb() {
  const rows: any[] = [];
  return {
    run: jest.fn().mockImplementation(async (_sql: string, params?: any[]) => {
      rows.push(params);
    }),
    all: jest.fn().mockImplementation(async () => {
      return [{ count: rows.length }];
    }),
    _rows: rows,
  };
}

function createMockProvider(dimensions = 384) {
  return {
    generate: jest.fn().mockImplementation(async () =>
      Result.ok(new Array(dimensions).fill(0.1))
    ),
    generateBatch: jest.fn().mockImplementation(async (texts: string[]) =>
      Result.ok(texts.map(() => new Array(dimensions).fill(0.1)))
    ),
    getDimensions: jest.fn().mockReturnValue(dimensions),
    getProviderName: jest.fn().mockReturnValue('mock'),
    getModelName: jest.fn().mockReturnValue('mock-model'),
  };
}

describe('ConversationBuffer', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should buffer messages until threshold', async () => {
    const flushed: ConversationMessage[][] = [];
    const buffer = new ConversationBuffer(
      async (msgs) => { flushed.push(msgs); },
      { maxMessages: 3, flushIntervalMs: 60000 }
    );

    const msg = (content: string): ConversationMessage => ({
      id: '1',
      sessionId: 'sess1',
      role: 'user',
      content,
      tokenCount: 10,
      hasToolCalls: false,
      createdAt: new Date(),
    });

    await buffer.add(msg('a'));
    await buffer.add(msg('b'));
    expect(flushed).toHaveLength(0);
    expect(buffer.size).toBe(2);

    await buffer.add(msg('c')); // triggers flush at 3
    expect(flushed).toHaveLength(1);
    expect(flushed[0]).toHaveLength(3);
    expect(buffer.size).toBe(0);

    buffer.dispose();
  });

  it('should flush manually', async () => {
    const flushed: ConversationMessage[][] = [];
    const buffer = new ConversationBuffer(
      async (msgs) => { flushed.push(msgs); },
      { maxMessages: 100, flushIntervalMs: 60000 }
    );

    const msg: ConversationMessage = {
      id: '1',
      sessionId: 'sess1',
      role: 'user',
      content: 'test',
      tokenCount: 10,
      hasToolCalls: false,
      createdAt: new Date(),
    };

    await buffer.add(msg);
    const count = await buffer.flush();

    expect(count).toBe(1);
    expect(flushed).toHaveLength(1);
    expect(buffer.size).toBe(0);

    buffer.dispose();
  });

  it('should return 0 on flush with empty buffer', async () => {
    const buffer = new ConversationBuffer(
      async () => {},
      { maxMessages: 10, flushIntervalMs: 60000 }
    );

    const count = await buffer.flush();
    expect(count).toBe(0);

    buffer.dispose();
  });

  it('should restore messages on flush failure', async () => {
    const buffer = new ConversationBuffer(
      async () => { throw new Error('DB error'); },
      { maxMessages: 100, flushIntervalMs: 60000 }
    );

    const msg: ConversationMessage = {
      id: '1',
      sessionId: 'sess1',
      role: 'user',
      content: 'test',
      tokenCount: 10,
      hasToolCalls: false,
      createdAt: new Date(),
    };

    await buffer.add(msg);
    
    await expect(buffer.flush()).rejects.toThrow('DB error');
    expect(buffer.size).toBe(1); // Message restored

    buffer.dispose();
  });
});

describe('ConversationIndexer', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should add and flush messages to DuckDB', async () => {
    const db = createMockDb();
    const provider = createMockProvider();
    const indexer = new ConversationIndexer(db as any, provider, mockLogger as any, {
      maxBufferSize: 2,
    });

    await indexer.addMessage('sess1', 'user', 'Hello world');
    expect(indexer.bufferSize).toBe(1);

    await indexer.addMessage('sess1', 'assistant', 'Hi there!');
    // Should auto-flush at 2
    expect(indexer.bufferSize).toBe(0);
    expect(indexer.indexedCount).toBe(2);
    expect(db.run).toHaveBeenCalledTimes(2);
    expect(provider.generateBatch).toHaveBeenCalledTimes(1);

    indexer.dispose();
  });

  it('should skip empty messages', async () => {
    const db = createMockDb();
    const indexer = new ConversationIndexer(db as any, null, mockLogger as any);

    await indexer.addMessage('sess1', 'user', '');
    await indexer.addMessage('sess1', 'user', '  ');
    expect(indexer.bufferSize).toBe(0);

    indexer.dispose();
  });

  it('should index without embeddings when provider is null', async () => {
    const db = createMockDb();
    const indexer = new ConversationIndexer(db as any, null, mockLogger as any, {
      maxBufferSize: 1,
    });

    await indexer.addMessage('sess1', 'user', 'Hello');
    expect(indexer.indexedCount).toBe(1);
    expect(db.run).toHaveBeenCalledTimes(1);

    indexer.dispose();
  });

  it('should handle embedding failure gracefully', async () => {
    const db = createMockDb();
    const provider = createMockProvider();
    provider.generateBatch.mockResolvedValueOnce(
      Result.fail(new Error('API error'))
    );

    const indexer = new ConversationIndexer(db as any, provider, mockLogger as any, {
      maxBufferSize: 1,
    });

    await indexer.addMessage('sess1', 'user', 'Hello');
    expect(indexer.indexedCount).toBe(1); // Still indexed, just without embeddings
    expect(mockLogger.warn).toHaveBeenCalled();

    indexer.dispose();
  });

  it('should estimate token count from content length', async () => {
    const db = createMockDb();
    const indexer = new ConversationIndexer(db as any, null, mockLogger as any, {
      maxBufferSize: 1,
    });

    await indexer.addMessage('sess1', 'user', 'A'.repeat(400)); // ~100 tokens

    // Check the token_count parameter (index 5 in params)
    const params = db.run.mock.calls[0][1];
    expect(params[5]).toBe(100); // 400 chars / 4

    indexer.dispose();
  });

  it('should manual flush', async () => {
    const db = createMockDb();
    const indexer = new ConversationIndexer(db as any, null, mockLogger as any, {
      maxBufferSize: 100, // high threshold
    });

    await indexer.addMessage('sess1', 'user', 'Hello');
    expect(indexer.bufferSize).toBe(1);

    const count = await indexer.flush();
    expect(count).toBe(1);
    expect(indexer.bufferSize).toBe(0);

    indexer.dispose();
  });
});
