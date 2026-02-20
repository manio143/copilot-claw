# MCP Integration Layer Specification

**Version:** 1.0  
**Date:** 2026-02-20  
**Status:** Draft

## Overview

This document specifies the MCP (Model Context Protocol) integration layer for OpenClaw Lite. The integration layer enables native support for MCP servers, exposing their tools directly to the Copilot SDK agent runtime without requiring external CLI tools.

## Goals

1. **Native Integration:** Use MCP SDK directly, no mcporter CLI dependency
2. **Zero-Friction Discovery:** Auto-discover and register all MCP tools at startup
3. **Transparent to Agent:** MCP tools appear as native Copilot SDK tools
4. **Robust Lifecycle:** Manage server connections, reconnection, graceful shutdown
5. **Developer-Friendly:** Simple config format, clear error messages
6. **Extensible:** Support stdio, HTTP/SSE transports; custom MCP servers

## Non-Goals

- Building MCP servers (we consume existing ones)
- MCP protocol extensions
- Visual MCP server management UI (CLI/config only for v1)

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Copilot SDK Agent                    │
│                   (tool calling layer)                  │
└────────────────────┬────────────────────────────────────┘
                     │ Tool calls
                     ▼
┌─────────────────────────────────────────────────────────┐
│              MCP Integration Layer (Core)               │
│  ┌────────────────────────────────────────────────────┐ │
│  │  MCPManager                                        │ │
│  │  - Server lifecycle                                │ │
│  │  - Tool discovery & registration                   │ │
│  │  - Connection pooling                              │ │
│  └────────────────────────────────────────────────────┘ │
│  ┌────────────────────────────────────────────────────┐ │
│  │  MCPServerConnection (per server)                  │ │
│  │  - MCP SDK Client wrapper                          │ │
│  │  - Transport management (stdio/HTTP)               │ │
│  │  - Error handling & reconnection                   │ │
│  └────────────────────────────────────────────────────┘ │
└────────────────────┬────────────────────────────────────┘
                     │ JSON-RPC 2.0
                     ▼
┌─────────────────────────────────────────────────────────┐
│                    MCP Servers                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │ filesystem   │  │ brave-search │  │   sqlite     │  │
│  │   (stdio)    │  │    (HTTP)    │  │   (stdio)    │  │
│  └──────────────┘  └──────────────┘  └──────────────┘  │
└─────────────────────────────────────────────────────────┘
```

---

## Core Components

### 1. MCPManager

**Responsibilities:**
- Load MCP server configuration
- Initialize and manage multiple MCP server connections
- Discover tools from all connected servers
- Register tools with Copilot SDK
- Handle server lifecycle (start, stop, reconnect)
- Provide unified tool calling interface

**Public API:**
```typescript
class MCPManager {
  constructor(config: MCPConfig);
  
  // Lifecycle
  async initialize(): Promise<void>;
  async shutdown(): Promise<void>;
  
  // Server management
  async connectServer(serverConfig: MCPServerConfig): Promise<void>;
  async disconnectServer(serverName: string): Promise<void>;
  async reconnectServer(serverName: string): Promise<void>;
  
  // Tool management
  async discoverTools(serverName?: string): Promise<MCPTool[]>;
  async registerTools(copilotSdk: CopilotSDK): Promise<void>;
  
  // Tool execution
  async callTool(serverName: string, toolName: string, args: any): Promise<any>;
  
  // Status
  getStatus(): MCPManagerStatus;
  getServerStatus(serverName: string): MCPServerStatus;
}
```

### 2. MCPServerConnection

**Responsibilities:**
- Wrap MCP SDK Client for a single server
- Manage transport (stdio or HTTP)
- Handle connection state and reconnection logic
- Cache tool definitions
- Provide error context

**Public API:**
```typescript
class MCPServerConnection {
  constructor(config: MCPServerConfig);
  
  async connect(): Promise<void>;
  async disconnect(): Promise<void>;
  async reconnect(): Promise<void>;
  
  async listTools(): Promise<MCPTool[]>;
  async callTool(toolName: string, args: any): Promise<any>;
  
  isConnected(): boolean;
  getStatus(): MCPServerStatus;
}
```

### 3. MCPToolRegistry

**Responsibilities:**
- Maintain mapping of tool names to servers
- Handle tool name collisions (namespacing)
- Provide tool lookup by name
- Track tool usage statistics (optional)

**Public API:**
```typescript
class MCPToolRegistry {
  registerTool(serverName: string, tool: MCPTool): void;
  unregisterTool(toolName: string): void;
  
  getTool(toolName: string): RegisteredMCPTool | undefined;
  getAllTools(): RegisteredMCPTool[];
  getToolsByServer(serverName: string): RegisteredMCPTool[];
  
  resolveCollision(toolName: string, serverName: string): string;
}
```

---

## Configuration Format

### Configuration File Location

Default: `~/.config/openclaw-lite/mcp.json`

Environment override: `OPENCLAW_LITE_MCP_CONFIG`

### Schema

```json
{
  "$schema": "https://openclaw.ai/schemas/mcp-config.json",
  "version": "1.0",
  "settings": {
    "autoConnect": true,
    "reconnectAttempts": 3,
    "reconnectDelayMs": 1000,
    "toolNamespacing": "auto"
  },
  "mcpServers": {
    "filesystem": {
      "enabled": true,
      "transport": "stdio",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/home/user/workspace"],
      "env": {},
      "description": "Local filesystem access"
    },
    "brave-search": {
      "enabled": true,
      "transport": "stdio",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-brave-search"],
      "env": {
        "BRAVE_API_KEY": "${BRAVE_API_KEY}"
      },
      "description": "Web search via Brave API"
    },
    "postgres": {
      "enabled": false,
      "transport": "stdio",
      "command": "mcp-server-postgres",
      "args": [],
      "env": {
        "DATABASE_URL": "${DATABASE_URL}"
      },
      "description": "PostgreSQL database access"
    },
    "custom-api": {
      "enabled": true,
      "transport": "http",
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer ${API_TOKEN}"
      },
      "description": "Custom HTTP MCP server"
    }
  }
}
```

### Configuration Schema (TypeScript)

```typescript
interface MCPConfig {
  version: string;
  settings: MCPSettings;
  mcpServers: Record<string, MCPServerConfig>;
}

interface MCPSettings {
  autoConnect: boolean;           // Auto-connect on startup
  reconnectAttempts: number;      // Max reconnection attempts
  reconnectDelayMs: number;       // Delay between reconnects
  toolNamespacing: 'auto' | 'always' | 'never';  // Tool name collision strategy
}

interface MCPServerConfig {
  enabled: boolean;
  transport: 'stdio' | 'http';
  description?: string;
  
  // stdio transport
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  
  // HTTP transport
  url?: string;
  headers?: Record<string, string>;
}
```

### Environment Variable Interpolation

Support `${VAR_NAME}` syntax in:
- `env` values
- `url`
- `headers`

Fail loudly if required env var is missing.

---

## Tool Registration Strategy

### 1. Tool Naming

**Default (auto):**
- If tool name is unique across all servers: use bare name
- If collision detected: prefix with server name

Example:
```
filesystem server → read_file()
sqlite server → read_file()

Registered as:
- filesystem_read_file()
- sqlite_read_file()
```

**Always namespace:**
- All tools prefixed: `{server}_{tool}`

**Never namespace:**
- Use bare names, fail on collision

### 2. Tool Metadata Mapping

MCP Tool → Copilot SDK Tool:

```typescript
// MCP tool format
{
  name: "read_file",
  description: "Read contents of a file",
  inputSchema: {
    type: "object",
    properties: {
      path: { type: "string" }
    },
    required: ["path"]
  }
}

// Copilot SDK tool format
{
  name: "filesystem_read_file",
  description: "Read contents of a file (via filesystem server)",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string" }
    },
    required: ["path"]
  },
  async execute(args) {
    return await mcpManager.callTool('filesystem', 'read_file', args);
  }
}
```

### 3. Registration Flow

```
1. MCPManager.initialize()
   ↓
2. For each enabled server in config:
   a. Connect to server
   b. Call server.listTools()
   c. Store tools in registry
   ↓
3. MCPManager.registerTools(copilotSdk)
   ↓
4. For each tool in registry:
   a. Resolve final tool name (namespace if needed)
   b. Create Copilot SDK tool wrapper
   c. Register with copilotSdk.registerTool()
```

---

## Lifecycle Management

### Startup Sequence

```
1. Load MCP config from file
2. Validate config schema
3. Interpolate environment variables
4. Create MCPManager instance
5. MCPManager.initialize()
   - Connect to all enabled servers (parallel)
   - Discover tools from each server
   - Build tool registry
6. Register tools with Copilot SDK
7. Mark as ready
```

### Runtime Operations

**Tool Call:**
```
1. Agent calls tool via Copilot SDK
2. Tool wrapper invokes MCPManager.callTool()
3. MCPManager looks up server connection
4. MCPServerConnection.callTool()
5. MCP SDK Client sends JSON-RPC request
6. Parse response, return to agent
```

**Server Disconnect:**
```
1. Detect disconnection (transport error)
2. Mark server as disconnected
3. Attempt reconnection (with backoff)
4. If successful: rediscover tools, update registry
5. If failed after N attempts: mark server as failed
6. Log error, optionally notify agent
```

### Shutdown Sequence

```
1. MCPManager.shutdown()
2. Stop accepting new tool calls
3. Wait for in-flight calls to complete (timeout: 5s)
4. Disconnect all servers (parallel)
5. Clean up resources
```

---

## Error Handling

### Error Types

```typescript
enum MCPErrorType {
  CONFIG_INVALID = 'config_invalid',
  SERVER_CONNECT_FAILED = 'server_connect_failed',
  SERVER_DISCONNECTED = 'server_disconnected',
  TOOL_NOT_FOUND = 'tool_not_found',
  TOOL_CALL_FAILED = 'tool_call_failed',
  TIMEOUT = 'timeout',
  UNKNOWN = 'unknown'
}

class MCPError extends Error {
  constructor(
    public type: MCPErrorType,
    public serverName: string | null,
    public toolName: string | null,
    message: string,
    public cause?: Error
  ) {
    super(message);
  }
}
```

### Error Handling Strategy

**Server Connection Errors:**
- Log error with context
- Attempt reconnection (with exponential backoff)
- Continue with other servers (don't block startup)
- Tools from failed server are unavailable but don't crash system

**Tool Call Errors:**
- Catch all errors in tool wrapper
- Return structured error to agent:
  ```json
  {
    "error": true,
    "type": "tool_call_failed",
    "message": "Failed to read file: permission denied",
    "serverName": "filesystem",
    "toolName": "read_file"
  }
  ```
- Let agent handle gracefully

**Config Errors:**
- Fail fast on startup if config is invalid
- Provide clear error messages with line numbers if possible

---

## Security Considerations

### 1. Filesystem Access

MCP filesystem servers can be scoped to specific directories:
```json
{
  "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-filesystem", "/allowed/path"]
}
```

**Policy:**
- Never grant unrestricted filesystem access
- Use workspace-scoped paths by default
- Require explicit user approval for home directory access

### 2. Environment Variables

Sensitive values (API keys, tokens) should be:
- Stored in environment variables
- Interpolated at runtime
- Never logged or exposed in errors

### 3. HTTP Transport

For HTTP MCP servers:
- Use HTTPS in production
- Validate TLS certificates
- Support custom CA certificates if needed
- Set reasonable timeouts

### 4. Command Injection

When executing stdio servers:
- Never interpolate user input into command/args
- Validate command paths
- Use subprocess sandboxing where available

---

## Testing Strategy

### Unit Tests

**MCPServerConnection:**
- Connect/disconnect/reconnect cycles
- Tool discovery parsing
- Error handling for bad responses
- Timeout handling

**MCPToolRegistry:**
- Tool registration
- Name collision resolution
- Tool lookup

**MCPManager:**
- Multi-server orchestration
- Tool registration with Copilot SDK
- Graceful degradation when servers fail

### Integration Tests

**With Real MCP Servers:**
- Filesystem server (read/write operations)
- Memory server (simple in-process test server)
- HTTP server (mock HTTP endpoint)

**Scenarios:**
- Normal operation: connect → discover → call tools → disconnect
- Server crashes during tool call
- Server unavailable at startup (should not block)
- Reconnection after disconnect
- Multiple servers with same tool names

### Manual Testing Checklist

- [ ] Load valid config, connect to all servers
- [ ] Load config with invalid server, system still starts
- [ ] Call tool successfully
- [ ] Call tool with invalid args, get error
- [ ] Kill MCP server process, system reconnects
- [ ] Shutdown cleanly, all processes terminated
- [ ] Config with env vars, interpolation works
- [ ] Config hot-reload (stretch goal)

---

## Implementation Phases

### Phase 1: Core Foundation (Week 1)
**Goal:** Basic MCP integration working

- [ ] Define TypeScript interfaces
- [ ] Implement MCPServerConnection (stdio only)
- [ ] Implement MCPManager (single server)
- [ ] Load config from JSON file
- [ ] Connect to filesystem server
- [ ] Discover and list tools
- [ ] Unit tests for core components

**Deliverable:** Can connect to one MCP server and list its tools

### Phase 2: Tool Registration (Week 1)
**Goal:** Tools callable by agent

- [ ] Implement MCPToolRegistry
- [ ] Register MCP tools with Copilot SDK
- [ ] Implement tool call wrapper
- [ ] Error handling for tool calls
- [ ] Integration test: agent calls MCP tool successfully

**Deliverable:** Agent can call tools from MCP server

### Phase 3: Multi-Server Support (Week 2)
**Goal:** Multiple servers, robust lifecycle

- [ ] Multi-server connection (parallel)
- [ ] Tool namespacing (collision resolution)
- [ ] Reconnection logic with backoff
- [ ] Graceful degradation (one server fails, others work)
- [ ] Integration tests with 2+ servers

**Deliverable:** Multiple MCP servers working concurrently

### Phase 4: HTTP Transport & Polish (Week 2)
**Goal:** Production-ready

- [ ] HTTP transport support
- [ ] Environment variable interpolation
- [ ] Comprehensive error messages
- [ ] Logging and observability hooks
- [ ] Documentation and examples
- [ ] Performance testing (100+ tool calls)

**Deliverable:** Production-ready MCP integration layer

---

## Dependencies

### Required NPM Packages

```json
{
  "dependencies": {
    "@modelcontextprotocol/sdk": "^1.0.0",
    "zod": "^3.22.0"  // Config validation
  },
  "devDependencies": {
    "@types/node": "^20.0.0",
    "vitest": "^1.0.0"
  }
}
```

### System Requirements

- Node.js 18+ (for MCP SDK)
- Unix-like OS for stdio transport (Linux/macOS)
- Windows: WSL or stdio emulation layer

---

## Configuration Examples

### Minimal Setup (Filesystem Only)

```json
{
  "version": "1.0",
  "settings": {
    "autoConnect": true,
    "reconnectAttempts": 3,
    "reconnectDelayMs": 1000,
    "toolNamespacing": "auto"
  },
  "mcpServers": {
    "filesystem": {
      "enabled": true,
      "transport": "stdio",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "."]
    }
  }
}
```

### Full-Featured Setup

```json
{
  "version": "1.0",
  "settings": {
    "autoConnect": true,
    "reconnectAttempts": 5,
    "reconnectDelayMs": 2000,
    "toolNamespacing": "auto"
  },
  "mcpServers": {
    "filesystem": {
      "enabled": true,
      "transport": "stdio",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/home/user/workspace"],
      "description": "Workspace filesystem access"
    },
    "brave-search": {
      "enabled": true,
      "transport": "stdio",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-brave-search"],
      "env": {
        "BRAVE_API_KEY": "${BRAVE_API_KEY}"
      },
      "description": "Web search"
    },
    "sqlite": {
      "enabled": true,
      "transport": "stdio",
      "command": "mcp-server-sqlite",
      "args": ["--db-path", "./memory.db"],
      "description": "Persistent memory storage"
    },
    "github": {
      "enabled": true,
      "transport": "stdio",
      "command": "mcp-server-github",
      "env": {
        "GITHUB_TOKEN": "${GITHUB_TOKEN}"
      },
      "description": "GitHub API access"
    },
    "custom-backend": {
      "enabled": true,
      "transport": "http",
      "url": "https://api.example.com/mcp",
      "headers": {
        "Authorization": "Bearer ${BACKEND_TOKEN}",
        "X-Client-ID": "openclaw-lite"
      },
      "description": "Custom company API"
    }
  }
}
```

---

## Open Questions

1. **Hot Reload:** Should config changes auto-reload, or require restart?
   - **Recommendation:** v1 = restart required, v2 = hot reload

2. **Tool Versioning:** How to handle MCP servers updating tool schemas?
   - **Recommendation:** Rediscover tools on reconnect

3. **Logging:** What level of observability do we need?
   - **Recommendation:** Structured logs (JSON) with levels: error, warn, info, debug

4. **Metrics:** Should we expose Prometheus-style metrics?
   - **Recommendation:** Not in v1, add later if needed

5. **Concurrency:** Max parallel tool calls per server?
   - **Recommendation:** No limit in v1 (trust MCP server to handle load)

---

## Success Criteria

**Phase 1 Success:**
- [ ] Can connect to filesystem MCP server
- [ ] Can list tools from server
- [ ] Config loads and validates correctly
- [ ] Unit tests pass

**Phase 2 Success:**
- [ ] Agent can call MCP tool and get result
- [ ] Errors propagate cleanly to agent
- [ ] Integration test: read file via filesystem server

**Phase 3 Success:**
- [ ] 3+ MCP servers connected simultaneously
- [ ] Tool name collisions resolved automatically
- [ ] One server fails, others still work
- [ ] Reconnection works after server crash

**Phase 4 Success:**
- [ ] HTTP MCP server support working
- [ ] Env var interpolation working
- [ ] Clean error messages for all failure modes
- [ ] Documentation complete
- [ ] Ready for production use

---

## Future Enhancements (Post v1)

- **Streaming:** Support MCP streaming responses for long operations
- **Resources:** MCP resource support (not just tools)
- **Prompts:** MCP prompt support for few-shot examples
- **Config UI:** Web UI for managing MCP servers
- **Marketplace:** Browse and install MCP servers from registry
- **Custom Transports:** WebSocket, named pipes, etc.
- **Rate Limiting:** Per-server rate limits
- **Caching:** Cache tool results where appropriate
- **Tool Composition:** Chain multiple MCP tools together

---

## References

- [MCP Specification](https://spec.modelcontextprotocol.io/)
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)
- [MCP Servers](https://github.com/modelcontextprotocol/servers)
- [GitHub Copilot SDK](https://github.com/github/copilot-sdk)
- [OpenClaw mcporter skill](https://github.com/openclaw/openclaw/tree/main/skills/mcporter)

---

**Document Status:** Ready for review and implementation planning

**Next Steps:**
1. Review with team
2. Refine based on feedback
3. Create GitHub issues for each phase
4. Begin Phase 1 implementation
