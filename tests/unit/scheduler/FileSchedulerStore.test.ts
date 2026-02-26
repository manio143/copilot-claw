/**
 * Tests for FileSchedulerStore
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { FileSchedulerStore } from '../../../src/scheduler/infrastructure/FileSchedulerStore.js';
import type { ScheduledJob, JobRun } from '../../../src/scheduler/domain/ScheduledJob.js';

describe('FileSchedulerStore', () => {
  let store: FileSchedulerStore;
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'scheduler-test-'));
    store = new FileSchedulerStore(tmpDir);
    await store.load();
  });

  afterEach(async () => {
    await store.flush();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  const makeJob = (overrides?: Partial<ScheduledJob>): ScheduledJob => ({
    id: 'job-1',
    label: 'Test Job',
    task: 'Do something',
    schedule: { kind: 'once', at: '2026-03-01T00:00:00Z' },
    timeoutSeconds: 600,
    createdAt: '2026-02-26T00:00:00Z',
    enabled: true,
    runCount: 0,
    ...overrides,
  });

  const makeRun = (overrides?: Partial<JobRun>): JobRun => ({
    runId: 'run-1',
    jobId: 'job-1',
    startedAt: '2026-02-26T00:00:00Z',
    status: 'running',
    ...overrides,
  });

  describe('job CRUD', () => {
    it('should save and retrieve a job', async () => {
      const job = makeJob();
      await store.saveJob(job);
      const retrieved = await store.getJob('job-1');
      expect(retrieved).toEqual(job);
    });

    it('should list all jobs', async () => {
      await store.saveJob(makeJob({ id: 'a' }));
      await store.saveJob(makeJob({ id: 'b' }));
      const jobs = await store.listJobs();
      expect(jobs).toHaveLength(2);
    });

    it('should delete a job', async () => {
      await store.saveJob(makeJob());
      expect(await store.deleteJob('job-1')).toBe(true);
      expect(await store.getJob('job-1')).toBeUndefined();
    });

    it('should return false when deleting non-existent job', async () => {
      expect(await store.deleteJob('nope')).toBe(false);
    });

    it('should update a job', async () => {
      await store.saveJob(makeJob());
      await store.updateJob('job-1', { enabled: false } as Partial<ScheduledJob>);
      const updated = await store.getJob('job-1');
      expect(updated?.enabled).toBe(false);
    });
  });

  describe('runs', () => {
    it('should save and retrieve runs', async () => {
      const run = makeRun();
      await store.saveRun(run);
      const runs = await store.getRuns('job-1');
      expect(runs).toHaveLength(1);
      expect(runs[0]).toEqual(run);
    });

    it('should update a run', async () => {
      await store.saveRun(makeRun());
      await store.updateRun('run-1', { status: 'completed', result: 'done' });
      const runs = await store.getRuns('job-1');
      expect(runs[0].status).toBe('completed');
      expect(runs[0].result).toBe('done');
    });

    it('should find running run', async () => {
      await store.saveRun(makeRun());
      const running = await store.getRunningRun('job-1');
      expect(running?.runId).toBe('run-1');
    });

    it('should cap runs at 50', async () => {
      for (let i = 0; i < 55; i++) {
        await store.saveRun(makeRun({ runId: `run-${i}` }));
      }
      const runs = await store.getRuns('job-1');
      expect(runs).toHaveLength(50);
    });

    it('should respect limit parameter', async () => {
      for (let i = 0; i < 10; i++) {
        await store.saveRun(makeRun({ runId: `run-${i}` }));
      }
      const runs = await store.getRuns('job-1', 3);
      expect(runs).toHaveLength(3);
    });
  });

  describe('persistence', () => {
    it('should persist jobs and runs across load/flush cycles', async () => {
      await store.saveJob(makeJob());
      await store.saveRun(makeRun());
      await store.flush();

      // Create a new store pointing at the same dir
      const store2 = new FileSchedulerStore(tmpDir);
      await store2.load();

      const jobs = await store2.listJobs();
      expect(jobs).toHaveLength(1);
      expect(jobs[0].id).toBe('job-1');

      const runs = await store2.getRuns('job-1');
      expect(runs).toHaveLength(1);
    });

    it('should handle loading from empty directory', async () => {
      const emptyDir = path.join(tmpDir, 'empty');
      const emptyStore = new FileSchedulerStore(emptyDir);
      await emptyStore.load();
      expect(await emptyStore.listJobs()).toEqual([]);
    });
  });
});
