/**
 * Tests for scheduler tool implementations
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { ScheduleTaskTool } from '../../../src/scheduler/tools/ScheduleTaskTool.js';
import { ManageScheduleTool } from '../../../src/scheduler/tools/ManageScheduleTool.js';
import type { SchedulerService } from '../../../src/scheduler/application/SchedulerService.js';
import type { ScheduledJob } from '../../../src/scheduler/domain/ScheduledJob.js';

function createMockScheduler(): SchedulerService {
  return {
    addJob: jest.fn(async (params: any) => {
      const job: ScheduledJob = {
        id: 'job-abc',
        label: params.label ?? params.task.slice(0, 60),
        task: params.task,
        schedule: params.schedule,
        model: params.model,
        maxRuns: params.maxRuns,
        timeoutSeconds: params.timeoutSeconds ?? 600,
        createdAt: new Date().toISOString(),
        enabled: true,
        runCount: 0,
      };
      return job;
    }),
    cancelJob: jest.fn(async (id: string) => id === 'job-abc'),
    triggerJob: jest.fn(async () => ({
      runId: 'run-xyz',
      jobId: 'job-abc',
      startedAt: new Date().toISOString(),
      status: 'running' as const,
      agentId: 'agent-123',
    })),
    getJobStatus: jest.fn(async (id: string) => {
      if (id !== 'job-abc') return undefined;
      return {
        job: {
          id: 'job-abc',
          label: 'Test',
          task: 'Test task',
          schedule: { kind: 'once' as const, at: '2026-12-01T00:00:00Z' },
          timeoutSeconds: 600,
          createdAt: '2026-02-26T00:00:00Z',
          enabled: true,
          runCount: 1,
        },
        runs: [],
        nextRunAt: '2026-12-01T00:00:00Z',
      };
    }),
    listJobs: jest.fn(async () => [{
      id: 'job-abc',
      label: 'Test',
      task: 'Test task',
      schedule: { kind: 'once' as const, at: '2026-12-01T00:00:00Z' },
      timeoutSeconds: 600,
      createdAt: '2026-02-26T00:00:00Z',
      enabled: true,
      runCount: 0,
    }]),
  } as unknown as SchedulerService;
}

describe('ScheduleTaskTool', () => {
  let tool: ScheduleTaskTool;
  let scheduler: SchedulerService;

  beforeEach(() => {
    scheduler = createMockScheduler();
    tool = new ScheduleTaskTool(scheduler);
  });

  it('should have correct name', () => {
    expect(tool.name).toBe('schedule_task');
  });

  it('should create a once job', async () => {
    const result = await tool.execute({
      task: 'Check weather',
      schedule: { kind: 'once', at: '2026-12-01T00:00:00Z' },
      label: 'Weather',
    });

    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.jobId).toBe('job-abc');
    expect(data.label).toBe('Weather');
  });

  it('should create a cron job', async () => {
    const result = await tool.execute({
      task: 'Daily check',
      schedule: { kind: 'cron', cron: '0 9 * * *', timezone: 'Europe/Dublin' },
    });

    expect(result.isSuccess()).toBe(true);
    expect(scheduler.addJob).toHaveBeenCalledWith(
      expect.objectContaining({
        schedule: { kind: 'cron', expr: '0 9 * * *', timezone: 'Europe/Dublin' },
      })
    );
  });

  it('should fail for missing at on once schedule', async () => {
    const result = await tool.execute({
      task: 'Test',
      schedule: { kind: 'once' },
    });

    expect(result.isFailure()).toBe(true);
    expect(result.getError().message).toContain('schedule.at is required');
  });

  it('should fail for invalid interval', async () => {
    const result = await tool.execute({
      task: 'Test',
      schedule: { kind: 'interval', intervalMs: 100 },
    });

    expect(result.isFailure()).toBe(true);
    expect(result.getError().message).toContain('intervalMs');
  });

  it('should fail for missing cron expression', async () => {
    const result = await tool.execute({
      task: 'Test',
      schedule: { kind: 'cron' },
    });

    expect(result.isFailure()).toBe(true);
    expect(result.getError().message).toContain('schedule.cron is required');
  });
});

describe('ManageScheduleTool', () => {
  let tool: ManageScheduleTool;
  let scheduler: SchedulerService;

  beforeEach(() => {
    scheduler = createMockScheduler();
    tool = new ManageScheduleTool(scheduler);
  });

  it('should have correct name', () => {
    expect(tool.name).toBe('manage_schedule');
  });

  it('should list jobs', async () => {
    const result = await tool.execute({ action: 'list' });
    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.count).toBe(1);
    expect(data.jobs[0].jobId).toBe('job-abc');
  });

  it('should cancel a job', async () => {
    const result = await tool.execute({ action: 'cancel', jobId: 'job-abc' });
    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.cancelled).toBe(true);
  });

  it('should fail cancel without jobId', async () => {
    const result = await tool.execute({ action: 'cancel' });
    expect(result.isFailure()).toBe(true);
  });

  it('should trigger a job', async () => {
    const result = await tool.execute({ action: 'trigger', jobId: 'job-abc' });
    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.runId).toBe('run-xyz');
    expect(data.agentId).toBe('agent-123');
  });

  it('should get job status', async () => {
    const result = await tool.execute({ action: 'status', jobId: 'job-abc' });
    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.label).toBe('Test');
    expect(data.runCount).toBe(1);
  });

  it('should handle non-existent job status', async () => {
    const result = await tool.execute({ action: 'status', jobId: 'nope' });
    expect(result.isSuccess()).toBe(true);
    const data = result.getValue().getData() as any;
    expect(data.found).toBe(false);
  });
});
