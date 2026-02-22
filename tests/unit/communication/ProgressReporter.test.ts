/**
 * Tests for ProgressReporter
 */

import { ProgressReporter, ProgressUpdate } from '../../../src/communication/infrastructure/ProgressReporter.js';
import { AgentStateManager } from '../../../src/communication/infrastructure/AgentStateManager.js';
import { MessageBroker } from '../../../src/communication/infrastructure/MessageBroker.js';

const mockLogger = {
  info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn(),
};

describe('ProgressReporter', () => {
  let broker: MessageBroker;
  let stateManager: AgentStateManager;
  let reporter: ProgressReporter;

  beforeEach(() => {
    jest.clearAllMocks();
    broker = new MessageBroker(mockLogger as any);
    stateManager = new AgentStateManager(mockLogger as any);
    reporter = new ProgressReporter(broker, stateManager, mockLogger as any, { minIntervalMs: 0 });

    stateManager.register('child-1');
    broker.registerRelationship('child-1', 'parent-1');
  });

  it('should report progress and update state', async () => {
    const reported = await reporter.report('child-1', {
      progress: 0.5,
      message: 'Halfway done',
      isComplete: false,
    });

    expect(reported).toBe(true);
    expect(stateManager.getState('child-1')!.progress).toBe(0.5);
  });

  it('should send progress to parent via broker', async () => {
    const received: any[] = [];
    broker.subscribe('parent-1', (msg) => { received.push(msg); });

    await reporter.report('child-1', {
      progress: 0.75,
      message: 'Almost done',
      isComplete: false,
    });

    expect(received).toHaveLength(1);
    expect(received[0].type).toBe('progress');
    const content = JSON.parse(received[0].content);
    expect(content.progress).toBe(0.75);
  });

  it('should notify subscribers', async () => {
    const updates: ProgressUpdate[] = [];
    reporter.subscribe('child-1', (_id: string, update: ProgressUpdate) => { updates.push(update); });

    await reporter.report('child-1', {
      progress: 0.3,
      message: 'Working...',
      isComplete: false,
    });

    expect(updates).toHaveLength(1);
    expect(updates[0].progress).toBe(0.3);
  });

  it('should mark completed on final update', async () => {
    await reporter.report('child-1', {
      progress: 1.0,
      message: 'Done!',
      isComplete: true,
    });

    expect(stateManager.getState('child-1')!.status).toBe('completed');
    expect(stateManager.getState('child-1')!.progress).toBe(1.0);
  });

  it('should throttle rapid updates', async () => {
    const throttled = new ProgressReporter(broker, stateManager, mockLogger as any, { minIntervalMs: 10000 });

    const r1 = await throttled.report('child-1', { progress: 0.1, message: '1', isComplete: false });
    const r2 = await throttled.report('child-1', { progress: 0.2, message: '2', isComplete: false });

    expect(r1).toBe(true);
    expect(r2).toBe(false); // throttled
  });

  it('should not throttle completion updates', async () => {
    const throttled = new ProgressReporter(broker, stateManager, mockLogger as any, { minIntervalMs: 10000 });

    await throttled.report('child-1', { progress: 0.1, message: '1', isComplete: false });
    const r2 = await throttled.report('child-1', { progress: 1.0, message: 'done', isComplete: true });

    expect(r2).toBe(true);
  });

  it('should include partial results', async () => {
    const received: any[] = [];
    broker.subscribe('parent-1', (msg) => { received.push(msg); });

    await reporter.report('child-1', {
      progress: 0.5,
      message: 'Found issues',
      partialResult: { findings: 3, critical: 1 },
      isComplete: false,
    });

    const content = JSON.parse(received[0].content);
    expect(content.partialResult).toEqual({ findings: 3, critical: 1 });
  });

  it('should unsubscribe', async () => {
    const updates: ProgressUpdate[] = [];
    const cb = (_id: string, update: ProgressUpdate) => { updates.push(update); };
    reporter.subscribe('child-1', cb);
    reporter.unsubscribe('child-1', cb);

    await reporter.report('child-1', { progress: 0.5, message: 'test', isComplete: false });
    expect(updates).toHaveLength(0);
  });

  it('should get last progress', async () => {
    expect(reporter.getLastProgress('child-1')).toBeUndefined();

    await reporter.report('child-1', { progress: 0.6, message: 'test', isComplete: false });
    expect(reporter.getLastProgress('child-1')).toBe(0.6);
  });
});
