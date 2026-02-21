/**
 * ConversationHistory tests
 * Tests for the ConversationHistory value object
 */

import { ConversationHistory } from '../../../src/agent/domain/value-objects/ConversationHistory.js';
import { Message } from '../../../src/agent/domain/interfaces/ICopilotClient.js';

describe('ConversationHistory', () => {
  describe('empty', () => {
    it('should create empty history', () => {
      const history = ConversationHistory.empty();

      expect(history.toMessages()).toEqual([]);
      expect(history.length).toBe(0);
      expect(history.isEmpty()).toBe(true);
      expect(history.getTokenCount()).toBe(0);
    });
  });

  describe('append', () => {
    it('should append message (immutable)', () => {
      const original = ConversationHistory.empty();
      const message: Message = { role: 'user', content: 'Hello' };

      const updated = original.append(message);

      // Original unchanged
      expect(original.toMessages()).toEqual([]);
      expect(original.length).toBe(0);

      // New history has message
      expect(updated.toMessages()).toEqual([message]);
      expect(updated.length).toBe(1);
      expect(updated.isEmpty()).toBe(false);
    });

    it('should append multiple messages', () => {
      const msg1: Message = { role: 'user', content: 'Hello' };
      const msg2: Message = { role: 'assistant', content: 'Hi there!' };
      const msg3: Message = { role: 'user', content: 'How are you?' };

      const history = ConversationHistory.empty()
        .append(msg1)
        .append(msg2)
        .append(msg3);

      expect(history.toMessages()).toEqual([msg1, msg2, msg3]);
      expect(history.length).toBe(3);
    });

    it('should preserve message order', () => {
      const messages: Message[] = [
        { role: 'user', content: 'Message 1' },
        { role: 'assistant', content: 'Message 2' },
        { role: 'user', content: 'Message 3' },
        { role: 'assistant', content: 'Message 4' },
      ];

      let history = ConversationHistory.empty();
      for (const msg of messages) {
        history = history.append(msg);
      }

      expect(history.toMessages()).toEqual(messages);
    });

    it('should handle messages with empty content', () => {
      const emptyMsg: Message = { role: 'user', content: '' };
      const history = ConversationHistory.empty().append(emptyMsg);

      expect(history.toMessages()).toEqual([emptyMsg]);
      expect(history.length).toBe(1);
      expect(history.getTokenCount()).toBe(0);
    });
  });

  describe('truncate', () => {
    let history: ConversationHistory;
    const messages: Message[] = [
      { role: 'user', content: 'Message 1' },
      { role: 'assistant', content: 'Message 2' },
      { role: 'user', content: 'Message 3' },
      { role: 'assistant', content: 'Message 4' },
      { role: 'user', content: 'Message 5' },
      { role: 'assistant', content: 'Message 6' },
      { role: 'user', content: 'Message 7' },
      { role: 'assistant', content: 'Message 8' },
      { role: 'user', content: 'Message 9' },
      { role: 'assistant', content: 'Message 10' },
    ];

    beforeEach(() => {
      history = ConversationHistory.from(messages);
    });

    it('should truncate to last N messages', () => {
      const truncated = history.truncate(5);

      expect(truncated.length).toBe(5);
      expect(truncated.toMessages()).toEqual(messages.slice(-5));
    });

    it('should preserve original when truncating (immutable)', () => {
      const original = history;
      const truncated = original.truncate(3);

      expect(original.length).toBe(10);
      expect(truncated.length).toBe(3);
      expect(original.toMessages()).toEqual(messages);
    });

    it('should return same history if maxMessages >= length', () => {
      const truncated1 = history.truncate(10);
      const truncated2 = history.truncate(15);

      expect(truncated1.toMessages()).toEqual(messages);
      expect(truncated2.toMessages()).toEqual(messages);
    });

    it('should return empty history for truncate(0)', () => {
      const truncated = history.truncate(0);

      expect(truncated.isEmpty()).toBe(true);
      expect(truncated.length).toBe(0);
    });

    it('should return empty history for negative values', () => {
      const truncated = history.truncate(-5);

      expect(truncated.isEmpty()).toBe(true);
      expect(truncated.length).toBe(0);
    });

    it('should truncate to last 1 message', () => {
      const truncated = history.truncate(1);

      expect(truncated.length).toBe(1);
      expect(truncated.toMessages()).toEqual([messages[messages.length - 1]]);
    });
  });

  describe('getTokenCount', () => {
    it('should estimate token count', () => {
      // ~100 characters = ~25 tokens (100/4)
      const msg1: Message = {
        role: 'user',
        content: 'This is a test message that should be approximately one hundred characters long for testing.',
      };
      const history = ConversationHistory.empty().append(msg1);

      const tokenCount = history.getTokenCount();

      // Should be around 25 tokens (100 chars / 4)
      expect(tokenCount).toBeGreaterThanOrEqual(20);
      expect(tokenCount).toBeLessThanOrEqual(30);
    });

    it('should sum tokens from multiple messages', () => {
      const msg1: Message = { role: 'user', content: 'Hello' }; // ~5 chars = ~2 tokens
      const msg2: Message = { role: 'assistant', content: 'Hi there!' }; // ~9 chars = ~3 tokens
      const msg3: Message = { role: 'user', content: 'How are you?' }; // ~12 chars = ~3 tokens

      const history = ConversationHistory.empty()
        .append(msg1)
        .append(msg2)
        .append(msg3);

      const tokenCount = history.getTokenCount();

      // Total ~26 chars = ~7 tokens
      expect(tokenCount).toBeGreaterThanOrEqual(6);
      expect(tokenCount).toBeLessThanOrEqual(8);
    });

    it('should return 0 for empty history', () => {
      const history = ConversationHistory.empty();

      expect(history.getTokenCount()).toBe(0);
    });

    it('should round up partial tokens', () => {
      // 5 characters = 1.25 tokens -> should ceil to 2
      const msg: Message = { role: 'user', content: 'Hello' };
      const history = ConversationHistory.empty().append(msg);

      const tokenCount = history.getTokenCount();

      expect(tokenCount).toBeGreaterThanOrEqual(1);
      expect(tokenCount).toBe(Math.ceil(5 / 4));
    });
  });

  describe('from', () => {
    it('should create history from messages array', () => {
      const messages: Message[] = [
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi' },
      ];

      const history = ConversationHistory.from(messages);

      expect(history.toMessages()).toEqual(messages);
      expect(history.length).toBe(2);
    });

    it('should create defensive copy', () => {
      const messages: Message[] = [{ role: 'user', content: 'Test' }];

      const history = ConversationHistory.from(messages);

      // Mutate original array
      messages.push({ role: 'assistant', content: 'Response' });

      // History should be unchanged
      expect(history.length).toBe(1);
      expect(history.toMessages()).toEqual([{ role: 'user', content: 'Test' }]);
    });
  });

  describe('toMessages', () => {
    it('should return defensive copy', () => {
      const history = ConversationHistory.empty()
        .append({ role: 'user', content: 'Hello' })
        .append({ role: 'assistant', content: 'Hi' });

      const messages1 = history.toMessages();
      const messages2 = history.toMessages();

      // Should be different array instances
      expect(messages1).not.toBe(messages2);

      // But with same content
      expect(messages1).toEqual(messages2);

      // Mutating returned array should not affect history
      messages1.push({ role: 'user', content: 'Extra' });
      expect(history.length).toBe(2); // Unchanged
    });
  });

  describe('immutability', () => {
    it('should not allow external modification of messages', () => {
      const history = ConversationHistory.empty()
        .append({ role: 'user', content: 'Hello' });

      const messages = history.toMessages();
      messages.push({ role: 'assistant', content: 'Hacked' });

      // Original history unchanged
      expect(history.length).toBe(1);
      expect(history.toMessages()).toEqual([{ role: 'user', content: 'Hello' }]);
    });

    it('should be safe to chain operations', () => {
      const history = ConversationHistory.empty()
        .append({ role: 'user', content: 'A' })
        .append({ role: 'assistant', content: 'B' })
        .truncate(1)
        .append({ role: 'user', content: 'C' });

      expect(history.length).toBe(2);
      expect(history.toMessages()).toEqual([
        { role: 'assistant', content: 'B' },
        { role: 'user', content: 'C' },
      ]);
    });
  });
});
