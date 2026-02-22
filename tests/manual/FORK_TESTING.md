# Manual Test: Session Forking

Run these tests against a real Copilot SDK session to verify forking behavior.

## Prerequisites

```bash
cd /path/to/openclaw-lite
npm run build
```

Ensure you have a valid GitHub Copilot authentication (run `gh auth status`).

---

## Test 1: Summary Fork

Tests that `sessions_fork(summary)` creates a sub-agent with summarized context.

**File:** `tests/manual/fork-summary.txt`

```
I want to test session forking. Here's some context for you to remember:

- Project name: "Aurora"
- Language: Rust
- Current milestone: v0.3.0
- Key decision: We chose tokio over async-std

Now fork this session with contextMode "summary" and task: "List the project details I just told you about Aurora. Include the language, milestone, and async runtime decision."

After the fork completes, tell me what the sub-agent reported back.
```

**Run:**
```bash
node dist/cli.js start --file tests/manual/fork-summary.txt
```

**Expected behavior:**
1. Agent calls `sessions_fork` with `contextMode: "summary"`, task = the listing task
2. Sub-agent spawns, receives summarized context about Aurora
3. Sub-agent completes → `assistant.message` → `session.idle` → result sent to parent via MessageBroker
4. Parent receives completion and reports: project = Aurora, language = Rust, milestone = v0.3.0, tokio

**What to look for in logs:**
- `Sub-agent spawned` with a `session-*` ID
- `assistant.message` event from the sub-agent session
- `session.idle` event
- `Sub-agent completed` message
- Parent receives result via MessageBroker injection

---

## Test 2: Exact Fork

Tests that `sessions_fork(exact)` clones the session state directory.

**File:** `tests/manual/fork-exact.txt`

```
Before we test forking, let me give you some context to remember:

The database schema has 3 tables:
- users (id, name, email, created_at)
- posts (id, user_id, title, body, published_at)
- comments (id, post_id, user_id, content, created_at)

There's a known bug: the posts table is missing a CASCADE delete on user_id.

Now fork this session with contextMode "exact" and task: "Based on our conversation, what is the known bug in the database schema? Suggest the SQL ALTER statement to fix it."

After the fork completes, share the sub-agent's response.
```

**Run:**
```bash
node dist/cli.js start --file tests/manual/fork-exact.txt
```

**Expected behavior:**
1. Agent calls `sessions_fork` with `contextMode: "exact"`, task = the bug fix task
2. Session state directory is cloned (check `~/.copilot/session-state/` for a new `clone-*` dir)
3. Sub-agent sees the **full conversation** about the schema (KV cache hit)
4. Sub-agent responds with: CASCADE delete missing on `posts.user_id`, suggests `ALTER TABLE posts ADD CONSTRAINT ... ON DELETE CASCADE`
5. Parent receives result

**What to look for:**
- `clone-*` directory created in `~/.copilot/session-state/`
- `workspace.yaml` in clone dir has the new session ID
- `events.jsonl` in clone dir has the conversation history (the schema description)
- Sub-agent's response references the specific bug without needing it re-explained

**Verification command:**
```bash
# Check for cloned session directories
ls -la ~/.copilot/session-state/ | grep clone

# Inspect the cloned workspace.yaml
cat ~/.copilot/session-state/clone-*/workspace.yaml

# Check events.jsonl has conversation history
head -5 ~/.copilot/session-state/clone-*/events.jsonl
```

---

## Test 3: Parallel Forks (Both Modes)

Tests spawning both fork types from a single conversation.

**File:** `tests/manual/fork-parallel.txt`

```
Context for this session:
- We're building a REST API for a bookstore
- Stack: Node.js + Express + PostgreSQL
- We have endpoints: GET /books, POST /books, GET /books/:id
- Missing: PUT /books/:id, DELETE /books/:id
- Auth: JWT tokens, middleware already written

I need two sub-agents working in parallel:

1. Fork with contextMode "exact" and task: "Write the Express route handler for PUT /books/:id that updates a book. Use the same patterns from our existing endpoints."

2. Fork with contextMode "summary" and task: "Write a brief API documentation section for the bookstore API, covering all 5 endpoints (including the missing PUT and DELETE)."

Spawn both, then share their results when they complete.
```

**Run:**
```bash
node dist/cli.js start --file tests/manual/fork-parallel.txt
```

**Expected behavior:**
1. Agent makes 2 `sessions_fork` calls (one exact, one summary)
2. Both sub-agents run concurrently
3. Exact fork agent: has full context, writes a PUT handler matching the conversation's patterns
4. Summary fork agent: has condensed context, writes API docs for all 5 endpoints
5. Both complete → parent combines results

---

## Test 4: Exact Fork Error Handling

Tests that exact fork fails gracefully when there's no active session.

**File:** `tests/manual/fork-error.txt`

```
Fork this session immediately with contextMode "exact" and task: "Analyze context".

If it fails, explain why and try again with contextMode "summary".
```

**Expected behavior:**
- First fork attempt returns `no_active_session` error (or succeeds if session is active)
- Agent explains the error and retries with `summary` mode
- Summary fork succeeds

---

## Test 5: Interactive Fork (REPL)

For this test, use interactive mode to build up context and then fork.

```bash
node dist/cli.js start
```

Then type these messages in sequence:

```
> Let's design a caching layer. We'll use Redis with a 5-minute TTL. Keys follow the pattern: cache:{entity}:{id}

> The cache invalidation strategy is write-through: on any write, update the cache immediately.

> Now fork this session with contextMode "exact" and task: "Summarize our caching design decisions and write a CacheManager class skeleton in TypeScript."
```

**Expected:** The forked agent has the full conversation about Redis caching and produces a CacheManager class that references 5-minute TTL, write-through invalidation, and the `cache:{entity}:{id}` key pattern.

---

## Troubleshooting

**Sub-agent never completes:**
- Check that `CopilotClient` publishes `assistant.message` and `session.idle` events
- Look for errors in the `sendTaskToAgent` fire-and-forget promise

**Exact fork fails with SESSION_NOT_FOUND:**
- Session state directory may not have been written to disk yet
- Check `~/.copilot/session-state/` for the parent session ID
- The parent session must have had at least one exchange for state to persist

**No completion notification:**
- Verify `SubAgentManager` event listeners are registered (check constructor logs)
- Check MessageBroker has a subscriber for `main`
- Look for `pendingResponses` map entries in debug logs

**"Cannot read properties of undefined" in events:**
- Usually means eventBus or tracer isn't wired. Check DI container.
