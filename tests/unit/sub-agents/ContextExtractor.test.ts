/**
 * Unit tests for ContextExtractor
 * 
 * Tests structured extraction for fork context:
 * - Schema validation
 * - Lossless extraction (no interpretation)
 * - Verbatim message preservation
 * - Formatting for agent consumption
 */

import { describe, it, expect } from '@jest/globals';
import { ContextExtractor } from '../../../src/agent/sub-agents/ContextExtractor.js';
import { SessionMessage } from '../../../src/agent/sub-agents/fork-types.js';

describe('ContextExtractor', () => {
  describe('Structured Extraction', () => {
    it('should extract decisions from conversation', async () => {
      const messages: SessionMessage[] = [
        { role: 'user', content: 'Should we use Rust or Go?' },
        { role: 'assistant', content: 'Both are good. What are your constraints?' },
        { role: 'user', content: "Let's go with Rust for memory safety and performance." },
        { role: 'assistant', content: 'Good choice. Rust gives you compile-time guarantees.' },
        { role: 'user', content: 'When should we start coding?' },
      ];

      const mockLLM = async (prompt: string) => {
        return JSON.stringify({
          subject: { name: 'Language Selection', description: 'Choosing between Rust and Go' },
          decisions: [
            { what: 'Use Rust', rationale: 'Memory safety and performance', alternatives: 'Go' },
          ],
          constraints: [],
          assumptions: [],
          tasks: { open: [], completed: [] },
          technical: {},
          facts: [],
        });
      };

      const extracted = await ContextExtractor.extract(messages, mockLLM);

      expect(extracted.decisions).toHaveLength(1);
      expect(extracted.decisions[0].what).toBe('Use Rust');
      expect(extracted.decisions[0].rationale).toBe('Memory safety and performance');
      expect(extracted.recentMessages).toHaveLength(5); // Last 5 kept verbatim
    });

    it('should extract technical details (schemas, APIs, bugs)', async () => {
      const messages: SessionMessage[] = [
        { role: 'user', content: 'We have 3 tables: users (id, name, email), posts (id, user_id, title), comments (id, post_id, user_id, content)' },
        { role: 'assistant', content: 'Got it. Standard blog schema.' },
        { role: 'user', content: "There's a bug - posts table is missing CASCADE delete on user_id" },
        { role: 'assistant', content: 'That will leave orphaned posts. Need to fix that.' },
        { role: 'user', content: 'How should we fix it?' },
      ];

      const mockLLM = async (prompt: string) => {
        return JSON.stringify({
          decisions: [],
          constraints: [],
          assumptions: [],
          tasks: { open: [], completed: [] },
          technical: {
            schemas: [
              { name: 'users', fields: ['id', 'name', 'email'] },
              { name: 'posts', fields: ['id', 'user_id', 'title'] },
              { name: 'comments', fields: ['id', 'post_id', 'user_id', 'content'] },
            ],
            bugs: [
              { description: 'posts table missing CASCADE delete on user_id', status: 'open' },
            ],
          },
          facts: [],
        });
      };

      const extracted = await ContextExtractor.extract(messages, mockLLM);

      expect(extracted.technical.schemas).toHaveLength(3);
      expect(extracted.technical.schemas![0].name).toBe('users');
      expect(extracted.technical.bugs).toHaveLength(1);
      expect(extracted.technical.bugs![0].description).toContain('CASCADE delete');
    });

    it('should extract constraints and open tasks', async () => {
      const messages: SessionMessage[] = [
        { role: 'user', content: 'The API must handle 1000 req/sec minimum' },
        { role: 'assistant', content: 'Performance constraint noted.' },
        { role: 'user', content: 'We need to implement rate limiting and caching' },
        { role: 'assistant', content: 'Rate limiting should come first as a blocker.' },
        { role: 'user', content: "Let's start with rate limiting" },
      ];

      const mockLLM = async (prompt: string) => {
        return JSON.stringify({
          decisions: [],
          constraints: [
            { type: 'performance', description: 'Must handle 1000 req/sec minimum' },
          ],
          assumptions: [],
          tasks: {
            open: [
              { task: 'Implement rate limiting', priority: 'high' },
              { task: 'Implement caching', priority: 'medium', blockers: ['rate limiting'] },
            ],
            completed: [],
          },
          technical: {},
          facts: [],
        });
      };

      const extracted = await ContextExtractor.extract(messages, mockLLM);

      expect(extracted.constraints).toHaveLength(1);
      expect(extracted.constraints[0].type).toBe('performance');
      expect(extracted.tasks.open).toHaveLength(2);
      expect(extracted.tasks.open[0].priority).toBe('high');
      expect(extracted.tasks.open[1].blockers).toContain('rate limiting');
    });

    it('should keep last 5 messages verbatim', async () => {
      const messages: SessionMessage[] = Array.from({ length: 10 }, (_, i) => ({
        role: i % 2 === 0 ? ('user' as const) : ('assistant' as const),
        content: `Message ${i + 1}`,
      }));

      const mockLLM = async (prompt: string) => {
        return JSON.stringify({
          decisions: [],
          constraints: [],
          assumptions: [],
          tasks: { open: [], completed: [] },
          technical: {},
          facts: [],
        });
      };

      const extracted = await ContextExtractor.extract(messages, mockLLM);

      // Should have last 5 messages verbatim
      expect(extracted.recentMessages).toHaveLength(5);
      expect(extracted.recentMessages[0].content).toBe('Message 6');
      expect(extracted.recentMessages[4].content).toBe('Message 10');
    });

    it('should handle short conversations without extraction', async () => {
      const messages: SessionMessage[] = [
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi there!' },
      ];

      const mockLLM = async (prompt: string) => {
        throw new Error('Should not call LLM for short conversations');
      };

      const extracted = await ContextExtractor.extract(messages, mockLLM);

      // Should return empty structure + verbatim messages
      expect(extracted.decisions).toHaveLength(0);
      expect(extracted.recentMessages).toHaveLength(2);
    });

    it('should handle JSON parsing failures gracefully', async () => {
      const messages: SessionMessage[] = Array.from({ length: 6 }, (_, i) => ({
        role: i % 2 === 0 ? ('user' as const) : ('assistant' as const),
        content: `Message ${i + 1}`,
      }));

      const mockLLM = async (prompt: string) => {
        return 'INVALID JSON {{{'; // Malformed response
      };

      const extracted = await ContextExtractor.extract(messages, mockLLM);

      // Should return empty structure but still include verbatim messages
      expect(extracted.decisions).toHaveLength(0);
      expect(extracted.recentMessages).toHaveLength(5);
    });
  });

  describe('Formatting', () => {
    it('should format extracted context with all sections', () => {
      const context = {
        subject: { name: 'Aurora Project', description: 'Rust web framework', status: 'v0.3.0' },
        decisions: [
          { what: 'Use tokio for async runtime', rationale: 'Better ecosystem support' },
        ],
        constraints: [
          { type: 'technical' as const, description: 'Must compile on stable Rust' },
        ],
        assumptions: ['Users have Rust 1.70+ installed'],
        tasks: {
          open: [{ task: 'Write documentation', priority: 'high' as const }],
          completed: ['Setup CI/CD'],
        },
        technical: {
          dependencies: ['tokio', 'serde'],
        },
        facts: [
          { category: 'Version', value: 'v0.3.0' },
        ],
        recentMessages: [
          { role: 'user' as const, content: 'What version are we on?' },
          { role: 'assistant' as const, content: 'Version 0.3.0' },
        ],
      };

      const formatted = ContextExtractor.format(context);

      expect(formatted).toContain('**Subject:** Aurora Project');
      expect(formatted).toContain('**Status:** v0.3.0');
      expect(formatted).toContain('**Decisions Made:**');
      expect(formatted).toContain('Use tokio for async runtime');
      expect(formatted).toContain('**Constraints:**');
      expect(formatted).toContain('[technical] Must compile on stable Rust');
      expect(formatted).toContain('**Open Tasks:**');
      expect(formatted).toContain('Write documentation [high]');
      expect(formatted).toContain('**Technical Details:**');
      expect(formatted).toContain('Dependencies: tokio, serde');
      expect(formatted).toContain('**Recent Conversation (verbatim):**');
      expect(formatted).toContain('[USER]: What version are we on?');
    });

    it('should handle empty extracted context', () => {
      const context = {
        decisions: [],
        constraints: [],
        assumptions: [],
        tasks: { open: [], completed: [] },
        technical: {},
        facts: [],
        recentMessages: [
          { role: 'user' as const, content: 'Hello' },
        ],
      };

      const formatted = ContextExtractor.format(context);

      // Should only contain recent messages
      expect(formatted).toContain('**Recent Conversation (verbatim):**');
      expect(formatted).toContain('[USER]: Hello');
      // Should NOT contain empty sections
      expect(formatted).not.toContain('**Decisions Made:**');
      expect(formatted).not.toContain('**Constraints:**');
    });
  });
});
