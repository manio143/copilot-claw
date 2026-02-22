/**
 * Tests for AgentStateManager
 */

import { AgentStateManager } from '../../../src/communication/infrastructure/AgentStateManager.js';
import type { AgentState } from '../../../src/communication/domain/AgentState.js';

const mockLogger = {
  info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn(),
};

describe('AgentStateManager', () => {
  beforeEach(() => jest.clearAllMocks());

  it('should register and get agent state', () => {
    const mgr = new AgentStateManager(mockLogger as any);
    mgr.register('agent-1');

    const state = mgr.getState('agent-1');
    expect(state).toBeDefined();
    expect(state!.status).toBe('spawning');
    expect(state!.health).toBe('healthy');
    expect(state!.metrics.tokensUsed).toBe(0);
  });

  it('should update status', () => {
    const mgr = new AgentStateManager(mockLogger as any);
    mgr.register('agent-1');

    mgr.setStatus('agent-1', 'thinking', 'Analyzing code');

    const state = mgr.getState('agent-1')!;
    expect(state.status).toBe('thinking');
    expect(state.currentAction).toBe('Analyzing code');
  });

  it('should record tool calls', () => {
    const mgr = new AgentStateManager(mockLogger as any);
    mgr.register('agent-1');

    mgr.recordToolCall('agent-1', 'web_search');
    mgr.recordToolCall('agent-1', 'read_file');

    const state = mgr.getState('agent-1')!;
    expect(state.metrics.toolCallCount).toBe(2);
    expect(state.currentTool).toBe('read_file');
    expect(state.status).toBe('tool-calling');
  });

  it('should track errors and degrade health', () => {
    const mgr = new AgentStateManager(mockLogger as any);
    mgr.register('agent-1');

    mgr.recordError('agent-1', 'API timeout');
    expect(mgr.getState('agent-1')!.health).toBe('degraded');

    mgr.recordError('agent-1', 'API timeout 2');
    mgr.recordError('agent-1', 'API timeout 3');
    expect(mgr.getState('agent-1')!.health).toBe('error');
  });

  it('should set and clamp progress', () => {
    const mgr = new AgentStateManager(mockLogger as any);
    mgr.register('agent-1');

    mgr.setProgress('agent-1', 0.5);
    expect(mgr.getState('agent-1')!.progress).toBe(0.5);

    mgr.setProgress('agent-1', 1.5);
    expect(mgr.getState('agent-1')!.progress).toBe(1);

    mgr.setProgress('agent-1', -0.5);
    expect(mgr.getState('agent-1')!.progress).toBe(0);
  });

  it('should notify watchers on state change', () => {
    const mgr = new AgentStateManager(mockLogger as any);
    const changes: AgentState[] = [];

    mgr.register('agent-1');
    mgr.watch('agent-1', (_id: string, state: AgentState) => { changes.push(state); });

    mgr.setStatus('agent-1', 'thinking');

    // register + setStatus = 1 from watch (register happened before watch)
    expect(changes).toHaveLength(1);
    expect(changes[0].status).toBe('thinking');
  });

  it('should notify global watchers', () => {
    const mgr = new AgentStateManager(mockLogger as any);
    const changes: string[] = [];

    mgr.watchAll((id: string) => { changes.push(id); });

    mgr.register('agent-1');
    mgr.register('agent-2');

    expect(changes).toEqual(['agent-1', 'agent-2']);
  });

  it('should get all states', () => {
    const mgr = new AgentStateManager(mockLogger as any);
    mgr.register('agent-1');
    mgr.register('agent-2');

    const all = mgr.getAllStates();
    expect(all.size).toBe(2);
  });

  it('should unregister agent', () => {
    const mgr = new AgentStateManager(mockLogger as any);
    mgr.register('agent-1');
    mgr.unregister('agent-1');

    expect(mgr.getState('agent-1')).toBeUndefined();
  });

  it('should update metrics', () => {
    const mgr = new AgentStateManager(mockLogger as any);
    mgr.register('agent-1');

    mgr.updateMetrics('agent-1', { tokensUsed: 5000, costEstimate: 0.05 });

    const state = mgr.getState('agent-1')!;
    expect(state.metrics.tokensUsed).toBe(5000);
    expect(state.metrics.costEstimate).toBe(0.05);
  });

  it('should detect degraded health on idle timeout', () => {
    const mgr = new AgentStateManager(mockLogger as any, { maxErrors: 20, idleTimeoutMs: 100 });
    mgr.register('agent-1');
    mgr.setStatus('agent-1', 'thinking');

    // Mock time passage
    const orig = Date.now;
    Date.now = () => orig.call(Date) + 200;

    expect(mgr.checkHealth('agent-1')).toBe('degraded');

    Date.now = orig;
  });

  it('should cap error history', () => {
    const mgr = new AgentStateManager(mockLogger as any, { maxErrors: 3, idleTimeoutMs: 600000 });
    mgr.register('agent-1');

    for (let i = 0; i < 5; i++) {
      mgr.recordError('agent-1', `error ${i}`);
    }

    expect(mgr.getState('agent-1')!.errors).toHaveLength(3);
    expect(mgr.getState('agent-1')!.errors[0]).toBe('error 2');
  });
});
