# Error Codes Reference

This document lists all error codes used in OpenClaw Lite.

## Format

Error codes follow the pattern: `DOMAIN_CATEGORY_DESCRIPTION`

Example: `PLUGIN_LOAD_FAILED`, `MCP_CONNECTION_TIMEOUT`

## Categories

### Plugin Errors (PLUGIN_*)

| Code | Description | Resolution |
|------|-------------|------------|
| PLUGIN_NOT_FOUND | Plugin not found at specified path | Verify plugin path and ensure plugin exists |
| PLUGIN_LOAD_FAILED | Failed to load plugin | Check plugin manifest and dependencies |
| PLUGIN_VALIDATION_FAILED | Plugin manifest validation failed | Fix manifest errors listed in error message |
| PLUGIN_ALREADY_LOADED | Plugin already loaded | Unload existing plugin first or use reload |
| PLUGIN_CONFLICTS | Multiple plugins with same ID or tools | Rename conflicting plugin or change IDs |
| PLUGIN_DISCOVERY_FAILED | Plugin discovery operation failed | Check plugin directories and permissions |
| PLUGIN_DIR_NOT_FOUND | Plugin directory not found for reload | Verify plugin path still exists |
| PLUGIN_RELOAD_FAILED | Plugin hot-reload failed | Check plugin manifest and dependencies |
| PLUGIN_RELOAD_BLOCKED | Plugin reload blocked by active operations | Wait for operations to complete or force stop |
| PLUGIN_UNLOAD_FAILED | Failed to unload plugin | Check for active tool executions |
| PLUGIN_WATCHER_START_FAILED | Failed to start filesystem watcher | Check permissions and filesystem support |
| PLUGIN_WATCHER_STOP_FAILED | Failed to stop filesystem watcher | Check watcher state and cleanup |
| HOT_RELOAD_ENABLE_FAILED | Failed to enable hot-reload | Check watcher configuration |
| HOT_RELOAD_NO_PATHS | No plugin paths configured for hot-reload | Add plugin paths to configuration |
| HOT_RELOAD_START_FAILED | Hot-reload watcher failed to start | Check filesystem watcher support |
| HOT_RELOAD_DISABLE_FAILED | Failed to disable hot-reload | Check watcher state |

### MCP Errors (MCP_*)

| Code | Description | Resolution |
|------|-------------|------------|
| MCP_CONNECTION_FAILED | Failed to connect to MCP server | Check server command, arguments, and permissions |
| MCP_INITIALIZATION_FAILED | MCP server initialization failed | Verify server supports MCP protocol |
| MCP_SERVER_NOT_FOUND | MCP server not found in registry | Check server ID and ensure server is configured |
| MCP_TOOL_ERROR | MCP tool operation failed | Check tool arguments and server logs |
| MCP_DISCONNECT_FAILED | Failed to disconnect from MCP server | Check server state and cleanup |
| MCP_DISCOVERY_FAILED | MCP tool discovery failed | Verify server connection and protocol support |
| MCP_CALL_FAILED | MCP tool call failed | Check tool arguments and server response |

### Tool Errors (TOOL_*)

| Code | Description | Resolution |
|------|-------------|------------|
| TOOL_NOT_FOUND | Tool not found in registry | Verify tool name and ensure plugin/MCP loaded |
| TOOL_EXECUTION_ERROR | Tool execution failed | Check tool arguments and error details |
| TOOL_PARAMETER_ERROR | Tool parameter validation failed | Fix parameter format or value |
| TOOL_ALREADY_REGISTERED | Tool already registered | Use different tool name or unregister existing |
| TOOL_REGISTRATION_FAILED | Failed to register tool | Check tool schema and registry state |
| TOOL_TIMEOUT | Tool execution timed out | Increase timeout or check tool responsiveness |

### Agent/Session Errors (SESSION_*, AGENT_*)

| Code | Description | Resolution |
|------|-------------|------------|
| SESSION_ERROR | Agent session encountered an error | Check session state and error details |
| SESSION_CREATION_ERROR | Failed to create agent session | Verify model availability and configuration |
| SESSION_NOT_FOUND | Session not found in registry | Check session ID and ensure session exists |
| MODEL_UNAVAILABLE | Requested model is not available | Use available model or configure model access |
| AGENT_NOT_INITIALIZED | Agent session not initialized | Call initialize() before start() |
| AGENT_NOT_RUNNING | Agent session not running | Call start() before executing tools |
| AGENT_INIT_FAILED | Agent initialization failed | Check configuration and component status |
| AGENT_START_FAILED | Agent start failed | Verify initialization completed successfully |
| AGENT_STOP_FAILED | Agent stop failed (critical) | Check logs for component shutdown errors |

### Process Errors (PROCESS_*)

| Code | Description | Resolution |
|------|-------------|------------|
| PROCESS_START_FAILED | Failed to start process | Check command path, permissions, and arguments |
| PROCESS_COMMUNICATION_FAILED | Process communication failed | Verify stdio streams are working |
| PROCESS_TIMEOUT | Process execution timed out | Increase timeout or check process responsiveness |
| PROCESS_KILL_FAILED | Failed to terminate process | Check process state and permissions |
| PROCESS_SPAWN_FAILED | Process spawn failed | Verify command exists and is executable |

### Configuration Errors (CONFIG_*, CONFIGURATION_*)

| Code | Description | Resolution |
|------|-------------|------------|
| CONFIG_VALIDATION_FAILED | Configuration validation failed | Fix configuration errors listed in message |
| CONFIG_FILE_NOT_FOUND | Configuration file not found | Create config file or specify valid path |
| CONFIG_PARSE_FAILED | Failed to parse configuration | Check JSON syntax and structure |
| MISSING_API_KEY | Required API key missing from config | Add API key to configuration |
| INVALID_CONFIG | Configuration format or values invalid | Verify configuration against schema |

### Validation Errors (INVALID_*, VALIDATION_*)

| Code | Description | Resolution |
|------|-------------|------------|
| INVALID_MANIFEST | Plugin manifest format invalid | Fix manifest JSON structure |
| INVALID_EMAIL | Email format validation failed | Use valid email format |
| INVALID_INPUT | Input validation failed | Check input format and constraints |
| VALIDATION_FAILED | Generic validation failure | Check validation errors in context |
| PLUGIN_CONFLICTS | Plugin conflict validation failed | Resolve conflicts listed in error |

### Network Errors (NETWORK_*)

| Code | Description | Resolution |
|------|-------------|------------|
| NETWORK_ERROR | Network operation failed | Check network connectivity |
| CONNECTION_FAILED | Connection to remote service failed | Verify service availability and credentials |
| TIMEOUT_ERROR | Network request timed out | Check network latency or increase timeout |
| RATE_LIMIT_ERROR | Rate limit exceeded | Reduce request frequency or wait |

### Not Found Errors (*_NOT_FOUND)

| Code | Description | Resolution |
|------|-------------|------------|
| SESSION_NOT_FOUND | Session not found | Verify session ID is correct |
| TOOL_NOT_FOUND | Tool not found | Check tool name and plugin/MCP loading |
| PLUGIN_NOT_FOUND | Plugin not found | Verify plugin path exists |
| MCP_SERVER_NOT_FOUND | MCP server not found | Check server ID in configuration |
| CONFIG_FILE_NOT_FOUND | Configuration file not found | Create configuration file |
| PLUGIN_DIR_NOT_FOUND | Plugin directory not found | Verify plugin directory path |

### Critical Errors (CRITICAL_*)

| Code | Description | Resolution |
|------|-------------|------------|
| CRITICAL_ERROR | Unrecoverable error occurred | Check logs and restart if necessary |
| CIRCUIT_BREAKER_OPEN | Circuit breaker is open due to failures | Wait for circuit breaker to close or reset manually |

## Usage Guidelines

### When Creating New Errors

1. **Choose appropriate code:** Use existing pattern or create new one following `DOMAIN_CATEGORY_DESCRIPTION` format
2. **Write clear message:** Explain what went wrong and why
3. **Include context:** Add relevant IDs, paths, or parameters
4. **Preserve cause:** Include original error in cause chain when wrapping

### Error Creation Patterns

**Example: Plugin Error**
```typescript
return Result.fail(
  new PluginError(
    'PLUGIN_LOAD_FAILED',
    `Failed to load plugin '${pluginName}' at ${pluginPath}: ${reason}`,
    {
      pluginName,
      pluginPath,
      reason
    }
  )
);
```

**Example: MCP Error**
```typescript
return Result.fail(
  new MCPConnectionError(
    `Failed to connect to MCP server '${serverId}': ${error.message}`,
    {
      serverId,
      transport: server.transport,
      error: error.message
    }
  )
);
```

**Example: Tool Error**
```typescript
return Result.fail(
  new ToolExecutionError(
    toolName,
    parameters,
    `Execution failed: ${error.message}`,
    error
  )
);
```

**Example: Session Error**
```typescript
return Result.fail(
  new SessionError(
    sessionId,
    'Session initialization failed',
    {
      model: config.model,
      reason: error.message
    }
  )
);
```

**Example: Validation Error**
```typescript
return Result.fail(
  new ValidationError(
    'PLUGIN_CONFLICTS',
    'Plugin conflicts detected',
    {
      conflicts: conflicts.map(c => ({
        pluginId: c.pluginId,
        conflictType: c.type
      }))
    }
  )
);
```

### Error Context Best Practices

**✅ Good Context:**
```typescript
{
  pluginId: plugin.id.toString(),
  pluginName: plugin.name,
  pluginPath: plugin.path,
  version: plugin.version,
  reason: error.message
}
```

**❌ Bad Context:**
```typescript
{
  data: plugin,  // Too much data
  err: error     // Inconsistent naming
}
```

### Context Key Conventions

Use these standard context keys across all errors:

| Key | Type | Usage |
|-----|------|-------|
| `pluginId` | string | Plugin identifier |
| `pluginName` | string | Plugin name |
| `pluginPath` | string | Plugin filesystem path |
| `serverId` | string | MCP server identifier |
| `sessionId` | string | Session identifier |
| `toolName` | string | Tool name |
| `model` | string | AI model name |
| `reason` | string | Reason for failure |
| `error` | string | Original error message |
| `parameters` | object | Tool/function parameters |
| `transport` | string | MCP transport type |
| `command` | string | Process command |
| `code` | string | Error code (auto-included) |

### Error Message Guidelines

**✅ Good Messages:**
- "Failed to load plugin 'weather' at /plugins/weather: manifest validation failed"
- "MCP server 'filesystem' connection failed: command 'npx' not found in PATH"
- "Tool 'read_file' execution failed: file not found at /path/file.txt"

**❌ Bad Messages:**
- "Error" (too vague)
- "Something went wrong" (no context)
- "Plugin failed" (missing details)
- "ERR_INVALID_STATE" (technical jargon without explanation)

### Error Message Format

Follow this pattern:
```
{Operation} failed: {reason with context}
```

Examples:
- `Failed to {action}: {specific reason}`
- `{Entity} '{name}' {operation} failed: {reason}`
- `{Operation} timed out after {duration}ms`

### Wrapping Errors

When catching and re-throwing errors, preserve the cause chain:

```typescript
try {
  await someOperation();
} catch (error) {
  return Result.fail(
    new PluginError(
      'PLUGIN_LOAD_FAILED',
      `Failed to load plugin: ${error.message}`,
      {
        pluginPath,
        originalError: error.message  // Preserve original
      }
    )
  );
}
```

### Result.fail vs throw

**Use Result.fail for:**
- Expected errors (file not found, validation failed)
- Domain errors (business rule violations)
- Recoverable errors

**Use throw for:**
- Programming errors (null pointer, type errors)
- System errors (out of memory)
- Unrecoverable errors

**Example:**
```typescript
// ✅ Expected error - use Result.fail
if (!fileExists(path)) {
  return Result.fail(
    new NotFoundError('FILE_NOT_FOUND', `File not found: ${path}`)
  );
}

// ✅ Programming error - use throw
if (!config) {
  throw new Error('Config must be initialized before use');
}
```

## Error Class Hierarchy

```
Error (JavaScript base)
  └── DomainError (abstract)
      ├── PluginError
      ├── ValidationError
      ├── ConfigurationError
      ├── NotFoundError
      ├── SessionError
      │   ├── SessionCreationError
      │   ├── SessionNotFoundError
      │   └── ModelUnavailableError
      ├── ToolExecutionError
      │   ├── ToolParameterError
      │   └── ToolNotFoundError
      ├── NetworkError
      ├── TimeoutError
      ├── RateLimitError
      └── (MCP domain)
          ├── MCPConnectionError
          ├── MCPServerNotFoundError
          ├── MCPToolError
          ├── MCPDisconnectError
          └── MCPDiscoveryError
```

## Adding New Error Types

1. **Create error class** in appropriate domain:
   ```typescript
   export class MyDomainError extends DomainError {
     constructor(message: string, context?: Record<string, unknown>) {
       super('MY_DOMAIN_ERROR_CODE', message, context);
     }
   }
   ```

2. **Document error code** in this file under appropriate category

3. **Use error consistently** across the codebase:
   ```typescript
   return Result.fail(
     new MyDomainError('Clear message', { relevantContext })
   );
   ```

4. **Add tests** for error scenarios:
   ```typescript
   it('should return MyDomainError when X fails', async () => {
     const result = await operation();
     
     expect(result.isFailure()).toBe(true);
     expect(result.getError().code).toBe('MY_DOMAIN_ERROR_CODE');
     expect(result.getError().context).toMatchObject({
       expectedContext: 'value'
     });
   });
   ```

## Error Recovery

For recoverable errors, use the ErrorRecovery utilities:

```typescript
import { ErrorRecovery } from '@/core/errors/ErrorRecovery';

// Retry with exponential backoff
const result = await ErrorRecovery.retry(
  () => connectToServer(),
  {
    maxAttempts: 3,
    baseDelayMs: 1000,
    maxDelayMs: 10000,
    shouldRetry: (error) => error.code === 'CONNECTION_FAILED'
  }
);

// Circuit breaker pattern
const breaker = ErrorRecovery.createCircuitBreaker(
  () => callExternalAPI(),
  {
    failureThreshold: 5,
    resetTimeoutMs: 60000
  }
);
```

## Testing Error Scenarios

Always test error paths:

```typescript
describe('PluginOrchestrator', () => {
  it('should return PLUGIN_NOT_FOUND when plugin directory does not exist', async () => {
    const result = await orchestrator.loadPlugin('/nonexistent/path');
    
    expect(result.isFailure()).toBe(true);
    const error = result.getError();
    expect(error).toBeInstanceOf(PluginError);
    expect(error.code).toBe('PLUGIN_NOT_FOUND');
    expect(error.context).toMatchObject({
      pluginPath: '/nonexistent/path'
    });
  });
  
  it('should return PLUGIN_CONFLICTS when duplicate plugin IDs detected', async () => {
    // Setup: create plugins with same ID
    const result = await orchestrator.discoverAndLoadAll();
    
    expect(result.isFailure()).toBe(true);
    const error = result.getError();
    expect(error).toBeInstanceOf(ValidationError);
    expect(error.code).toBe('PLUGIN_CONFLICTS');
    expect(error.context?.conflicts).toHaveLength(1);
  });
});
```

## Logging Errors

Always log errors with structured context:

```typescript
// ✅ Good
this.logger.error('Failed to load plugin', error, {
  pluginPath,
  pluginName,
  reason: error.message
});

// ❌ Bad
this.logger.error('Error loading plugin');
console.error(error);  // Never use console in production
```

See [LOGGING_GUIDELINES.md](./LOGGING_GUIDELINES.md) for complete logging standards.

---

**Last Updated:** 2026-02-20  
**Version:** 1.0  
**Related:** [LOGGING_GUIDELINES.md](./LOGGING_GUIDELINES.md), [CODE_ARCHITECTURE_GUIDE.md](../specs/CODE_ARCHITECTURE_GUIDE.md)
