/**
 * Persistence abstraction for the scheduler
 */

import { ScheduledJob, JobRun } from './ScheduledJob.js';

export interface ISchedulerStore {
  saveJob(job: ScheduledJob): Promise<void>;
  getJob(id: string): Promise<ScheduledJob | undefined>;
  listJobs(): Promise<ScheduledJob[]>;
  deleteJob(id: string): Promise<boolean>;
  updateJob(id: string, patch: Partial<ScheduledJob>): Promise<void>;

  saveRun(run: JobRun): Promise<void>;
  updateRun(runId: string, patch: Partial<JobRun>): Promise<void>;
  getRuns(jobId: string, limit?: number): Promise<JobRun[]>;
  getRunningRun(jobId: string): Promise<JobRun | undefined>;
}
