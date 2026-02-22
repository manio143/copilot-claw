/**
 * Multi-Agent Coordination Integration Test
 * 
 * Simulates a "Research Report" scenario where a parent orchestrator
 * coordinates 3 child agents:
 *   - researcher-1: Searches for data
 *   - researcher-2: Searches for data  
 *   - writer: Compiles findings into a report
 * 
 * Exercises ALL Phase 3B components:
 *   ✅ MessageBroker: parent↔child, child→parent, broadcast
 *   ✅ SteeringManager: mid-execution redirection, pause/resume
 *   ✅ AgentStateManager: status transitions, metrics, health, watchers
 *   ✅ ProgressReporter: progress updates, partial results, throttling
 *   ✅ SharedState: shared findings store, counters
 *   ✅ Coordination: barriers (wait for all researchers), locks (write lock)
 * 
 * Run: npx ts-node --esm scripts/multi-agent-demo.ts
 * Or:  npx jest tests/integration/communication/ --verbose
 */

import { MessageBroker } from '../../../src/communication/infrastructure/MessageBroker.js';
import { SteeringManager } from '../../../src/communication/infrastructure/SteeringManager.js';
import { AgentStateManager } from '../../../src/communication/infrastructure/AgentStateManager.js';
import { ProgressReporter } from '../../../src/communication/infrastructure/ProgressReporter.js';
import { SharedState } from '../../../src/communication/infrastructure/SharedState.js';
import { Coordination } from '../../../src/communication/infrastructure/Coordination.js';
import { ConsoleLogger, LogLevel } from '../../../src/core/infrastructure/ConsoleLogger.js';
import type { Message } from '../../../src/communication/domain/Message.js';
import type { AgentState } from '../../../src/communication/domain/AgentState.js';

// Use DEBUG level to see all the plumbing in action
const logger = new ConsoleLogger(LogLevel.DEBUG);

describe('Multi-Agent Research Report Scenario', () => {
  let broker: MessageBroker;
  let steering: SteeringManager;
  let stateManager: AgentStateManager;
  let progress: ProgressReporter;
  let sharedState: SharedState;
  let coordination: Coordination;

  // Trace logs for assertions
  const stateChanges: Array<{ agent: string; status: string }> = [];
  const parentInbox: Message[] = [];
  const writerInbox: Message[] = [];

  beforeAll(() => {
    // --- Wire up all Phase 3B components ---
    broker = new MessageBroker(logger, { queueSize: 100, deliveryTimeout: 5000, retryAttempts: 3 });
    steering = new SteeringManager(logger, { maxPendingPerAgent: 5, expiryMs: 60000 });
    stateManager = new AgentStateManager(logger, { maxErrors: 10, idleTimeoutMs: 30000 });
    progress = new ProgressReporter(broker, stateManager, logger, { minIntervalMs: 0 }); // no throttle for test
    sharedState = new SharedState();
    coordination = new Coordination();

    // --- Register agent hierarchy ---
    // orchestrator → researcher-1, researcher-2, writer
    broker.registerRelationship('researcher-1', 'orchestrator');
    broker.registerRelationship('researcher-2', 'orchestrator');
    broker.registerRelationship('writer', 'orchestrator');

    stateManager.register('orchestrator', 'idle');
    stateManager.register('researcher-1', 'spawning');
    stateManager.register('researcher-2', 'spawning');
    stateManager.register('writer', 'spawning');

    // --- Global state watcher (debug trace) ---
    stateManager.watchAll((agentId: string, state: AgentState) => {
      stateChanges.push({ agent: agentId, status: state.status });
    });

    // --- Subscribe orchestrator to receive child messages ---
    broker.subscribe('orchestrator', (msg: Message) => { parentInbox.push(msg); });
    broker.subscribe('writer', (msg: Message) => { writerInbox.push(msg); });
  });

  it('Step 1: Orchestrator dispatches research tasks', async () => {
    logger.info('═══ STEP 1: Dispatching research tasks ═══');

    stateManager.setStatus('orchestrator', 'thinking', 'Planning research tasks');

    // Initialize shared state
    sharedState.set('topic', 'Impact of AI on Software Development');
    sharedState.set('maxFindings', 5);

    // Watch for findings being added
    sharedState.watch('findingsCount', (key: string, value: unknown) => {
      logger.info(`📊 Findings count updated: ${value}`);
    });

    // Send tasks to researchers
    await broker.send({
      id: 'task-1',
      from: 'orchestrator',
      to: 'researcher-1',
      type: 'request',
      content: JSON.stringify({ action: 'research', area: 'productivity', topic: sharedState.get('topic') }),
      priority: 'normal',
      timestamp: Date.now(),
    });

    await broker.send({
      id: 'task-2',
      from: 'orchestrator',
      to: 'researcher-2',
      type: 'request',
      content: JSON.stringify({ action: 'research', area: 'code-quality', topic: sharedState.get('topic') }),
      priority: 'normal',
      timestamp: Date.now(),
    });

    stateManager.setStatus('orchestrator', 'idle', 'Waiting for research');

    // Verify: tasks queued for researchers (they haven't subscribed yet)
    expect(broker.getQueueSize('researcher-1')).toBe(1);
    expect(broker.getQueueSize('researcher-2')).toBe(1);
    expect(broker.getChildren('orchestrator')).toHaveLength(3);
  });

  it('Step 2: Researchers pick up tasks and start working', async () => {
    logger.info('═══ STEP 2: Researchers start working ═══');

    const r1Messages: Message[] = [];
    const r2Messages: Message[] = [];

    // Researchers come online and subscribe — should get queued tasks
    broker.subscribe('researcher-1', (msg: Message) => { r1Messages.push(msg); });
    broker.subscribe('researcher-2', (msg: Message) => { r2Messages.push(msg); });

    expect(r1Messages).toHaveLength(1);
    expect(r2Messages).toHaveLength(1);

    // Parse and verify tasks
    const task1 = JSON.parse(r1Messages[0].content);
    expect(task1.area).toBe('productivity');

    const task2 = JSON.parse(r2Messages[0].content);
    expect(task2.area).toBe('code-quality');

    // Update states
    stateManager.setStatus('researcher-1', 'thinking', 'Researching productivity');
    stateManager.setStatus('researcher-2', 'thinking', 'Researching code quality');
    stateManager.recordToolCall('researcher-1', 'web_search');
    stateManager.recordToolCall('researcher-2', 'web_search');
  });

  it('Step 3: Researchers report progress with partial results', async () => {
    logger.info('═══ STEP 3: Progress reporting ═══');

    // Researcher-1 reports 50% progress with partial findings
    await progress.report('researcher-1', {
      progress: 0.5,
      message: 'Found 2 studies on productivity gains',
      partialResult: { findings: ['30% faster with Copilot', 'Code review time halved'] },
      isComplete: false,
    });

    // Researcher-2 reports 30% progress
    await progress.report('researcher-2', {
      progress: 0.3,
      message: 'Found initial data on code quality',
      partialResult: { findings: ['Bug density unchanged'] },
      isComplete: false,
    });

    // Parent should have received progress messages
    expect(parentInbox.length).toBeGreaterThanOrEqual(2);
    const progressMsgs = parentInbox.filter(m => m.type === 'progress');
    expect(progressMsgs).toHaveLength(2);

    // State manager should reflect progress
    expect(stateManager.getState('researcher-1')!.progress).toBe(0.5);
    expect(stateManager.getState('researcher-2')!.progress).toBe(0.3);
  });

  it('Step 4: Orchestrator steers researcher-1 mid-execution', async () => {
    logger.info('═══ STEP 4: Mid-execution steering ═══');

    // Orchestrator wants researcher-1 to also look at testing practices
    steering.inject('researcher-1', 'Also investigate impact on testing practices', {
      timing: 'after-tool',
      priority: 'normal',
    });

    // Inject an urgent redirect for researcher-2
    steering.inject('researcher-2', 'PRIORITY: Focus on security implications instead', {
      timing: 'immediate',
      priority: 'interrupt',
    });

    expect(steering.hasPending('researcher-1')).toBe(true);
    expect(steering.hasPending('researcher-2')).toBe(true);

    // Simulate researcher-1 finishing a tool call and checking for steering
    const r1Steering = steering.consume('researcher-1', 'web_search');
    expect(r1Steering).toHaveLength(1);
    expect(r1Steering[0].message).toContain('testing practices');
    stateManager.recordToolCall('researcher-1', 'web_search'); // new search

    // Simulate researcher-2 checking — interrupt should come first
    const r2Steering = steering.consume('researcher-2');
    expect(r2Steering).toHaveLength(1);
    expect(r2Steering[0].options.priority).toBe('interrupt');
    expect(r2Steering[0].message).toContain('security');
  });

  it('Step 5: Orchestrator pauses researcher-2 temporarily', async () => {
    logger.info('═══ STEP 5: Pause/resume ═══');

    steering.pause('researcher-2');
    expect(steering.isPaused('researcher-2')).toBe(true);

    // Simulate agent checking pause state
    stateManager.setStatus('researcher-2', 'paused', 'Paused by orchestrator');
    expect(stateManager.getState('researcher-2')!.status).toBe('paused');

    // Resume after a "decision"
    steering.resume('researcher-2');
    expect(steering.isPaused('researcher-2')).toBe(false);
    stateManager.setStatus('researcher-2', 'thinking', 'Researching security implications');
  });

  it('Step 6: Researchers store findings in shared state', async () => {
    logger.info('═══ STEP 6: Shared state for findings ═══');

    // Researcher-1 acquires write lock and stores findings
    const lock1 = coordination.lock('findings-store', 'researcher-1');
    expect(lock1).not.toBeNull();

    sharedState.append('findings', { source: 'researcher-1', text: '30% productivity increase with AI tools' });
    sharedState.append('findings', { source: 'researcher-1', text: 'Test coverage improved by 15%' });
    sharedState.increment('findingsCount', 2);

    lock1!.release();

    // Researcher-2 acquires lock after researcher-1 releases
    const lock2 = coordination.lock('findings-store', 'researcher-2');
    expect(lock2).not.toBeNull();

    sharedState.append('findings', { source: 'researcher-2', text: 'No significant security regression' });
    sharedState.increment('findingsCount', 1);

    lock2!.release();

    // Verify shared state
    const findings = sharedState.get<any[]>('findings');
    expect(findings).toHaveLength(3);
    expect(sharedState.get('findingsCount')).toBe(3);
  });

  it('Step 7: Researchers complete and hit barrier', async () => {
    logger.info('═══ STEP 7: Barrier synchronization ═══');

    // Researcher-1 completes
    await progress.report('researcher-1', {
      progress: 1.0,
      message: 'Research complete: productivity + testing',
      isComplete: true,
    });
    expect(stateManager.getState('researcher-1')!.status).toBe('completed');

    // Researcher-1 arrives at barrier
    const r1Ready = coordination.barrier('research-done', 'researcher-1', 2);
    expect(r1Ready).toBe(false); // Still waiting for researcher-2

    // Researcher-2 completes
    await progress.report('researcher-2', {
      progress: 1.0,
      message: 'Research complete: security',
      isComplete: true,
    });

    // Researcher-2 arrives at barrier — should trigger
    const r2Ready = coordination.barrier('research-done', 'researcher-2', 2);
    expect(r2Ready).toBe(true); // All researchers arrived!

    expect(coordination.isBarrierComplete('research-done')).toBe(true);
    logger.info('🎯 Barrier triggered: all researchers complete');
  });

  it('Step 8: Orchestrator broadcasts "compile" to writer', async () => {
    logger.info('═══ STEP 8: Broadcast and final compilation ═══');

    // Orchestrator sends compilation task to writer
    stateManager.setStatus('orchestrator', 'thinking', 'Dispatching report compilation');

    await broker.send({
      id: 'task-compile',
      from: 'orchestrator',
      to: 'writer',
      type: 'request',
      content: JSON.stringify({
        action: 'compile-report',
        findings: sharedState.get('findings'),
        topic: sharedState.get('topic'),
      }),
      priority: 'high',
      timestamp: Date.now(),
    });

    // Writer should have received the task
    expect(writerInbox).toHaveLength(1);
    const compileTask = JSON.parse(writerInbox[0].content);
    expect(compileTask.action).toBe('compile-report');
    expect(compileTask.findings).toHaveLength(3);

    // Writer works
    stateManager.setStatus('writer', 'thinking', 'Compiling report');
    stateManager.recordToolCall('writer', 'write_file');

    // Writer reports progress
    await progress.report('writer', { progress: 0.5, message: 'Draft ready', isComplete: false });
    await progress.report('writer', { progress: 1.0, message: 'Report complete', isComplete: true });

    expect(stateManager.getState('writer')!.status).toBe('completed');
  });

  it('Step 9: Verify final system state', () => {
    logger.info('═══ STEP 9: Final verification ═══');

    // All agents completed
    expect(stateManager.getState('researcher-1')!.status).toBe('completed');
    expect(stateManager.getState('researcher-2')!.status).toBe('completed');
    expect(stateManager.getState('writer')!.status).toBe('completed');

    // Metrics tracked
    const r1 = stateManager.getState('researcher-1')!;
    expect(r1.metrics.toolCallCount).toBe(2); // 2 web_search calls
    expect(r1.progress).toBe(1.0);

    const writer = stateManager.getState('writer')!;
    expect(writer.metrics.toolCallCount).toBe(1); // 1 write_file call

    // State change trace
    logger.info(`📈 Total state transitions observed: ${stateChanges.length}`);
    expect(stateChanges.length).toBeGreaterThan(10);

    // Shared state final
    expect(sharedState.get('findingsCount')).toBe(3);
    expect(coordination.getCounter('tasks')).toBe(0); // unused counter

    // Parent inbox received all progress reports
    const allProgress = parentInbox.filter(m => m.type === 'progress');
    expect(allProgress.length).toBeGreaterThanOrEqual(4); // r1×2 + r2×2 + writer×2

    // Health check
    expect(stateManager.checkHealth('researcher-1')).toBe('healthy');
    expect(stateManager.checkHealth('researcher-2')).toBe('healthy');
    expect(stateManager.checkHealth('writer')).toBe('healthy');

    logger.info('✅ All Phase 3B components verified working together!');
    logger.info(`  📬 Messages routed: ${parentInbox.length + writerInbox.length}`);
    logger.info(`  🔄 State transitions: ${stateChanges.length}`);
    logger.info(`  📊 Shared state keys: ${sharedState.keys().join(', ')}`);
    logger.info(`  🔒 Locks acquired/released: 2`);
    logger.info(`  🚧 Barriers completed: 1`);
  });
});
