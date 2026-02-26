# Design: Task Scheduler (Cron)

## Overview

A scheduling system that allows the agent to create one-off and recurring tasks. Each scheduled task spawns a new agent session when it fires, executes the task, and reports results back to the main user session.

## User-Facing Tools

Two new tools exposed to the agent:

### `schedule_task`

Create a one-off or recurring scheduled task.

```typescript
{
  name: 'schedule_task',
  parameters: {
    task: string,           // Task prompt for the spawned agent
    schedule: {
      kind: 'once' | 'interval' | 'cron',
      at?: string,          // ISO-8601 timestamp (kind=once)
      intervalMs?: number,  // Milliseconds between runs (kind=interval)
      cron?: string,        // Cron expression (kind=cron)
      timezone?: string,    // IANA timezone (kind=cron), default UTC
    },
    label?: string,         // Human-readable name
    model?: string,         // Override model selection
    maxRuns?: number,       // Limit total runs (recurring only), default unlimited
    timeoutSeconds?: number // Per-run timeout, default 600
  }
}
// Returns: { jobId, label, nextRunAt }
```

### `manage_schedule`

List, cancel, or inspect scheduled tasks.

```typescript
{
  name: 'manage_schedule',
  parameters: {
    action: 'list' | 'cancel' | 'trigger' | 'status',
    jobId?: string,         // Required for cancel/trigger/status
  }
}
// list → { jobs: [...] }
// cancel → { cancelled: true }
// trigger → { runId, status: 'spawned' } (immediate fire)
// status → { jobId, label, schedule, lastRun, nextRunAt, runCount, runs: [...] }
```

## Architecture

```
┌─────────────┐     ┌──────────────┐     ┌───────────────────┐
│ schedule_task│────▶│  Scheduler   │────▶│ OpenClawStyle     │
│   (tool)    │     │  Service     │     │ Orchestrator      │
└─────────────┘     │              │     │ (spawn sub-agent) │
                    │  - job store │     └───────┬───────────┘
┌─────────────┐     │  - timer mgr │             │
│manage_schedule────▶│  - run log   │     ┌───────▼───────────┐
│   (tool)    │     └──────────────┘     │ MessageBroker     │
└─────────────┘                          │ (result → parent) │
                                         └───────────────────┘
```

### Components

#### 1. `ScheduledJob` (Value Object) — `src/scheduler/domain/ScheduledJob.ts`

```typescript
interface ScheduledJob {
  id: string;
  label: string;
  task: string;
  schedule: JobSchedule;
  model?: string;
  maxRuns?: number;
  timeoutSeconds: number;
  createdAt: Date;
  enabled: boolean;
}

type JobSchedule =
  | { kind: 'once'; at: Date }
  | { kind: 'interval'; intervalMs: number; anchorMs?: number }
  | { kind: 'cron'; expr: string; timezone: string };

interface JobRun {
  runId: string;
  jobId: string;
  startedAt: Date;
  completedAt?: Date;
  status: 'running' | 'completed' | 'failed';
  agentId?: string;
  result?: string;
  error?: string;
}
```

#### 2. `ISchedulerStore` (Interface) — `src/scheduler/domain/ISchedulerStore.ts`

Persistence abstraction. Initial implementation: in-memory with JSON file backup.

```typescript
interface ISchedulerStore {
  saveJob(job: ScheduledJob): Promise<void>;
  getJob(id: string): Promise<ScheduledJob | undefined>;
  listJobs(): Promise<ScheduledJob[]>;
  deleteJob(id: string): Promise<boolean>;
  saveRun(run: JobRun): Promise<void>;
  getRuns(jobId: string, limit?: number): Promise<JobRun[]>;
}
```

#### 3. `SchedulerService` (Application) — `src/scheduler/application/SchedulerService.ts`

Core scheduler logic. Manages timers and delegates to the orchestrator for execution.

```typescript
class SchedulerService {
  constructor(
    store: ISchedulerStore,
    orchestrator: OpenClawStyleOrchestrator,
    eventBus: IEventBus,
    tracer: ITracer
  );

  addJob(params: CreateJobParams): Promise<ScheduledJob>;
  cancelJob(id: string): Promise<boolean>;
  triggerJob(id: string): Promise<JobRun>;
  getJobStatus(id: string): Promise<JobStatus>;
  listJobs(): Promise<ScheduledJob[]>;

  // Lifecycle
  start(): void;      // Start all timers
  shutdown(): void;    // Cleanup all timers
}
```

**Timer strategy:**
- `once`: single `setTimeout`
- `interval`: `setInterval` with anchor alignment
- `cron`: compute next fire time, `setTimeout` to that, recompute on fire

Uses `cron-parser` npm package for cron expression parsing (lightweight, well-tested).

#### 4. `FileSchedulerStore` — `src/scheduler/infrastructure/FileSchedulerStore.ts`

Persists jobs to `{dataDir}/scheduler/jobs.json` and runs to `{dataDir}/scheduler/runs.json`. Loads on startup so schedules survive restarts.

#### 5. Tool Classes — `src/scheduler/tools/`

- `ScheduleTaskTool` implements `ITool`
- `ManageScheduleTool` implements `ITool`

Both delegate to `SchedulerService`.

#### 6. Registration — `src/scheduler/tools/registerSchedulerTools.ts`

```typescript
export async function registerSchedulerTools(
  toolRegistry: IToolRegistry,
  schedulerService: SchedulerService
): Promise<void>;
```

## Execution Flow

### When a job fires:

1. `SchedulerService` timer callback fires
2. Create `JobRun` record (status=running)
3. Call `orchestrator.spawn({ task, model, timeout })` with parentSessionId
4. Sub-agent executes task, completes via existing event-driven flow
5. `SchedulerService` listens to sub-agent completion events (via EventBus)
6. Update `JobRun` with result/error
7. Result auto-delivered to parent session via existing `MessageBroker` notification
8. For `once` jobs: mark as disabled after completion
9. For recurring: increment runCount, check maxRuns, schedule next

### Result delivery to main session:

The existing `SubAgentManager` already auto-notifies the parent session via `MessageBroker` when a sub-agent completes. We leverage this — the scheduled agent's completion message flows to the main session naturally.

The scheduler enriches the notification: prefix with `[Scheduled: {label}]` so the user/agent knows this was a scheduled task result.

## File Structure

```
src/scheduler/
  domain/
    ScheduledJob.ts        # Value objects & types
    ISchedulerStore.ts     # Store interface
  application/
    SchedulerService.ts    # Core logic + timer management
  infrastructure/
    FileSchedulerStore.ts  # JSON file persistence
  tools/
    ScheduleTaskTool.ts
    ManageScheduleTool.ts
    tool-schemas.ts
    registerSchedulerTools.ts
  index.ts
```

## Dependencies

- **New:** `cron-parser` (npm) — cron expression parsing & next-fire-time computation
- **Existing:** `OpenClawStyleOrchestrator`, `IEventBus`, `ITracer`, `IToolRegistry`

## Config Extension

```typescript
// In AppConfig
scheduler?: {
  dataDir?: string;        // Default: {dataDir}/scheduler
  maxConcurrentRuns?: number; // Default: 3
  defaultTimeout?: number;   // Default: 600
}
```

## Edge Cases

- **Restart recovery:** `FileSchedulerStore` loads jobs on startup. `SchedulerService.start()` re-arms timers. For `once` jobs whose fire time has passed: fire immediately.
- **Overlapping runs:** If a recurring job's previous run is still going, skip the new run and log a warning.
- **Cleanup:** Completed `once` jobs are auto-disabled. Run history is capped at 50 per job.
- **Timezone:** Cron expressions default to UTC. `cron-parser` supports timezone natively.

## Test Plan

- Unit: `SchedulerService` with mock store + mock orchestrator
- Unit: `FileSchedulerStore` read/write/persistence
- Unit: Timer scheduling logic (once/interval/cron next-fire)
- Unit: Tool parameter validation
- Integration: End-to-end job creation → fire → sub-agent spawn → result delivery

## Estimated Size

~800-1000 LOC (implementation) + ~600 LOC (tests)
