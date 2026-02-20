# MCP Integration Tests

## Overview

Integration tests for the MCP (Model Context Protocol) integration layer.

## Prerequisites

MCP SDK must be installed:

```bash
npm install @modelcontextprotocol/sdk
```

## Running Tests

```bash
# Run all MCP integration tests
npm test -- tests/integration/mcp/

# Run specific test
npm test -- tests/integration/mcp/mcp-manager.integration.test.ts
```

## Testing with Real MCP Servers

To test with actual MCP servers (optional):

1. **Install filesystem server:**
   ```bash
   npm install -g @modelcontextprotocol/server-filesystem
   ```

2. **Create test config:**
   ```json
   {
     "mcp": {
       "servers": {
         "filesystem": {
           "name": "Filesystem Server",
           "transport": "stdio",
           "command": "npx",
           "args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"]
         }
       }
     }
   }
   ```

3. **Run tests:**
   ```bash
   npm test -- tests/integration/mcp/
   ```

## Mocking

Integration tests use mocked MCP SDK by default. To test with real servers, remove the `jest.mock()` calls.

## Coverage

Integration tests verify:

- ✅ DI container resolution
- ✅ Configuration loading
- ✅ Manager initialization
- ✅ Connection lifecycle
- ✅ Tool discovery
- ✅ Error handling
