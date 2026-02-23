# OpenClaw Lite — User Guide

A practical guide to installing, configuring, and using OpenClaw Lite as your AI agent.

---

## Table of Contents

1. [Installation](#installation)
2. [Authentication](#authentication)
3. [Configuration](#configuration)
4. [Starting the Agent](#starting-the-agent)
5. [Built-in Tools](#built-in-tools)
6. [Plugins](#plugins)
7. [MCP Servers](#mcp-servers)
8. [Instruction Files](#instruction-files)
9. [Memory System](#memory-system)
10. [Sub-Agents](#sub-agents)
11. [Shell Commands & Safety](#shell-commands--safety)
12. [Observability](#observability)
13. [Troubleshooting](#troubleshooting)

---

## Installation

### Prerequisites

- **Node.js** 18+ (22 recommended)
- **npm** 9+
- A **GitHub Copilot** subscription (Individual, Business, or Enterprise)

### Setup

```bash
git clone https://github.com/your-org/openclaw-lite.git
cd openclaw-lite
npm install
npm run build
```

### Verify

```bash
npm test          # All tests should pass
node dist/cli.js --help
```

---

## Authentication

OpenClaw Lite uses GitHub Copilot as its LLM backend. You need to authenticate before the agent can work.

```bash
# Log in (opens browser for GitHub device flow)
node dist/cli.js login

# Check status
node dist/cli.js config show

# Log out
node dist/cli.js logout
```

Your credentials are stored in `~/.copilot/config.json`.

---

## Configuration

Configuration lives at `~/.config/openclaw-lite/config.json` (Linux), `~/Library/Application Support/openclaw-lite/config.json` (macOS), or `%APPDATA%\openclaw-lite\config.json` (Windows).

### Initialize Config

```bash
node dist/cli.js config init
```

### Full Configuration Reference

```jsonc
{
  // Logging
  "logging": {
    "level": "info"           // "debug" | "info" | "warn" | "error"
  },

  // Agent settings
  "agent": {
    "model": {
      "defaultModel": "gpt-5",          // Model for main sessions
      "temperature": 0.7,               // 0.0 = deterministic, 1.0 = creative
      "maxTokens": 4096,                // Max response length
      "availableModels": [              // Models the agent can use
        "gpt-5",
        "claude-sonnet-4.5",
        "claude-opus-4"
      ]
    },
    "modelSelection": {                 // Automatic model selection for sub-agents
      "enabled": true,
      "defaultModel": "gpt-5",
      "taskMappings": {                 // Match task type → preferred models
        "coding": ["gpt-codex-5.3", "gpt-5"],
        "research": ["claude-sonnet-4.5", "gpt-5"],
        "data-processing": ["gpt-5", "gpt-4.1"],
        "general": ["gpt-5"]
      }
    },
    "workspacePath": "/path/to/workspace",  // Where instruction files live
    "instructionFiles": [                    // Files to load into system prompt
      "SOUL.md",
      "AGENTS.md",
      "USER.md",
      "TOOLS.md"
    ]
  },

  // Plugin discovery
  "plugins": {
    "searchPaths": [                    // Where to look for plugins
      "~/.local/share/openclaw-lite/skills",
      "./skills"
    ],
    "autoDiscover": true,               // Scan searchPaths on startup
    "hotReload": {
      "enabled": false,                 // Watch for plugin changes
      "debounceMs": 500,                // Debounce delay
      "watchPatterns": ["skill.json", "SKILL.md", "*.ts", "*.js"]
    }
  },

  // Tracing & observability
  "tracing": {
    "enabled": true,
    "serviceName": "openclaw-lite",
    "samplingRate": 0.1,                // 10% for production, 1.0 for dev
    "sessionMaxAgeDays": 30,            // Auto-cleanup old session data
    "exportEndpoint": null              // Optional: Jaeger/OTLP endpoint
  },

  // MCP servers (see MCP Servers section)
  "mcp": {
    "servers": {}
  }
}
```

### Config CLI

```bash
node dist/cli.js config show              # Show full config
node dist/cli.js config init              # Create default config
node dist/cli.js config get agent.model   # Get specific key
```

### Template Variables

Use these in string values:

| Variable | Expands to |
|----------|-----------|
| `{CONFIG_DIR}` | Config directory (`~/.config/openclaw-lite`) |
| `{DATA_DIR}` | Data directory (`~/.local/share/openclaw-lite`) |
| `{HOME}` | User home directory |
| `${ENV_VAR}` | Any environment variable |

---

## Starting the Agent

```bash
node dist/cli.js start
```

This launches an interactive REPL session. You'll see the agent initialize, connect to MCP servers, load plugins, and build its system prompt.

### REPL Commands

| Command | Description |
|---------|-------------|
| `exit` | Quit the session |
| `history` | Show conversation history |
| Ctrl+C | Graceful shutdown |

### CLI Options

```bash
node dist/cli.js start --model claude-sonnet-4.5
node dist/cli.js start --temperature 0.3
node dist/cli.js start --max-tokens 8192
```

### What Happens on Startup

1. **Bootstrap** — DI container, logging, tracing initialized
2. **Plugins** — Discovered from `searchPaths`, tools registered
3. **MCP** — Configured servers connected, remote tools discovered and registered
4. **Memory** — DuckDB database opened, `search_memory` and `save_memory` tools available
5. **Sub-agents** — Spawn/fork/list/send/status tools registered
6. **Instruction files** — `SOUL.md`, `AGENTS.md`, etc. loaded into system prompt
7. **System prompt** — Built from base prompt + instructions + tool descriptions
8. **Copilot session** — Created with all tools, ready for conversation

---

## Built-in Tools

The agent always has these tools available:

### `read_file`
Read file contents. Supports `offset` and `maxLines` for large files.

### `list_files`
List directory contents. Optional `recursive` mode (max depth 3).

### `exec`
Execute shell commands via `child_process.execFile` (no shell injection). Protected by the [safety guard](#shell-commands--safety).

### `search_memory`
Semantic search over memory files and conversation history. Supports date filters, source filters, and tags.

### `save_memory`
Explicitly store facts, decisions, or preferences in long-term memory. Categorized as `decision`, `preference`, `fact`, `lesson`, `context`, `todo`, or `other`.

### `sessions_spawn`
Spawn a sub-agent for parallel work. Non-blocking — results arrive as messages.

### `sessions_fork`
Fork the current session with context. Two modes: `exact` (full history copy, hits KV cache) or `summary` (structured extraction, smaller context).

### `sessions_list`
List all active sub-agent sessions.

### `sessions_send`
Send a message to another agent session.

### `sessions_status`
Check status of a spawned sub-agent.

---

## Plugins

Plugins extend the agent with custom tools. Each plugin lives in a directory with a `skill.json` manifest.

### Plugin Structure

```
my-plugin/
├── skill.json     # Manifest (required)
├── SKILL.md       # Documentation (optional, loaded into prompt)
└── tools/
    └── my_tool.ts # Tool implementation
```

### skill.json

```json
{
  "id": "my-plugin",
  "version": "1.0.0",
  "name": "My Plugin",
  "description": "What this plugin does",
  "tools": [
    {
      "name": "my_tool",
      "description": "Tool description for the LLM",
      "type": "script",
      "command": "node",
      "args": ["tools/my_tool.js"],
      "schema": {
        "type": "object",
        "properties": {
          "input": { "type": "string", "description": "Input parameter" }
        },
        "required": ["input"]
      }
    }
  ]
}
```

### Plugin Discovery

Plugins are discovered automatically from paths in `plugins.searchPaths`. Default paths:

- `~/.local/share/openclaw-lite/skills`
- `~/workspace/skills`

### Hot Reload

Enable in config to auto-reload plugins when files change:

```json
{
  "plugins": {
    "hotReload": { "enabled": true }
  }
}
```

Or use the CLI:

```bash
node dist/cli.js plugins watch
node dist/cli.js plugins reload ./skills/my-plugin
```

See [Plugin Quick Start](PLUGIN_QUICK_START.md) for a full walkthrough.

---

## MCP Servers

OpenClaw Lite connects to [Model Context Protocol](https://modelcontextprotocol.io/) servers, making their tools available to the agent.

### Configuring MCP Servers

Add servers to `config.json`:

```json
{
  "mcp": {
    "servers": {
      "my-server": {
        "transport": "stdio",
        "command": "npx",
        "args": ["-y", "@modelcontextprotocol/server-filesystem", "/home/user/documents"],
        "name": "Filesystem Server"
      },
      "remote-api": {
        "transport": "http",
        "url": "https://mcp.example.com/sse",
        "headers": {
          "Authorization": "Bearer ${MCP_API_KEY}"
        },
        "name": "Remote API"
      }
    }
  }
}
```

### Transport Types

**stdio** — Spawns a local process and communicates via stdin/stdout.

| Field | Required | Description |
|-------|----------|-------------|
| `transport` | ✅ | `"stdio"` |
| `command` | ✅ | Executable to run (e.g., `"node"`, `"npx"`, `"python3"`) |
| `args` | | Command arguments |
| `env` | | Additional environment variables |

**http** — Connects to a remote MCP server over HTTP (Streamable HTTP / SSE).

| Field | Required | Description |
|-------|----------|-------------|
| `transport` | ✅ | `"http"` |
| `url` | ✅ | Server endpoint URL |
| `headers` | | HTTP headers (e.g., auth tokens) |

### Common Options

| Field | Default | Description |
|-------|---------|-------------|
| `name` | server ID | Human-readable name |
| `timeout` | — | Connection timeout (ms) |
| `reconnect` | `true` | Auto-reconnect on disconnect |
| `reconnectDelay` | `1000` | Delay between reconnect attempts (ms) |
| `maxReconnectAttempts` | `5` | Max reconnection tries |

### How It Works

1. On startup, OpenClaw Lite reads `mcp.servers` from config
2. Connects to each server (spawns stdio processes, opens HTTP connections)
3. Discovers tools from each server via the MCP protocol
4. Registers them in the tool registry as `mcp:<server-id>.<tool-name>`
5. Tools appear in the agent's system prompt and can be called like any other tool
6. On shutdown, all connections are closed gracefully

### Example: Filesystem Access

```json
{
  "mcp": {
    "servers": {
      "fs": {
        "transport": "stdio",
        "command": "npx",
        "args": ["-y", "@modelcontextprotocol/server-filesystem", "/home/user/projects"]
      }
    }
  }
}
```

The agent can now read/write files via the MCP filesystem server's tools.

### Example: Database Query

```json
{
  "mcp": {
    "servers": {
      "sqlite": {
        "transport": "stdio",
        "command": "npx",
        "args": ["-y", "@modelcontextprotocol/server-sqlite", "my-database.db"]
      }
    }
  }
}
```

---

## Instruction Files

OpenClaw Lite loads markdown files from your workspace into the agent's system prompt, giving it persistent personality, knowledge, and context.

### Default Files

| File | Purpose |
|------|---------|
| `SOUL.md` | Agent personality, tone, boundaries |
| `AGENTS.md` | Operational guidelines, workflow conventions |
| `USER.md` | Information about you (name, timezone, preferences) |
| `TOOLS.md` | Local notes about your environment |

### How It Works

- Files are read fresh on each session start (and whenever the system prompt is rebuilt)
- Missing files are silently skipped
- The `workspacePath` config sets where to look
- The `instructionFiles` config controls which files to load

### Configuration

```json
{
  "agent": {
    "workspacePath": "/home/user/my-workspace",
    "instructionFiles": ["SOUL.md", "AGENTS.md", "USER.md", "TOOLS.md", "PROJECT.md"]
  }
}
```

### Tips

- Keep files concise — they consume tokens every turn
- Use `SOUL.md` for personality and tone
- Use `TOOLS.md` for environment-specific notes (SSH hosts, API keys, device names)
- Add custom files (e.g., `PROJECT.md`) by adding them to `instructionFiles`

---

## Memory System

OpenClaw Lite includes a semantic memory system powered by DuckDB and local embeddings.

### How It Works

- **Local embeddings** — Uses `all-MiniLM-L6-v2` (384 dimensions), runs locally, no API calls
- **Semantic search** — Find memories by meaning, not just keywords
- **Generational GC** — Memories are organized into tiers (Gen 0/1/2). Frequently accessed memories get promoted; stale ones get demoted and eventually cleaned up
- **Automatic compaction** — When sessions end, key facts are extracted and saved to memory

### Tools

The agent has two memory tools:

- **`search_memory`** — Search by natural language query. Filters: date range, source type (`memory`, `daily`, `conversation`), tags
- **`save_memory`** — Explicitly store something worth remembering. Categories: `decision`, `preference`, `fact`, `lesson`, `context`, `todo`

### Data Location

Memory database: `~/.local/share/openclaw-lite/memory.duckdb`

See [Memory System docs](MEMORY_SYSTEM.md) for architecture details.

---

## Sub-Agents

The agent can spawn independent sub-agents for parallel work.

### Spawning

The agent uses `sessions_spawn` to create a sub-agent with a specific task. Sub-agents run independently and send results back when done.

### Forking

`sessions_fork` creates a sub-agent with context from the current conversation:

- **`exact`** — Copies the full session state. Fast first response (hits KV cache), but uses the same context window
- **`summary`** — Extracts structured facts (decisions, constraints, tasks) into a smaller context. Better for large conversations

### Coordination

- **`sessions_send`** — Send messages between agents
- **`sessions_list`** — See all active agents
- **`sessions_status`** — Check on a specific agent

### Model Selection

Sub-agents can use different models based on task type. Configure in `agent.modelSelection.taskMappings`:

```json
{
  "coding": ["gpt-codex-5.3", "gpt-5"],
  "research": ["claude-sonnet-4.5", "gpt-5"]
}
```

---

## Shell Commands & Safety

The `exec` tool runs shell commands using `child_process.execFile` (no shell injection possible).

### Three-Tier Safety Guard

Every command goes through a safety guard before execution:

| Tier | Action | Examples |
|------|--------|---------|
| **Allow** | Run immediately | `ls`, `cat`, `git status`, `find` (within workspace) |
| **Block** | Refuse to run | `rm -rf /`, `dd if=/dev/zero of=/dev/sda`, system file writes |
| **Approve** | Ask user first | `sudo ...`, `rm` outside workspace, network tools |

### How It Works

1. **Pattern rules** check first (deterministic, fast):
   - Read-only commands in workspace → auto-allow
   - Destructive commands targeting system paths → auto-block
2. **LLM fallback** for ambiguous cases:
   - A lightweight, tool-free session evaluates the command
   - Uses `gpt-4o-mini` at temperature 0.1 (fast, cheap, deterministic)
   - Returns allow/block/approve with a reason
3. **User approval** for `approve` tier:
   - CLI shows the command and reason
   - User types `y` or `n`

### Approval Prompt

When a command needs approval, you'll see:

```
┌─────────────────────────────────────────────┐
│  🔒 Command requires approval               │
│                                              │
│  Command: rm -rf /tmp/old-builds             │
│  Reason:  Destructive command outside ws     │
│                                              │
│  Allow execution? (y/n):                     │
└─────────────────────────────────────────────┘
```

---

## Observability

### Session Directories

Each agent session creates a directory at `~/.local/share/openclaw-lite/sessions/<date>_<id>/` containing:

| File | Content |
|------|---------|
| `session.json` | Session metadata (model, start time, config) |
| `log.jsonl` | Structured log entries (JSON lines) |
| `spans.jsonl` | OpenTelemetry trace spans |

### Sensitive Data Redaction

All logs and traces are automatically redacted:

- **Value-based** — Regex patterns for tokens, API keys, passwords
- **Key-based** — Fields named `password`, `secret`, `token`, etc. are masked

### Session Cleanup

Old session directories are automatically deleted after `tracing.sessionMaxAgeDays` (default: 30 days).

### Tracing Configuration

```json
{
  "tracing": {
    "enabled": true,
    "samplingRate": 0.1,
    "sessionMaxAgeDays": 30,
    "exportEndpoint": "http://localhost:4318/v1/traces"
  }
}
```

| Sampling Rate | Overhead | Use Case |
|---------------|----------|----------|
| `1.0` (100%) | ~43% | Development / debugging |
| `0.1` (10%) | ~5% | Production |
| `0.0` (0%) | 0% | Disabled |

---

## Troubleshooting

### "Authentication failed"

```bash
node dist/cli.js login    # Re-authenticate
```

Make sure you have an active GitHub Copilot subscription.

### "MCP server connection failed"

- Check the server command exists and is executable
- For stdio servers: run the command manually to verify it works
- For HTTP servers: verify the URL is reachable
- Check logs for detailed error messages

### "No tools available"

- Verify plugins exist in `searchPaths` directories
- Check `skill.json` is valid JSON
- Run `node dist/cli.js plugins list` to see discovered plugins

### OOM / Signal 9

- The Copilot SDK + model inference can be memory-intensive
- Ensure at least 2GB RAM available
- Consider using a lighter model (`gpt-4o-mini` instead of `gpt-5`)

### Large tool output truncated

Tool outputs > 2KB are saved to a temp file. The agent sees a preview (first 500 chars) and can read the full output using the `read_tool_output` built-in tool. Output files are cleaned up when the session ends or after 24 hours.

### Config not loading

- Check file location: `~/.config/openclaw-lite/config.json` (Linux)
- Validate JSON syntax
- Run `node dist/cli.js config show` to see the resolved config

---

## CLI Reference

```bash
node dist/cli.js start         # Start interactive agent session
node dist/cli.js login         # Authenticate with GitHub Copilot
node dist/cli.js logout        # Remove stored credentials
node dist/cli.js config show   # Show current configuration
node dist/cli.js config init   # Create default config file
node dist/cli.js config get <key>  # Get specific config value
node dist/cli.js plugins list  # List discovered plugins
node dist/cli.js plugins watch # Enable hot-reload
node dist/cli.js plugins reload <path>  # Reload specific plugin
```
