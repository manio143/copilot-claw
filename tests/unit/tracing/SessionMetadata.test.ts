/**
 * Tests for SessionMetadata entity
 */

import { describe, it, expect } from '@jest/globals';
import { SessionMetadata } from '../../../src/tracing/domain/entities/SessionMetadata.js';

describe('SessionMetadata', () => {
  const sessionId = 'a1b2c3d4-5678-9abc-def0-123456789abc';
  const model = 'gpt-5';

  describe('start', () => {
    it('creates metadata with session info', () => {
      const meta = SessionMetadata.start(sessionId, model);
      const json = meta.toJSON();

      expect(json.sessionId).toBe(sessionId);
      expect(json.model).toBe(model);
      expect(json.status).toBe('running');
      expect(json.parentSessionId).toBeNull();
    });

    it('records parent session ID when provided', () => {
      const parentId = 'parent-0000-0000-0000-000000000000';
      const meta = SessionMetadata.start(sessionId, model, parentId);
      const json = meta.toJSON();

      expect(json.parentSessionId).toBe(parentId);
    });

    it('initializes summary counters to zero', () => {
      const meta = SessionMetadata.start(sessionId, model);
      const json = meta.toJSON();

      expect(json.summary.messagesCount).toBe(0);
      expect(json.summary.toolCalls).toBe(0);
      expect(json.summary.errors).toBe(0);
      expect(json.summary.subAgentsSpawned).toBe(0);
    });

    it('sets startedAt timestamp', () => {
      const before = new Date().toISOString();
      const meta = SessionMetadata.start(sessionId, model);
      const after = new Date().toISOString();
      const json = meta.toJSON();

      expect(json.startedAt >= before).toBe(true);
      expect(json.startedAt <= after).toBe(true);
    });
  });

  describe('recording events', () => {
    it('increments message count', () => {
      const meta = SessionMetadata.start(sessionId, model);
      meta.recordMessage();
      meta.recordMessage();
      meta.recordMessage();

      expect(meta.toJSON().summary.messagesCount).toBe(3);
    });

    it('increments tool call count', () => {
      const meta = SessionMetadata.start(sessionId, model);
      meta.recordToolCall();
      meta.recordToolCall();

      expect(meta.toJSON().summary.toolCalls).toBe(2);
    });

    it('increments error count', () => {
      const meta = SessionMetadata.start(sessionId, model);
      meta.recordError();

      expect(meta.toJSON().summary.errors).toBe(1);
    });

    it('increments sub-agent spawn count', () => {
      const meta = SessionMetadata.start(sessionId, model);
      meta.recordSubAgentSpawn();

      expect(meta.toJSON().summary.subAgentsSpawned).toBe(1);
    });
  });

  describe('end', () => {
    it('sets status to completed', () => {
      const meta = SessionMetadata.start(sessionId, model);
      meta.end('completed');

      const json = meta.toJSON();
      expect(json.status).toBe('completed');
    });

    it('sets endedAt timestamp', () => {
      const meta = SessionMetadata.start(sessionId, model);
      meta.end('completed');

      const json = meta.toJSON();
      expect(json.endedAt).not.toBeNull();
    });

    it('calculates duration in milliseconds', () => {
      const meta = SessionMetadata.start(sessionId, model);
      // Small delay to get non-zero duration
      meta.end('completed');

      const json = meta.toJSON();
      expect(json.durationMs).toBeGreaterThanOrEqual(0);
    });

    it('sets error status', () => {
      const meta = SessionMetadata.start(sessionId, model);
      meta.end('error');

      expect(meta.toJSON().status).toBe('error');
    });

    it('sets aborted status', () => {
      const meta = SessionMetadata.start(sessionId, model);
      meta.end('aborted');

      expect(meta.toJSON().status).toBe('aborted');
    });
  });

  describe('toJSON', () => {
    it('returns complete JSON structure', () => {
      const meta = SessionMetadata.start(sessionId, model);
      meta.recordMessage();
      meta.recordToolCall();
      meta.end('completed');

      const json = meta.toJSON();

      expect(json).toEqual({
        sessionId,
        startedAt: expect.any(String),
        endedAt: expect.any(String),
        durationMs: expect.any(Number),
        model,
        parentSessionId: null,
        status: 'completed',
        summary: {
          messagesCount: 1,
          toolCalls: 1,
          errors: 0,
          subAgentsSpawned: 0,
        },
      });
    });

    it('returns null endedAt and durationMs when still running', () => {
      const meta = SessionMetadata.start(sessionId, model);
      const json = meta.toJSON();

      expect(json.endedAt).toBeNull();
      expect(json.durationMs).toBeNull();
    });
  });
});
