# MCP Integration Module

Model Context Protocol (MCP) integration for OpenClaw Lite.

## Overview

This module provides:
- Connection management for MCP servers (stdio + HTTP transports)
- Tool discovery and registry
- Multi-server orchestration

## Architecture

```
src/mcp/
├── domain/              # Interfaces and domain models
│   ├── IMCPManager.ts
│   ├── IMCPServerConnection.ts
│   ├── IMCPToolRegistry.ts
│   ├── MCPServer.ts
│   ├── MCPTool.ts
│   └── errors/
├── application/         # Implementations
│   ├── MCPManager.ts
│   ├── MCPServerConnection.ts
│   └── MCPToolRegistry.ts
└── index.ts            # Public API
```

## Usage

### Configuration

Add to `config.json`:

```json
{
  "mcp": {
    "servers": {
      "filesystem": {
        "name": "Filesystem Server",
        "transport": "stdio",
        "command": "npx",
        "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path"]
      },
      "remote-api": {
        "name": "Remote API Server",
        "transport": "http",
        "url": "http://localhost:3000/mcp",
        "headers": {
          "Authorization": "Bearer token"
        }
      }
    }
  }
}
```

### Initialization

```typescript
import { Container, Tokens } from './composition';
import { IMCPManager } from './mcp/domain/IMCPManager';

// Resolve manager
const manager = Container.resolve<IMCPManager>(Tokens.IMCPManager);

// Initialize
await manager.initialize();

// Connect to all servers
await manager.connectAll();

// Discover tools
const toolsResult = await manager.discoverTools();
```

### Accessing Tools

```typescript
// Get all tools
const tools = toolRegistry.getAll();

// Get tool by namespaced name
const tool = toolRegistry.get('filesystem:read_file');

// Get tools from specific server
const fsTools = toolRegistry.getByServer('filesystem');
```

## Supported Transports

- ✅ **stdio**: Local MCP servers (command-line processes)
- ✅ **HTTP**: Remote MCP servers via Streamable HTTP/SSE

## Error Handling

All operations return `Result<T, DomainError>`:

```typescript
const result = await manager.connectAll();

if (result.isFailure()) {
  console.error('Connection failed:', result.getError().message);
} else {
  console.log('Connected successfully');
}
```

## Events

The MCP manager publishes events:

- `mcp.tools.discovered`: When tools are discovered from servers

## Dependencies

- `@modelcontextprotocol/sdk`: MCP protocol implementation
- Core infrastructure: ILogger, ITracer, IEventBus
- Platform: IProcessManager (for stdio transport)

## Testing

```bash
# Unit tests
npm test -- tests/unit/mcp/

# Integration tests
npm test -- tests/integration/mcp/
```

## Configuration Options

### Stdio Transport

```json
{
  "transport": "stdio",
  "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path"],
  "env": {
    "NODE_ENV": "production"
  },
  "reconnect": true,
  "reconnectDelay": 1000,
  "maxReconnectAttempts": 5
}
```

### HTTP Transport

```json
{
  "transport": "http",
  "url": "http://localhost:3000/mcp",
  "headers": {
    "Authorization": "Bearer token",
    "X-Custom-Header": "value"
  },
  "reconnect": true,
  "reconnectDelay": 2000,
  "maxReconnectAttempts": 3
}
```

## References

- [MCP Documentation](https://modelcontextprotocol.io/)
- [MCP SDK on npm](https://www.npmjs.com/package/@modelcontextprotocol/sdk)
- [Example Config](../../config/mcp.example.json)
