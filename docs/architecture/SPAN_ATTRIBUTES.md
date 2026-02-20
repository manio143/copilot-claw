# Span Attributes Standards

## Overview

This document defines standard span attributes and events for OpenClaw Lite tracing.

## Attribute Naming Conventions

Follow OpenTelemetry semantic conventions:
- Use lowercase with dots: `service.operation.attribute`
- Boolean values: `true` | `false`
- Counts/IDs: numbers or strings
- Lists: JSON.stringify(array)

## Plugin Discovery Attributes

### Span Names
- `PluginDiscoveryService.discover`
- `PluginDiscoveryService.discoverFromConfig`
- `PluginOrchestrator.discoverAndLoadAll`
- `PluginManifestValidator.validate`
- `SkillMdParser.parse`
- `PluginConflictDetector.detectConflicts`

### Attributes
- `plugin.discovery.directories`: JSON array of directories to scan
- `plugin.discovery.directoryCount`: Number of directories to scan
- `plugin.discovery.found`: Number of plugins discovered
- `plugin.discovery.errors`: Number of errors during discovery
- `plugin.discovery.allPaths`: JSON array of all search paths (config + env + defaults)
- `plugin.manifest.valid`: Boolean validation result
- `plugin.manifest.name`: Plugin name from manifest
- `plugin.manifest.version`: Plugin version
- `plugin.manifest.type`: Plugin type (skill, adapter, etc.)
- `plugin.manifest.error.count`: Number of validation errors
- `plugin.conflicts.checked`: Number of plugins checked for conflicts
- `plugin.conflicts.found`: Total conflicts detected
- `plugin.conflicts.duplicate_names`: Number of duplicate name conflicts
- `plugin.conflicts.duplicate_ids`: Number of duplicate ID conflicts
- `plugin.conflicts.tool_collisions`: Number of tool name collisions

### Events
- `plugin.discovery.directory.scanning`: Starting to scan a directory
  - `directory.path`: Path being scanned
- `plugin.discovery.directory.scanned`: Finished scanning a directory
  - `directory.path`: Path that was scanned
  - `plugins.found`: Number of plugins found in directory
- `plugin.discovery.partialFailure`: Some directories failed to scan
  - `errors`: JSON array of error messages
- `plugin.manifest.loaded`: Manifest file read successfully
  - `manifest.path`: Path to manifest file
- `plugin.skillmd.parsed`: SKILL.md parsed successfully
  - `skillmd.path`: Path to SKILL.md file
  - `instructions.length`: Length of instructions text
- `plugin.validation.failed`: Validation error occurred
  - `error.message`: Validation error message
- `plugin.conflict.detected`: Conflict found between plugins
  - `conflict.type`: Type of conflict (duplicate_name, duplicate_id, tool_collision)
  - `plugin1.id`: First plugin ID
  - `plugin2.id`: Second plugin ID

## Process Management Attributes

### Span Names
- `ProcessManager.spawn`
- `ProcessManager.kill`
- `ProcessManager.killGracefully`

### Attributes
- `process.command`: Command being executed
- `process.args`: JSON array of arguments
- `process.pid`: Process ID (when available)
- `process.platform`: OS platform (win32, linux, darwin)
- `process.timeout_ms`: Timeout in milliseconds (for graceful kill)
- `process.spawn.error`: Error message if spawn fails
- `process.kill.error`: Error message if kill fails
- `process.kill.graceful`: Boolean indicating if process exited gracefully
- `process.signal`: Signal sent (SIGTERM, SIGKILL, WM_CLOSE)

### Events
- `process.spawning`: About to spawn process
  - `process.command`: Command to execute
  - `process.args`: JSON array of arguments
- `process.spawned`: Process successfully started
  - `process.pid`: Process ID
- `process.signal.sent`: Signal sent to process
  - `process.signal`: Signal name (SIGTERM, SIGKILL, WM_CLOSE)
  - `process.timeout`: Timeout value in milliseconds
- `process.graceful_signal_sent`: Graceful signal sent
  - `signal`: Signal name
- `process.graceful_timeout`: Graceful shutdown timeout expired
  - `timeoutMs`: Timeout value
- `process.force.kill`: Forcefully killing process
  - `process.reason`: Reason for force kill (e.g., 'graceful-timeout')
- `process.already_dead`: Process was already dead
  - `pid`: Process ID

## MCP Integration Attributes

### Span Names
- `MCPManager.initialize`
- `MCPManager.connectAll`
- `MCPManager.disconnect`
- `MCPManager.disconnectAll`
- `MCPManager.discoverTools`
- `MCPServerConnection.connect`
- `MCPServerConnection.disconnect`
- `MCPServerConnection.listTools`
- `MCPServerConnection.callTool`

### Attributes
- `mcp.server.id`: Server identifier
- `mcp.server.transport`: Transport type (stdio, http)
- `mcp.servers.count`: Number of configured servers
- `mcp.servers.connected`: Number of connected servers
- `mcp.servers.failed`: Number of failed connections
- `mcp.tools.count`: Number of tools discovered
- `mcp.tool.name`: Tool name
- `mcp.tool.namespaced`: Namespaced tool name (server:tool)

### Events
- `mcp.discovery.started`: Tool discovery beginning
  - `server.count`: Number of servers to discover from
- `mcp.server.connecting`: Attempting server connection
  - `server.id`: Server being connected
  - `transport`: Transport type
- `mcp.server.connected`: Server connection successful
  - `server.id`: Connected server ID
- `mcp.server.tools.discovered`: Tools discovered from server
  - `server.id`: Server ID
  - `tools.count`: Number of tools found
- `mcp.discovery.completed`: Tool discovery finished
  - `tools.total`: Total number of tools discovered
- `mcp.tool.called`: Tool invocation started
  - `tool.name`: Tool being invoked
  - `server.id`: Server providing the tool
- `mcp.tool.result`: Tool invocation completed
  - `tool.name`: Tool that was invoked
  - `success`: Boolean result

## Status Codes

Follow OpenTelemetry conventions:
- `'ok'`: Success
- `'error'`: Failure with message

When using span.setStatus():
```typescript
// Success
span.setStatus('ok');

// Failure
span.setStatus('error', error.message);
```

## Error Recording

Always record exceptions when catching errors:

```typescript
try {
  // operation
} catch (error: any) {
  span.setAttribute('operation.error', error.message);
  span.setStatus('error', error.message);
  return Result.fail(...);
}
```

## Context Propagation

**⚠️ Limitation:** Context propagation is NOT currently automatic.

- Each span gets a unique `traceId` and `spanId`
- `parentSpanId` is NOT automatically set for nested spans
- Spans created via nested `tracer.span()` calls are independent

See: `docs/architecture/TRACING_LIMITATIONS.md`

**Workaround:** For now, spans are tracked independently. Future work will add proper context propagation via:
- AsyncLocalStorage integration
- Global OpenTelemetry context registration
- Manual context passing

## Performance Guidelines

- Keep attribute values small (<1KB)
- Use JSON.stringify() only for small arrays/objects
- Avoid logging sensitive data (tokens, passwords, API keys)
- Limit span events to <10 per span
- Total span size should be <100KB

## Example Usage

### Plugin Discovery

```typescript
await tracer.span('plugin.discovery', async (span) => {
  span.setAttribute('plugin.discovery.directories', JSON.stringify(dirs));
  span.setAttribute('plugin.discovery.directoryCount', dirs.length);
  
  span.addEvent('plugin.discovery.started');
  
  const plugins = await scanDirectories(dirs);
  
  span.setAttribute('plugin.discovery.found', plugins.length);
  span.addEvent('plugin.discovery.completed', {
    'plugins.count': plugins.length
  });
  
  span.setStatus('ok');
});
```

### Process Management

```typescript
await tracer.span('ProcessManager.spawn', async (span) => {
  span.setAttribute('process.command', command);
  span.setAttribute('process.args', JSON.stringify(args));
  
  span.addEvent('process.spawning', {
    'process.command': command
  });
  
  const child = spawn(command, args);
  
  span.setAttribute('process.pid', child.pid);
  span.addEvent('process.spawned', {
    'process.pid': child.pid
  });
  
  span.setStatus('ok');
});
```

### MCP Tool Discovery

```typescript
await tracer.span('MCPManager.discoverTools', async (span) => {
  span.addEvent('mcp.discovery.started', {
    'server.count': servers.length
  });
  
  for (const server of servers) {
    const tools = await server.listTools();
    
    span.addEvent('mcp.server.tools.discovered', {
      'server.id': server.id,
      'tools.count': tools.length
    });
  }
  
  span.addEvent('mcp.discovery.completed', {
    'tools.total': allTools.length
  });
  
  span.setAttribute('mcp.tools.count', allTools.length);
  span.setStatus('ok');
});
```

---

**Version:** 1.0  
**Date:** 2026-02-20  
**PBI:** 1.4b - Advanced Tracing Instrumentation (Chunk 2/3)
