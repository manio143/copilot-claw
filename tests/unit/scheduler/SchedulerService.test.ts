/**
 * Tests for SchedulerService
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { SchedulerService } from '../../../src/scheduler/application/SchedulerService.js';
import type { ISchedulerStore } from '../../../src/scheduler/domain/ISchedulerStore.js';
import type { ScheduledJob, JobRun } from '../../../src/scheduler/domain/ScheduledJob.js';
import type { IEventBus } from '../../../src/core/interfaces/IEventBus.js';
import type { ITracer } from '../../../src/core/interfaces/ITracer.js';

// ── Mocks ──

function createMockStore(): ISchedulerStore & { jobs: Map<string, ScheduledJob>; runs: Map<string, JobRun[]> } {
  const jobs = new Map<string, ScheduledJob>();
  const runs = new Map<string, JobRun[]>();

  return {
    jobs,
    runs,
    saveJob: jest.fn(async (job: ScheduledJob) => { jobs.set(job.id, job); }),
    getJob: jest.fn(async (id: string) => jobs.get(id)),
    listJobs: jest.fn(async () => Array.from(jobs.values())),
    deleteJob: jest.fn(async (id: string) => jobs.delete(id)),
    updateJob: jest.fn(async (id: string, patch: Partial<ScheduledJob>) => {
      const existing = jobs.get(id);
      if (existing) jobs.set(id, { ...existing, ...patch } as ScheduledJob);
    }),
    saveRun: jest.fn(async (run: JobRun) => {
      const arr = runs.get(run.jobId) ?? [];
      arr.push(run);
      runs.set(run.jobId, arr);
    }),
    updateRun: jest.fn(async (runId: string, patch: Partial<JobRun>) => {
      for (const arr of runs.values()) {
        const idx = arr.findIndex(r => r.runId === runId);
        if (idx >= 0) arr[idx] = { ...arr[idx], ...patch } as JobRun;
      }
    }),
    getRuns: jest.fn(async (jobId: string, limit?: number) => {
      const arr = runs.get(jobId) ?? [];
      return limit ? arr.slice(-limit) : [...arr];
    }),
    getRunningRun: jest.fn(async (jobId: string) => {
      const arr = runs.get(jobId) ?? [];
      return arr.find(r => r.status === 'running');
    }),
  };
}

function createMockOrchestrator() {
  return {
    spawn: jest.fn(async () => 'agent-123') as jest.Mock<() => Promise<string>>,
    getAgentStatus: jest.fn(() => undefined),
    listAgents: jest.fn(async () => []),
    getAgentInfo: jest.fn(() => undefined),
    waitForCompletion: jest.fn(async () => undefined),
    destroyAgent: jest.fn(async () => {}),
  };
}

function createMockEventBus(): IEventBus {
  const handlers = new Map<string, Function[]>();
  return {
    publish: jest.fn(async (event: any) => {
      const fns = handlers.get(event.eventName) ?? [];
      for (const fn of fns) await (fn as any)(event);
    }),
    subscribe: jest.fn((name: string, handler: any) => {
      const arr = handlers.get(name) ?? [];
      arr.push(handler);
      handlers.set(name, arr);
    }),
    unsubscribe: jest.fn(),
  };
}

function createMockTracer(): ITracer {
  return {
    span: jest.fn(async (_name: string, fn: any) => fn({ setAttribute: jest.fn(), setStatus: jest.fn(), addEvent: jest.fn() })),
    getActiveSpanId: jest.fn(() => undefined),
  } as unknown as ITracer;
}

describe('SchedulerService', () => {
  let store: ReturnType<typeof createMockStore>;
  let orchestrator: ReturnType<typeof createMockOrchestrator>;
  let eventBus: IEventBus;
  let tracer: ITracer;
  let service: SchedulerService;

  beforeEach(() => {
    store = createMockStore();
    orchestrator = createMockOrchestrator();
    eventBus = createMockEventBus();
    tracer = createMockTracer();
    service = new SchedulerService(store, orchestrator as any, eventBus);
  });

  describe('addJob', () => {
    it('should create a once job', async () => {
      const job = await service.addJob({
        task: 'Check email',
        schedule: { kind: 'once', at: new Date(Date.now() + 60000).toISOString() },
        label: 'Email check',
      });

      expect(job.id).toBeDefined();
      expect(job.label).toBe('Email check');
      expect(job.schedule.kind).toBe('once');
      expect(job.enabled).toBe(true);
      expect(job.runCount).toBe(0);
      expect(store.saveJob).toHaveBeenCalledWith(job);
    });

    it('should create a cron job', async () => {
      const job = await service.addJob({
        task: 'Daily report',
        schedule: { kind: 'cron', expr: '0 9 * * *', timezone: 'Europe/Dublin' },
      });

      expect(job.schedule).toEqual({ kind: 'cron', expr: '0 9 * * *', timezone: 'Europe/Dublin' });
    });

    it('should create an interval job', async () => {
      const job = await service.addJob({
        task: 'Ping server',
        schedule: { kind: 'interval', intervalMs: 60000 },
      });

      expect(job.schedule).toEqual({ kind: 'interval', intervalMs: 60000 });
    });

    it('should default label from task', async () => {
      const job = await service.addJob({
        task: 'A very long task description that should be truncated at sixty characters for readability purposes',
        schedule: { kind: 'once', at: '2026-12-01T00:00:00Z' },
      });

      expect(job.label.length).toBeLessThanOrEqual(60);
    });
  });

  describe('cancelJob', () => {
    it('should cancel an existing job', async () => {
      const job = await service.addJob({
        task: 'Test',
        schedule: { kind: 'once', at: new Date(Date.now() + 60000).toISOString() },
      });

      const cancelled = await service.cancelJob(job.id);
      expect(cancelled).toBe(true);
      expect(store.deleteJob).toHaveBeenCalledWith(job.id);
    });
  });

  describe('triggerJob', () => {
    it('should spawn a sub-agent when triggered', async () => {
      const job = await service.addJob({
        task: 'Run analysis',
        schedule: { kind: 'once', at: new Date(Date.now() + 3600000).toISOString() },
        label: 'Analysis',
      });

      const run = await service.triggerJob(job.id);
      expect(run.status).toBe('running');
      expect(run.agentId).toBe('agent-123');
      expect(orchestrator.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          task: expect.stringContaining('Run analysis'),
          cleanup: 'delete',
        })
      );
    });

    it('should throw for non-existent job', async () => {
      await expect(service.triggerJob('nope')).rejects.toThrow('Job not found');
    });

    it('should throw for disabled job', async () => {
      const job = await service.addJob({
        task: 'Test',
        schedule: { kind: 'once', at: new Date(Date.now() + 60000).toISOString() },
      });
      await store.updateJob(job.id, { enabled: false } as Partial<ScheduledJob>);

      await expect(service.triggerJob(job.id)).rejects.toThrow('Job is disabled');
    });

    it('should record failure if spawn throws', async () => {
      orchestrator.spawn.mockRejectedValueOnce(new Error('spawn failed'));

      const job = await service.addJob({
        task: 'Fail task',
        schedule: { kind: 'once', at: new Date(Date.now() + 60000).toISOString() },
      });

      const run = await service.triggerJob(job.id);
      expect(run.status).toBe('failed');
      expect(run.error).toBe('spawn failed');
    });
  });

  describe('getJobStatus', () => {
    it('should return job with runs', async () => {
      const job = await service.addJob({
        task: 'Test',
        schedule: { kind: 'interval', intervalMs: 60000 },
        label: 'Status test',
      });

      const status = await service.getJobStatus(job.id);
      expect(status).toBeDefined();
      expect(status!.job.label).toBe('Status test');
      expect(status!.runs).toEqual([]);
    });

    it('should return undefined for non-existent job', async () => {
      const status = await service.getJobStatus('nope');
      expect(status).toBeUndefined();
    });
  });

  describe('listJobs', () => {
    it('should list all jobs', async () => {
      await service.addJob({ task: 'A', schedule: { kind: 'once', at: '2026-12-01T00:00:00Z' } });
      await service.addJob({ task: 'B', schedule: { kind: 'once', at: '2026-12-01T00:00:00Z' } });

      const jobs = await service.listJobs();
      expect(jobs).toHaveLength(2);
    });
  });

  describe('timer arming', () => {
    it('should fire a past-due once job immediately on start', async () => {
      const job = await service.addJob({
        task: 'Past due',
        schedule: { kind: 'once', at: '2020-01-01T00:00:00Z' },
      });

      service.start();

      // Wait a tick for async operations
      await new Promise(r => setTimeout(r, 50));

      expect(orchestrator.spawn).toHaveBeenCalled();
    });
  });

  describe('shutdown', () => {
    it('should not throw on shutdown', async () => {
      await service.addJob({
        task: 'Test',
        schedule: { kind: 'cron', expr: '* * * * *', timezone: 'UTC' },
      });
      service.start();
      await new Promise(r => setTimeout(r, 10));
      await expect(service.shutdown()).resolves.not.toThrow();
    });
  });
});
