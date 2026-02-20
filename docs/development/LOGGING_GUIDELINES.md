# Logging Guidelines

OpenClaw Lite uses structured logging for all application logging.

## Logging Levels

### Debug (`logger.debug`)

**Use for:** Detailed diagnostic information for developers

```typescript
this.logger.debug('Checking plugin directory', {
  directory: pluginDir,
  fileCount: files.length
});
```

**Guidelines:**
- Include internal state and intermediate values
- Log entry/exit of important methods
- Include detailed flow information
- NOT for user-facing information

**Examples:**
```typescript
// ✅ Good: Detailed diagnostic with context
this.logger.debug('Plugin discovery started', {
  directory: pluginDir,
  scanDepth: maxDepth
});

// ❌ Bad: Too vague
this.logger.debug('Starting...');
```

### Info (`logger.info`)

**Use for:** Important state changes and successful operations

```typescript
this.logger.info('Plugin loaded successfully', {
  pluginId: plugin.id.toString(),
  pluginName: plugin.name,
  version: plugin.version
});
```

**Guidelines:**
- Lifecycle events (started, stopped, initialized)
- Configuration changes
- High-level operation results
- NOT for verbose details

**Examples:**
```typescript
// ✅ Good: Important state change with context
this.logger.info('Agent session initialized successfully', {
  plugins: plugins.length,
  mcpServers: servers.length,
  model: config.model
});

// ❌ Bad: Too detailed for info level
this.logger.info('Processing file 1 of 100...');
```

### Warn (`logger.warn`)

**Use for:** Recoverable issues and potential problems

```typescript
this.logger.warn('Plugin reload failed, continuing with old version', {
  pluginId: plugin.id.toString(),
  error: error.message
});
```

**Guidelines:**
- Non-critical failures
- Deprecated usage
- Configuration issues with defaults
- Include suggested action when possible

**Examples:**
```typescript
// ✅ Good: Non-critical issue with context
this.logger.warn('MCP initialization failed (non-fatal)', {
  serverId: server.id,
  error: error.message,
  impact: 'MCP tools not available'
});

// ❌ Bad: Critical error (should use logger.error)
this.logger.warn('Database connection lost');
```

### Error (`logger.error`)

**Use for:** Operation failures and critical issues

```typescript
this.logger.error('Failed to initialize MCP server', error, {
  serverId: server.id,
  command: server.command,
  transport: server.transport
});
```

**Guidelines:**
- Always include Error object (2nd parameter)
- Include context object (3rd parameter)
- Log at point of failure (not catch-and-rethrow)
- Include error cause chain

**Examples:**
```typescript
// ✅ Good: Error with Error object and context
this.logger.error('Failed to load plugin', error, {
  pluginPath,
  pluginName: manifest.name,
  reason: error.message
});

// ❌ Bad: Missing Error object
this.logger.error('Failed to load plugin', {
  pluginPath
});

// ❌ Bad: Missing context
this.logger.error('Failed to load plugin', error);
```

## Structured Logging

Always use structured logging with context objects:

```typescript
// ✅ Good: Structured context
this.logger.info('Operation completed', {
  operationId: id,
  duration: durationMs,
  result: 'success',
  itemsProcessed: count
});

// ❌ Bad: String interpolation
this.logger.info(`Operation ${id} completed in ${durationMs}ms with ${count} items`);
```

### Benefits of Structured Logging
- **Searchable and filterable:** Query logs by specific fields
- **Machine-parseable:** Easy integration with log aggregation tools
- **Consistent format:** Standard structure across all logs
- **Easy to extend:** Add new fields without breaking parsers

## Context Keys

Use consistent key names across the codebase:

| Key | Type | Description | Example |
|-----|------|-------------|---------|
| `pluginId` | string | Plugin identifier | `"weather-plugin"` |
| `pluginName` | string | Plugin name | `"Weather"` |
| `pluginPath` | string | Plugin filesystem path | `"/plugins/weather"` |
| `serverId` | string | MCP server identifier | `"filesystem"` |
| `serverCommand` | string | MCP server command | `"npx @modelcontextprotocol/server-filesystem"` |
| `toolName` | string | Tool name | `"read_file"` |
| `sessionId` | string | Session identifier | `"session-123"` |
| `model` | string | AI model name | `"gpt-4"` |
| `duration` / `durationMs` | number | Duration in milliseconds | `1250` |
| `path` / `filePath` | string | File system path | `"/data/config.json"` |
| `error` | string | Error message | `"Connection refused"` |
| `reason` | string | Reason for action | `"Validation failed"` |
| `count` | number | Number of items | `42` |
| `status` | string | Operation status | `"success"` / `"failed"` |
| `transport` | string | MCP transport type | `"stdio"` / `"http"` |

**Naming conventions:**
- Use `camelCase` for all keys
- Be specific: `pluginCount` not just `count`
- Include units in key name: `durationMs` not just `duration`
- Use consistent naming: `pluginId` everywhere, not `plugin_id` or `id`

## Sensitive Data

**NEVER log:**
- Passwords
- API tokens
- Secrets
- Private keys
- User credentials
- Personal identifiable information (PII)

```typescript
// ❌ Bad: Logging sensitive data
this.logger.info('Connecting to server', {
  username: config.username,
  password: config.password  // NEVER LOG THIS
});

// ✅ Good: Redact sensitive data
this.logger.info('Connecting to server', {
  username: config.username,
  hasPassword: !!config.password,
  passwordLength: config.password?.length
});
```

**Redaction patterns:**
```typescript
// API keys
apiKey: apiKey ? `${apiKey.substring(0, 4)}...${apiKey.substring(apiKey.length - 4)}` : null

// Passwords
hasPassword: !!password

// Tokens
tokenPresent: !!token,
tokenLength: token?.length

// File contents (if large)
contentPreview: content.substring(0, 100) + '...'
```

## Anti-Patterns

### Console Usage

Never use `console.log`, `console.error`, etc. in production code.

```typescript
// ❌ Bad: Console usage
console.log('Plugin loaded');
console.error('Error:', error);

// ✅ Good: Structured logger
this.logger.info('Plugin loaded', { pluginId });
this.logger.error('Operation failed', error, { operation: 'loadPlugin' });
```

**Exceptions:** Console usage is acceptable in:
- CLI entry points for user-facing output
- Test utilities for debugging
- Build scripts and tools

### String Interpolation

Prefer structured context over string interpolation.

```typescript
// ❌ Bad: String interpolation
this.logger.info(`Plugin ${name} loaded from ${path} with ${count} tools`);

// ✅ Good: Structured context
this.logger.info('Plugin loaded', {
  pluginName: name,
  pluginPath: path,
  toolCount: count
});
```

### Logging in Loops

Be careful with logging in tight loops (use debug level or throttle).

```typescript
// ❌ Bad: Log spam in loop
for (const file of files) {
  this.logger.info('Processing file', { file });
}

// ✅ Good: Summary with debug details
this.logger.info('Processing files', { count: files.length });
for (const file of files) {
  this.logger.debug('Processing file', { file });
}

// ✅ Better: Batch logging
this.logger.info('Processing files', {
  count: files.length,
  fileNames: files.map(f => f.name)
});
```

### Missing Context

Always provide context for log messages.

```typescript
// ❌ Bad: No context
this.logger.error('Failed to connect', error);

// ✅ Good: With context
this.logger.error('Failed to connect to MCP server', error, {
  serverId: server.id,
  transport: server.transport,
  command: server.command
});
```

### Duplicate Information

Don't repeat information in message and context.

```typescript
// ❌ Bad: Redundant information
this.logger.info(`Plugin ${pluginId} loaded`, { pluginId });

// ✅ Good: Clear message with context
this.logger.info('Plugin loaded', { pluginId });
```

## Logging Patterns

### Lifecycle Events

```typescript
// Initialization
this.logger.info('Component initializing', {
  component: 'PluginOrchestrator',
  config: sanitizedConfig
});

// Started
this.logger.info('Component started', {
  component: 'PluginOrchestrator',
  duration: Date.now() - startTime
});

// Stopped
this.logger.info('Component stopped', {
  component: 'PluginOrchestrator',
  cleanupPerformed: true
});
```

### Operation Success

```typescript
this.logger.info('Operation completed successfully', {
  operation: 'plugin.load',
  pluginId: plugin.id.toString(),
  duration: Date.now() - startTime,
  result: {
    toolsRegistered: plugin.tools.length,
    version: plugin.version
  }
});
```

### Operation Failure

```typescript
this.logger.error('Operation failed', error, {
  operation: 'plugin.load',
  pluginPath,
  reason: error.message,
  attemptNumber: retryCount,
  willRetry: retryCount < maxRetries
});
```

### Tracing Integration

Integrate with OpenTelemetry tracing:

```typescript
await this.tracer.span('PluginOrchestrator.loadPlugin', async (span) => {
  span.setAttribute('plugin.path', pluginPath);
  
  this.logger.debug('Loading plugin', { pluginPath });
  
  try {
    const result = await this.loadPluginHandler.handle(command);
    
    span.setStatus('ok');
    this.logger.info('Plugin loaded', {
      pluginId: result.getValue().id.toString()
    });
    
    return result;
  } catch (error) {
    span.setStatus('error', error.message);
    this.logger.error('Failed to load plugin', error, {
      pluginPath,
      reason: error.message
    });
    throw error;
  }
});
```

### Hot-Reload Events

```typescript
// Plugin changed
this.logger.debug('Plugin file changed', {
  pluginPath,
  changeType: event.type,
  fileName: event.fileName
});

// Reload started
this.logger.info('Plugin reload started', {
  pluginId,
  pluginName,
  trigger: 'file_change'
});

// Reload completed
this.logger.info('Plugin reloaded successfully', {
  pluginId,
  pluginName,
  duration: reloadTime
});
```

## Testing

In tests, you can mock the logger:

```typescript
const mockLogger = {
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn()
};
```

### Verify Important Logs

```typescript
describe('PluginOrchestrator', () => {
  it('should log error when plugin load fails', async () => {
    const result = await orchestrator.loadPlugin('/invalid/path');
    
    expect(result.isFailure()).toBe(true);
    expect(mockLogger.error).toHaveBeenCalledWith(
      expect.stringContaining('Failed to load plugin'),
      expect.any(Error),
      expect.objectContaining({
        pluginPath: '/invalid/path'
      })
    );
  });
  
  it('should log success when plugin loads', async () => {
    const result = await orchestrator.loadPlugin('/valid/path');
    
    expect(result.isSuccess()).toBe(true);
    expect(mockLogger.info).toHaveBeenCalledWith(
      expect.stringContaining('Plugin loaded'),
      expect.objectContaining({
        pluginId: expect.any(String)
      })
    );
  });
});
```

### Don't Over-Test Logging

Test business logic, not logging:

```typescript
// ❌ Bad: Testing every log call
it('should log debug message when starting', () => {
  orchestrator.start();
  expect(mockLogger.debug).toHaveBeenCalledWith('Starting...');
});

// ✅ Good: Test behavior, verify critical logs
it('should start successfully and log completion', async () => {
  const result = await orchestrator.start();
  
  expect(result.isSuccess()).toBe(true);
  expect(mockLogger.info).toHaveBeenCalledWith(
    expect.stringContaining('started'),
    expect.any(Object)
  );
});
```

## Log Levels in Different Environments

### Development
- **debug:** Enabled (verbose output)
- **info:** Enabled
- **warn:** Enabled
- **error:** Enabled

### Production
- **debug:** Disabled (performance)
- **info:** Enabled
- **warn:** Enabled
- **error:** Enabled

### Testing
- **debug:** Disabled (noise reduction)
- **info:** Disabled
- **warn:** Enabled (catch issues)
- **error:** Enabled (catch failures)

## Performance Considerations

### Lazy Evaluation

For expensive operations, use lazy evaluation:

```typescript
// ❌ Bad: Expensive operation always runs
this.logger.debug('Data:', {
  processedData: expensiveTransform(data)  // Runs even if debug disabled
});

// ✅ Good: Conditional execution
if (this.logger.isDebugEnabled?.()) {
  this.logger.debug('Data:', {
    processedData: expensiveTransform(data)
  });
}
```

### Sampling

For high-frequency events, use sampling:

```typescript
// Log only 1% of requests
if (Math.random() < 0.01) {
  this.logger.debug('Request processed', { requestId });
}
```

### Async Logging

Logger implementations should be async to avoid blocking:

```typescript
// Logger implementation (example)
class FileLogger implements ILogger {
  async info(message: string, context?: Record<string, unknown>): Promise<void> {
    // Queue log for async write
    this.logQueue.push({ level: 'info', message, context, timestamp: Date.now() });
  }
}
```

## Integration with Observability

### OpenTelemetry

Logs should correlate with traces:

```typescript
await this.tracer.span('operation', async (span) => {
  const traceId = span.spanContext().traceId;
  
  this.logger.info('Operation started', {
    operation: 'loadPlugin',
    traceId  // Correlate logs with traces
  });
  
  // ... operation
});
```

### Error Telemetry

Integrate with error tracking:

```typescript
this.logger.error('Operation failed', error, {
  operation: 'loadPlugin',
  errorCode: error.code,
  errorId: generateErrorId(),  // For error tracking
  fingerprint: generateFingerprint(error)  // For error grouping
});
```

## Examples

### Complete Logging Example

```typescript
export class PluginOrchestrator {
  constructor(
    private readonly logger: ILogger,
    private readonly tracer: ITracer
  ) {
    this.logger.debug('PluginOrchestrator constructed');
  }
  
  async loadPlugin(pluginPath: string): Promise<Result<Plugin, Error>> {
    return await this.tracer.span('PluginOrchestrator.loadPlugin', async (span) => {
      span.setAttribute('plugin.path', pluginPath);
      
      this.logger.info('Loading plugin', { pluginPath });
      
      const startTime = Date.now();
      
      try {
        // Validation
        this.logger.debug('Validating plugin path', { pluginPath });
        
        if (!await this.fileExists(pluginPath)) {
          const error = new Error('Plugin path does not exist');
          this.logger.error('Plugin validation failed', error, {
            pluginPath,
            reason: 'Path does not exist'
          });
          span.setStatus('error', error.message);
          return Result.fail(error);
        }
        
        // Loading
        this.logger.debug('Loading plugin manifest', { pluginPath });
        const manifest = await this.loadManifest(pluginPath);
        
        this.logger.debug('Plugin manifest loaded', {
          pluginPath,
          pluginName: manifest.name,
          version: manifest.version,
          toolCount: manifest.tools.length
        });
        
        // Registration
        const plugin = await this.registerPlugin(manifest);
        
        const duration = Date.now() - startTime;
        
        this.logger.info('Plugin loaded successfully', {
          pluginId: plugin.id.toString(),
          pluginName: plugin.name,
          version: plugin.version,
          toolCount: plugin.tools.length,
          duration
        });
        
        span.setStatus('ok');
        span.setAttribute('plugin.id', plugin.id.toString());
        span.setAttribute('plugin.tool_count', plugin.tools.length);
        
        return Result.ok(plugin);
        
      } catch (error) {
        const duration = Date.now() - startTime;
        
        this.logger.error('Failed to load plugin', error as Error, {
          pluginPath,
          duration,
          reason: (error as Error).message
        });
        
        span.setStatus('error', (error as Error).message);
        
        return Result.fail(error as Error);
      }
    });
  }
}
```

## Summary

**Key Principles:**
1. **Always use structured logging** with context objects
2. **Never use console** in production code
3. **Include Error objects** in logger.error calls
4. **Use consistent context keys** across the codebase
5. **Never log sensitive data** (passwords, tokens, etc.)
6. **Choose appropriate log levels** (debug for diagnostics, info for events, warn for issues, error for failures)
7. **Integrate with tracing** for observability
8. **Test business logic**, not logging

**Related Documentation:**
- [ERROR_CODES.md](./ERROR_CODES.md) - Error handling and codes
- [CODE_ARCHITECTURE_GUIDE.md](../specs/CODE_ARCHITECTURE_GUIDE.md) - Architecture patterns

---

**Last Updated:** 2026-02-20  
**Version:** 1.0
