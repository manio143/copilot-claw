/**
 * SessionTranscript.test.ts
 * 
 * Unit tests for SessionTranscript value object
 */

import { SessionTranscript, TranscriptEntry } from '../../../src/agent/domain/value-objects/SessionTranscript.js';

describe('SessionTranscript', () => {
  describe('Construction', () => {
    it('should create empty transcript', () => {
      const transcript = SessionTranscript.empty();
      expect(transcript.isEmpty()).toBe(true);
      expect(transcript.length).toBe(0);
      expect(transcript.getEntries()).toEqual([]);
    });

    it('should create transcript from entries', () => {
      const entries: TranscriptEntry[] = [
        { type: 'user_message', content: 'Hello', timestamp: '2024-01-01T00:00:00.000Z' },
        { type: 'assistant_message', content: 'Hi there!', timestamp: '2024-01-01T00:00:01.000Z' }
      ];
      
      const transcript = SessionTranscript.from(entries);
      expect(transcript.isEmpty()).toBe(false);
      expect(transcript.length).toBe(2);
      expect(transcript.getEntries()).toEqual(entries);
    });
  });

  describe('Immutability', () => {
    it('should return new instance when appending', () => {
      const original = SessionTranscript.empty();
      const entry: TranscriptEntry = { 
        type: 'user_message', 
        content: 'Hello', 
        timestamp: '2024-01-01T00:00:00.000Z' 
      };
      
      const updated = original.append(entry);
      
      expect(original).not.toBe(updated);
      expect(original.length).toBe(0);
      expect(updated.length).toBe(1);
    });

    it('should return defensive copy of entries', () => {
      const entry: TranscriptEntry = { 
        type: 'user_message', 
        content: 'Hello', 
        timestamp: '2024-01-01T00:00:00.000Z' 
      };
      
      const transcript = SessionTranscript.empty().append(entry);
      const entries1 = transcript.getEntries();
      const entries2 = transcript.getEntries();
      
      expect(entries1).not.toBe(entries2);
      expect(entries1).toEqual(entries2);
      
      // Mutating returned array should not affect transcript
      entries1.push({ 
        type: 'system_message', 
        content: 'Test', 
        timestamp: '2024-01-01T00:00:02.000Z' 
      });
      expect(transcript.getEntries()).toEqual([entry]);
    });
  });

  describe('Message Conversion', () => {
    it('should convert to messages correctly', () => {
      let transcript = SessionTranscript.empty();
      
      transcript = transcript.append({ 
        type: 'user_message', 
        content: 'Hello', 
        timestamp: '2024-01-01T00:00:00.000Z' 
      });
      transcript = transcript.append({ 
        type: 'assistant_message', 
        content: 'Hi there!', 
        timestamp: '2024-01-01T00:00:01.000Z' 
      });
      transcript = transcript.append({ 
        type: 'system_message', 
        content: 'System message', 
        timestamp: '2024-01-01T00:00:02.000Z' 
      });
      
      const messages = transcript.toMessages();
      
      expect(messages).toEqual([
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi there!' },
        { role: 'system', content: 'System message' }
      ]);
    });

    it('should skip reasoning and tool_start entries in message conversion', () => {
      let transcript = SessionTranscript.empty();
      
      transcript = transcript.append({ 
        type: 'user_message', 
        content: 'Hello', 
        timestamp: '2024-01-01T00:00:00.000Z' 
      });
      transcript = transcript.append({ 
        type: 'assistant_reasoning', 
        content: 'Let me think...', 
        timestamp: '2024-01-01T00:00:01.000Z' 
      });
      transcript = transcript.append({ 
        type: 'tool_start', 
        toolCallId: 'call-1', 
        toolName: 'read_file', 
        arguments: { path: 'test.txt' }, 
        timestamp: '2024-01-01T00:00:02.000Z' 
      });
      transcript = transcript.append({ 
        type: 'assistant_message', 
        content: 'Done!', 
        timestamp: '2024-01-01T00:00:03.000Z' 
      });
      
      const messages = transcript.toMessages();
      
      expect(messages).toEqual([
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Done!' }
      ]);
    });

    it('should include successful tool completions as system messages', () => {
      let transcript = SessionTranscript.empty();
      
      transcript = transcript.append({ 
        type: 'tool_complete', 
        toolCallId: 'call-1', 
        success: true, 
        result: 'File contents here', 
        timestamp: '2024-01-01T00:00:00.000Z' 
      });
      transcript = transcript.append({ 
        type: 'tool_complete', 
        toolCallId: 'call-2', 
        success: false, 
        result: 'Error occurred', 
        timestamp: '2024-01-01T00:00:01.000Z' 
      });
      
      const messages = transcript.toMessages();
      
      expect(messages).toEqual([
        { role: 'system', content: 'Tool execution result: File contents here' }
      ]);
    });
  });

  describe('Context Filtering', () => {
    it('should return relevant entries for fork context', () => {
      let transcript = SessionTranscript.empty();
      
      transcript = transcript.append({ 
        type: 'user_message', 
        content: 'Hello', 
        timestamp: '2024-01-01T00:00:00.000Z' 
      });
      transcript = transcript.append({ 
        type: 'assistant_message', 
        content: 'Hi!', 
        toolCalls: [{ toolCallId: 'call-1', name: 'read_file', arguments: { path: 'test.txt' } }],
        timestamp: '2024-01-01T00:00:01.000Z' 
      });
      transcript = transcript.append({ 
        type: 'assistant_reasoning', 
        content: 'Let me think...', 
        timestamp: '2024-01-01T00:00:02.000Z' 
      });
      transcript = transcript.append({ 
        type: 'tool_start', 
        toolCallId: 'call-1', 
        toolName: 'read_file', 
        arguments: { path: 'test.txt' }, 
        timestamp: '2024-01-01T00:00:03.000Z' 
      });
      transcript = transcript.append({ 
        type: 'tool_complete', 
        toolCallId: 'call-1', 
        success: true, 
        result: 'File contents', 
        timestamp: '2024-01-01T00:00:04.000Z' 
      });
      transcript = transcript.append({ 
        type: 'system_message', 
        content: 'Tool results processed', 
        timestamp: '2024-01-01T00:00:05.000Z' 
      });
      
      const contextEntries = transcript.forContext();
      
      expect(contextEntries).toHaveLength(5);
      expect(contextEntries.map(e => e.type)).toEqual([
        'user_message',
        'assistant_message', 
        'assistant_reasoning',
        'tool_start',
        'system_message'
      ]);
      
      // Should exclude tool_complete
      expect(contextEntries.find(e => e.type === 'tool_complete')).toBeUndefined();
    });

    it('should handle empty transcript in context filtering', () => {
      const transcript = SessionTranscript.empty();
      const contextEntries = transcript.forContext();
      
      expect(contextEntries).toEqual([]);
    });
  });

  describe('Append Chain', () => {
    it('should support method chaining', () => {
      const transcript = SessionTranscript.empty()
        .append({ 
          type: 'user_message', 
          content: 'Hello', 
          timestamp: '2024-01-01T00:00:00.000Z' 
        })
        .append({ 
          type: 'assistant_message', 
          content: 'Hi there!', 
          timestamp: '2024-01-01T00:00:01.000Z' 
        })
        .append({ 
          type: 'system_message', 
          content: 'System note', 
          timestamp: '2024-01-01T00:00:02.000Z' 
        });
      
      expect(transcript.length).toBe(3);
      expect(transcript.getEntries()[0].type).toBe('user_message');
      expect(transcript.getEntries()[1].type).toBe('assistant_message');
      expect(transcript.getEntries()[2].type).toBe('system_message');
    });
  });

  describe('Tool Call Handling', () => {
    it('should handle assistant messages with tool calls', () => {
      const transcript = SessionTranscript.empty().append({ 
        type: 'assistant_message', 
        content: 'I need to read a file', 
        toolCalls: [
          { toolCallId: 'call-1', name: 'read_file', arguments: { path: 'test.txt' } },
          { toolCallId: 'call-2', name: 'write_file', arguments: { path: 'output.txt', content: 'test' } }
        ],
        timestamp: '2024-01-01T00:00:00.000Z' 
      });
      
      const entries = transcript.getEntries();
      expect(entries[0].type).toBe('assistant_message');
      
      const assistantEntry = entries[0] as Extract<TranscriptEntry, { type: 'assistant_message' }>;
      expect(assistantEntry.toolCalls).toHaveLength(2);
      expect(assistantEntry.toolCalls![0].name).toBe('read_file');
      expect(assistantEntry.toolCalls![1].name).toBe('write_file');
    });

    it('should handle tool execution lifecycle', () => {
      let transcript = SessionTranscript.empty();
      
      // Tool start
      transcript = transcript.append({ 
        type: 'tool_start', 
        toolCallId: 'call-1', 
        toolName: 'read_file', 
        arguments: { path: 'test.txt' }, 
        timestamp: '2024-01-01T00:00:00.000Z' 
      });
      
      // Tool completion
      transcript = transcript.append({ 
        type: 'tool_complete', 
        toolCallId: 'call-1', 
        success: true, 
        result: 'File content here', 
        timestamp: '2024-01-01T00:00:01.000Z' 
      });
      
      const entries = transcript.getEntries();
      expect(entries).toHaveLength(2);
      
      const startEntry = entries[0] as Extract<TranscriptEntry, { type: 'tool_start' }>;
      expect(startEntry.toolCallId).toBe('call-1');
      expect(startEntry.toolName).toBe('read_file');
      
      const completeEntry = entries[1] as Extract<TranscriptEntry, { type: 'tool_complete' }>;
      expect(completeEntry.toolCallId).toBe('call-1');
      expect(completeEntry.success).toBe(true);
      expect(completeEntry.result).toBe('File content here');
    });
  });
});