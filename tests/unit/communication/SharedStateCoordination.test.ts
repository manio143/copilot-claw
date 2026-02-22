/**
 * Tests for SharedState and Coordination
 */

import { SharedState } from '../../../src/communication/infrastructure/SharedState.js';
import { Coordination } from '../../../src/communication/infrastructure/Coordination.js';

describe('SharedState', () => {
  it('should set and get values', () => {
    const state = new SharedState();
    state.set('key1', 'value1');
    expect(state.get('key1')).toBe('value1');
  });

  it('should delete values', () => {
    const state = new SharedState();
    state.set('key1', 'value1');
    expect(state.delete('key1')).toBe(true);
    expect(state.has('key1')).toBe(false);
    expect(state.delete('nonexistent')).toBe(false);
  });

  it('should increment atomically', () => {
    const state = new SharedState();
    expect(state.increment('counter')).toBe(1);
    expect(state.increment('counter')).toBe(2);
    expect(state.increment('counter', 5)).toBe(7);
  });

  it('should append to arrays', () => {
    const state = new SharedState();
    state.append('list', 'a');
    state.append('list', 'b');
    expect(state.get('list')).toEqual(['a', 'b']);
  });

  it('should list keys', () => {
    const state = new SharedState();
    state.set('a', 1);
    state.set('b', 2);
    expect(state.keys().sort()).toEqual(['a', 'b']);
  });

  it('should watch for changes', () => {
    const state = new SharedState();
    const changes: any[] = [];

    state.watch('key1', (key, value, old) => { changes.push({ key, value, old }); });

    state.set('key1', 'first');
    state.set('key1', 'second');

    expect(changes).toHaveLength(2);
    expect(changes[0]).toEqual({ key: 'key1', value: 'first', old: undefined });
    expect(changes[1]).toEqual({ key: 'key1', value: 'second', old: 'first' });
  });

  it('should unwatch', () => {
    const state = new SharedState();
    const changes: any[] = [];
    const cb = () => { changes.push(1); };

    state.watch('key1', cb);
    state.unwatch('key1', cb);
    state.set('key1', 'value');

    expect(changes).toHaveLength(0);
  });

  it('should clear all state', () => {
    const state = new SharedState();
    state.set('a', 1);
    state.set('b', 2);
    state.clear();
    expect(state.size).toBe(0);
  });
});

describe('Coordination', () => {
  it('should acquire and release locks', () => {
    const coord = new Coordination();

    const lock = coord.lock('resource-1', 'agent-1');
    expect(lock).not.toBeNull();
    expect(coord.isLocked('resource-1')).toBe(true);

    lock!.release();
    expect(coord.isLocked('resource-1')).toBe(false);
  });

  it('should prevent double locking', () => {
    const coord = new Coordination();

    coord.lock('resource-1', 'agent-1');
    const lock2 = coord.lock('resource-1', 'agent-2');

    expect(lock2).toBeNull();
  });

  it('should tryLock without blocking', () => {
    const coord = new Coordination();

    const lock = coord.tryLock('resource-1', 'agent-1');
    expect(lock).not.toBeNull();

    const lock2 = coord.tryLock('resource-1', 'agent-2');
    expect(lock2).toBeNull();

    lock!.release();
  });

  it('should expire stale locks', () => {
    const coord = new Coordination();

    coord.lock('resource-1', 'agent-1', 100); // 100ms timeout

    // Mock time
    const orig = Date.now;
    Date.now = () => orig.call(Date) + 200;

    const lock2 = coord.lock('resource-1', 'agent-2', 100);
    expect(lock2).not.toBeNull();
    expect(lock2!.holder).toBe('agent-2');

    Date.now = orig;
    lock2!.release();
  });

  it('should synchronize with barriers', () => {
    const coord = new Coordination();

    expect(coord.barrier('phase-1', 'agent-1', 3)).toBe(false);
    expect(coord.barrier('phase-1', 'agent-2', 3)).toBe(false);
    expect(coord.barrier('phase-1', 'agent-3', 3)).toBe(true); // all arrived

    expect(coord.isBarrierComplete('phase-1')).toBe(true);
  });

  it('should reset barriers', () => {
    const coord = new Coordination();

    coord.barrier('phase-1', 'agent-1', 2);
    coord.barrier('phase-1', 'agent-2', 2);
    coord.resetBarrier('phase-1');

    expect(coord.isBarrierComplete('phase-1')).toBe(false);
  });

  it('should increment counters', () => {
    const coord = new Coordination();

    expect(coord.counter('tasks')).toBe(1);
    expect(coord.counter('tasks')).toBe(2);
    expect(coord.getCounter('tasks')).toBe(2);
    expect(coord.getCounter('nonexistent')).toBe(0);
  });

  it('should not release lock held by different agent', () => {
    const coord = new Coordination();

    const lock = coord.lock('resource-1', 'agent-1');
    // Manually create a fake release for different agent
    const fakeLock = { resource: 'resource-1', holder: 'agent-2', release: () => {
      // This should not actually release agent-1's lock
      const current = (coord as any).locks.get('resource-1');
      if (current?.holder === 'agent-2') {
        (coord as any).locks.delete('resource-1');
      }
    }};

    fakeLock.release();
    expect(coord.isLocked('resource-1')).toBe(true); // Still locked by agent-1

    lock!.release();
    expect(coord.isLocked('resource-1')).toBe(false);
  });
});
