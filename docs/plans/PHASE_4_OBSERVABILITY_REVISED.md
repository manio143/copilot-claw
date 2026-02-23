# Phase 4: Observability — Revised Plan

**Phase:** Phase 4 of 6  
**Duration:** 1 week  
**Goal:** Self-describing session traces the LLM can read directly, structured file logging with redaction, session cleanup  
**Date Created:** 2026-02-20  
**Last Revised:** 2026-02-23

---

## Revision Notes (2026-02-23)

**What changed from original plan:**

The original plan assumed instrumentation would need to be retrofitted via decorator pattern. In reality, tracing was done inline during Phases 0-3 — 90 span calls across 27 files already exist. The original plan also included CLI trace query tools, metrics collection, and a performance dashboard.

**Dropped:**
- ~~PBI-4.2 Instrumented Operations (Retrofitting)~~ — already done inline
- ~~PBI-4.5 CLI Trace Tools~~ — replaced by self-describing directory structure the LLM reads directly
- ~~PBI-4.4 Metrics Collection~~ — not needed for core goals
- ~~PBI-4.6 Performance Dashboard~~ — not needed for core goals

**Core goals (from Marian):**
1. **Debugging** — LLM can read trace/log files to understand what happened
2. **LLM lookback** — LLM can browse past sessions to recall what it did
3. **Security auditing** — structured logs with sensitive data redacted

**Key design decision:** No CLI query tools. Instead, organize files in per-session directories with clear naming so the LLM can `ls` and `cat` them directly.

---

## Architecture

### Directory Structure

```
{dataDir}/sessions/
  2026-02-23T143012_a1b2c3d4/       # ISO-date_sessionId-prefix
    session.json                      # session metadata
    spans.jsonl                       # OTel spans (existing format)
    log.jsonl                         # structured JSON log lines
  2026-02-23T150500_e5f6a7b8/
    session.json
    spans.jsonl
    log.jsonl
```

**Why this structure:**
- `ls sessions/` → see all sessions sorted chronologically
- `cat session.json` → understand what the session was (who, when, model, duration)
- `grep error log.jsonl` → find errors
- `grep tool.name spans.jsonl` → find specific operations
- No special tools needed — standard filesystem operations

### session.json Schema

```json
{
  "sessionId": "a1b2c3d4-...",
  "startedAt": "2026-02-23T14:30:12.000Z",
  "endedAt": "2026-02-23T14:45:33.000Z",
  "durationMs": 921000,
  "model": "gpt-5",
  "parentSessionId": null,
  "status": "completed",
  "summary": {
    "messagesCount": 12,
    "toolCalls": 5,
    "errors": 0,
    "subAgentsSpawned": 1
  }
}
```

Written at session start (partial), updated at session end (complete).

### Logging: Console vs File

| Aspect | Console (existing) | File (new) |
|--------|-------------------|------------|
| Format | `[timestamp] LEVEL: message {context}` | `{"ts":"...","level":"info","msg":"...","ctx":{}}` |
| Purpose | Human watching terminal | LLM reading later, auditing |
| Redaction | No (ephemeral) | Yes (persisted) |
| Destination | stdout/stderr | `log.jsonl` in session dir |

Both run simultaneously via composite logger.

---

## Product Backlog Items

### PBI-4.1: Session Directory Manager
**Priority:** P0  
**Effort:** 0.5 day  
**Dependencies:** None

Create and manage per-session directories.

#### Task 4.1.1: SessionDirectory Value Object
**File:** `src/tracing/domain/SessionDirectory.ts`

Encapsulates the session directory path and provides file path accessors.

```typescript
export class SessionDirectory {
  static create(baseDir: string, sessionId: string, startedAt: Date): SessionDirectory;
  
  get path(): string;            // full directory path
  get spansFile(): string;       // path to spans.jsonl
  get logFile(): string;         // path to log.jsonl
  get metadataFile(): string;    // path to session.json
  get dirName(): string;         // e.g. "2026-02-23T143012_a1b2c3d4"
}
```

**Naming format:** `{ISO date without punctuation}_{first 8 chars of sessionId}`  
Example: `2026-02-23T143012_a1b2c3d4`

**Acceptance Criteria:**
- Creates directory on construction (mkdir -p)
- Date portion sorts chronologically via filesystem `ls`
- SessionId prefix allows quick identification
- Accessors return correct paths

#### Task 4.1.2: SessionMetadata Entity
**File:** `src/tracing/domain/entities/SessionMetadata.ts`

Tracks session lifecycle and writes `session.json`.

```typescript
export class SessionMetadata {
  static start(sessionId: string, model: string, parentSessionId?: string): SessionMetadata;
  
  end(status: 'completed' | 'error' | 'aborted'): void;
  recordMessage(): void;
  recordToolCall(): void;
  recordError(): void;
  recordSubAgentSpawn(): void;
  
  toJSON(): object;
  writeTo(filePath: string): Promise<void>;
}
```

**Acceptance Criteria:**
- Written at session start with partial data
- Updated at session end with duration, status, summary
- `toJSON()` produces the schema shown above
- File write is atomic (write to temp, rename)

#### Task 4.1.3: Wire SessionDirectory into Composition Root
**File:** `src/composition/registerTracing.ts` (update)

Replace current flat `traces-{timestamp}.jsonl` with per-session directory.

- Create `SessionDirectory` when session starts
- Pass `spansFile` to `FileSpanExporter` (existing)
- Register `SessionDirectory` in container for other components to use
- Update `IPlatformPaths` to expose `getSessionsDir()` (replaces `getTracesDir()`)

**Acceptance Criteria:**
- Existing span export continues working, just in new location
- `session.json` written at start and updated at end
- Old `getTracesDir()` deprecated/removed

### PBI-4.2: Structured File Logger
**Priority:** P0  
**Effort:** 1 day  
**Dependencies:** PBI-4.1

#### Task 4.2.1: SensitiveDataRedactor
**File:** `src/tracing/application/SensitiveDataRedactor.ts`

Pure function — functional core, easy to test exhaustively.

```typescript
export class SensitiveDataRedactor {
  private static readonly PATTERNS: Array<{ pattern: RegExp; replacement: string }>;
  
  static redact(text: string): string;
  static redactObject(obj: Record<string, unknown>): Record<string, unknown>;
}
```

**Patterns to redact:**
- API keys: `api_key=sk-abc123` → `api_key=***`
- Bearer tokens: `Bearer eyJ...` → `Bearer ***`
- Passwords: `password: secret` → `password: ***`
- Private keys: `-----BEGIN ... KEY-----` → `***PRIVATE_KEY***`
- GitHub tokens: `ghp_...`, `gho_...`, `ghs_...` → `***`

**Acceptance Criteria:**
- All patterns tested with realistic examples
- Handles nested objects (recursive)
- Handles arrays
- Does not modify non-sensitive data
- Performance: < 1ms for typical log line

#### Task 4.2.2: FileLogger (JSON Lines)
**File:** `src/tracing/infrastructure/FileLogger.ts`

Writes JSON lines to the session's `log.jsonl`.

```typescript
export class FileLogger implements ILogger {
  constructor(
    private readonly filePath: string,
    private readonly redactor: typeof SensitiveDataRedactor
  ) {}
  
  debug(message: string, context?: Record<string, unknown>): void;
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, error?: Error, context?: Record<string, unknown>): void;
}
```

**JSON line format:**
```json
{"ts":"2026-02-23T14:30:12.123Z","level":"info","msg":"Tool executed","ctx":{"toolName":"search_memory","duration":45}}
```

**Acceptance Criteria:**
- Each log line is one JSON object (no multi-line)
- Context is redacted before writing
- Error objects include message + stack (redacted)
- Uses append mode (no data loss on crash)
- Sync writes (same as FileSpanExporter — simple, no buffering complexity)

#### Task 4.2.3: CompositeLogger
**File:** `src/tracing/infrastructure/CompositeLogger.ts`

Fans out to multiple `ILogger` implementations.

```typescript
export class CompositeLogger implements ILogger {
  constructor(private readonly loggers: ILogger[]) {}
  // delegates each method to all loggers
}
```

**Acceptance Criteria:**
- Delegates to all child loggers
- One logger failing doesn't break others (try/catch per logger)
- Used in composition root: `new CompositeLogger([consoleLogger, fileLogger])`

#### Task 4.2.4: Wire CompositeLogger into Composition Root
**File:** `src/composition/registerLogging.ts` (new or update existing)

- Create `ConsoleLogger` (existing) + `FileLogger` (new, points at session dir)
- Wrap in `CompositeLogger`
- Register as `ILogger` in container

**Acceptance Criteria:**
- Console output unchanged (plain text, same as before)
- JSON lines appear in `{sessionDir}/log.jsonl`
- All existing logger consumers automatically get both outputs

### PBI-4.3: Redact Span Attributes
**Priority:** P1  
**Effort:** 0.5 day  
**Dependencies:** PBI-4.2 (redactor)

#### Task 4.3.1: RedactingSpanExporter
**File:** `src/tracing/infrastructure/RedactingSpanExporter.ts`

Wraps an existing `SpanExporter` and redacts all attribute values before export.

```typescript
export class RedactingSpanExporter implements SpanExporter {
  constructor(
    private readonly inner: SpanExporter,
    private readonly redactor: typeof SensitiveDataRedactor
  ) {}
  
  export(spans: ReadableSpan[], resultCallback: (result: ExportResult) => void): void;
  shutdown(): Promise<void>;
  forceFlush(): Promise<void>;
}
```

**Acceptance Criteria:**
- All span attribute string values pass through redactor
- Event attributes also redacted
- Inner exporter receives clean data
- No performance regression (redaction is fast)

#### Task 4.3.2: Wire RedactingSpanExporter
**File:** `src/composition/registerTracing.ts` (update)

Wrap `FileSpanExporter` with `RedactingSpanExporter`:

```typescript
const fileExporter = new FileSpanExporter(sessionDir.spansFile);
const exporter = new RedactingSpanExporter(fileExporter, SensitiveDataRedactor);
```

### PBI-4.4: Session Cleanup
**Priority:** P1  
**Effort:** 0.5 day  
**Dependencies:** PBI-4.1

#### Task 4.4.1: SessionCleaner
**File:** `src/tracing/application/SessionCleaner.ts`

Deletes session directories older than a configurable age.

```typescript
export interface SessionCleanerConfig {
  maxAgeDays: number;      // default: 30
  sessionsDir: string;
}

export class SessionCleaner {
  constructor(
    private readonly config: SessionCleanerConfig,
    private readonly logger: ILogger
  ) {}
  
  async clean(): Promise<CleanupResult>;
}

export interface CleanupResult {
  scanned: number;
  deleted: number;
  freedBytes: number;
  errors: string[];
}
```

**Logic:**
1. List directories in `sessionsDir`
2. Parse date from directory name prefix
3. If older than `maxAgeDays`, delete recursively
4. Log what was deleted

**Acceptance Criteria:**
- Only deletes directories matching the naming pattern (safety)
- Logs each deletion
- Returns summary (scanned, deleted, freed space)
- Handles permission errors gracefully (skip, log, continue)
- Does NOT delete the currently active session

#### Task 4.4.2: Run Cleanup on Startup
**File:** `src/composition/bootstrap.ts` or wherever session starts

Run `SessionCleaner.clean()` once at startup (fire-and-forget, don't block session start).

**Acceptance Criteria:**
- Runs asynchronously, doesn't delay session startup
- Errors logged but don't crash the app
- Configurable via `AppConfig` (maxAgeDays)

---

## Testing Strategy

### Functional Core (pure, unit-testable)
- `SensitiveDataRedactor` — exhaustive pattern tests
- `SessionDirectory` — naming format, path construction
- `SessionMetadata` — lifecycle transitions, JSON serialization

### Imperative Shell (mocked I/O)
- `FileLogger` — writes correct JSON lines (mock fs or use temp dir)
- `CompositeLogger` — delegates correctly, handles failures
- `RedactingSpanExporter` — redacts before passing to inner
- `SessionCleaner` — deletes old dirs, skips current, handles errors

### Integration Tests
- Full session lifecycle: start → log → span → end → verify files
- Cleanup: create old dirs → run cleaner → verify deleted

---

## What's NOT in this phase (explicitly dropped)

| Dropped | Reason |
|---------|--------|
| CLI trace tools (`trace list/show/search/errors/export/tail`) | LLM reads files directly via `ls` + `cat` |
| Metrics collection (counters, histograms) | Not needed for debugging/lookback/auditing |
| Performance dashboard | Not needed for core goals |
| Instrumentation retrofitting (decorator wrappers) | Already done inline during Phases 0-3 |
| Console exporter for debug mode | Console logger already exists |
| Log compression (gzip) | Premature — session dirs are small |

---

## Phase 4 Completion Checklist

### Deliverables
- [x] Per-session directories with `session.json`, `spans.jsonl`, `log.jsonl`
- [x] Structured JSON file logger (runs alongside console)
- [x] Sensitive data redaction on both logs and spans
- [x] Session directory cleanup on startup
- [x] All existing tests still passing (1960/1960, 139 suites)
- [x] New tests for all Phase 4 components

### Quality Gates
- [x] `npm run build` — zero errors
- [x] `npm test` — all passing
- [x] `npm run type-check` — zero errors
- [x] `npm run lint` — no new errors (79 baseline)

### Verification
- [ ] Start a session → see session directory created (manual)
- [ ] `session.json` has correct metadata (manual)
- [ ] `log.jsonl` has JSON lines with redacted sensitive data (manual)
- [ ] `spans.jsonl` has redacted span attributes (manual)
- [ ] Old session directories cleaned up on startup (manual)
- [ ] Console output unchanged (plain text) (manual)

---

**Status:** ✅ Implementation complete — awaiting manual verification  
**Estimated effort:** 3-4 days (down from 2-3 weeks)  
**Actual effort:** ~1 day  
**Commits:** `01a9af1` (PBI-4.1), `10a20ed` (PBI-4.2/4.3/4.4)
