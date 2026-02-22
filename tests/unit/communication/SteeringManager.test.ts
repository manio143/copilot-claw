/**
 * Tests for SteeringManager
 */

import { SteeringManager } from '../../../src/communication/infrastructure/SteeringManager.js';

const mockLogger = {
  info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn(),
};

describe('SteeringManager', () => {
  beforeEach(() => jest.clearAllMocks());

  it('should inject and consume messages', () => {
    const mgr = new SteeringManager(mockLogger as any);

    mgr.inject('agent-1', 'focus on security');

    expect(mgr.hasPending('agent-1')).toBe(true);

    const consumed = mgr.consume('agent-1');
    expect(consumed).toHaveLength(1);
    expect(consumed[0].message).toBe('focus on security');
    expect(consumed[0].status).toBe('delivered');

    expect(mgr.hasPending('agent-1')).toBe(false);
  });

  it('should prioritize interrupt injections', () => {
    const mgr = new SteeringManager(mockLogger as any);

    mgr.inject('agent-1', 'normal msg', { priority: 'normal' });
    mgr.inject('agent-1', 'urgent msg', { priority: 'interrupt' });

    const consumed = mgr.consume('agent-1');
    expect(consumed[0].message).toBe('urgent msg');
    expect(consumed[1].message).toBe('normal msg');
  });

  it('should filter by tool', () => {
    const mgr = new SteeringManager(mockLogger as any);

    mgr.inject('agent-1', 'after web search', { toolFilter: ['web_search'] });
    mgr.inject('agent-1', 'any tool');

    // Consume with different tool - should only get unfiltered
    const consumed = mgr.consume('agent-1', 'read_file');
    expect(consumed).toHaveLength(1);
    expect(consumed[0].message).toBe('any tool');

    // Now with matching tool
    const consumed2 = mgr.consume('agent-1', 'web_search');
    expect(consumed2).toHaveLength(1);
    expect(consumed2[0].message).toBe('after web search');
  });

  it('should pause and resume agents', () => {
    const mgr = new SteeringManager(mockLogger as any);

    expect(mgr.isPaused('agent-1')).toBe(false);

    mgr.pause('agent-1');
    expect(mgr.isPaused('agent-1')).toBe(true);

    mgr.resume('agent-1');
    expect(mgr.isPaused('agent-1')).toBe(false);
  });

  it('should enforce max pending limit', () => {
    const mgr = new SteeringManager(mockLogger as any, { maxPendingPerAgent: 2, expiryMs: 300000 });

    mgr.inject('agent-1', 'msg 1');
    mgr.inject('agent-1', 'msg 2');
    mgr.inject('agent-1', 'msg 3'); // should drop msg 1

    const pending = mgr.getPending('agent-1');
    expect(pending).toHaveLength(2);
    expect(pending[0].message).toBe('msg 2');
    expect(pending[1].message).toBe('msg 3');
  });

  it('should expire old injections', () => {
    const mgr = new SteeringManager(mockLogger as any, { maxPendingPerAgent: 10, expiryMs: 100 });

    mgr.inject('agent-1', 'old msg');

    // Wait for expiry
    const orig = Date.now;
    Date.now = () => orig.call(Date) + 200;

    expect(mgr.hasPending('agent-1')).toBe(false);

    Date.now = orig;
  });

  it('should clear pending', () => {
    const mgr = new SteeringManager(mockLogger as any);

    mgr.inject('agent-1', 'msg');
    mgr.clearPending('agent-1');

    expect(mgr.hasPending('agent-1')).toBe(false);
  });

  it('should return empty when no pending', () => {
    const mgr = new SteeringManager(mockLogger as any);

    expect(mgr.hasPending('agent-1')).toBe(false);
    expect(mgr.consume('agent-1')).toHaveLength(0);
    expect(mgr.getPending('agent-1')).toHaveLength(0);
  });
});
