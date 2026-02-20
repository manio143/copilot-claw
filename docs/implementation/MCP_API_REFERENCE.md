# MCP Integration API Reference

**Date:** 2026-02-20  
**Purpose:** Document the correct APIs from openclaw-lite core to use in MCP integration

This document was created after analyzing the PBI-1.3 failure where incorrect APIs were used.

---

## Result Type

**Location:** `src/core/types/Result.ts`

### Factory Methods

- ✅ Create success: `Result.ok<T>(value: T)`
- ✅ Create failure: `Result.fail<E>(error: E)`
- ❌ **WRONG:** `Result.success()` / `Result.failure()` (DO NOT USE)

### Check Methods

- `result.isSuccess()` → boolean
- `result.isFailure()` → boolean

### Access Methods

- `result.getValue()` → T (throws if called on failure)
- `result.getError()` → E (throws if called on success)

### Functional Methods (Optional)

- `result.map<U>(fn: (value: T) => U)` → Result<U, E>
- `result.flatMap<U>(fn: (value: T) => Result<U, E>)` → Result<U, E>
- `result.match<U>(onSuccess, onFailure)` → U

### Example

```typescript
function divide(a: number, b: number): Result<number, Error> {
  if (b === 0) {
    return Result.fail(new Error('Division by zero'));
  }
  return Result.ok(a / b);
}

const result = divide(10, 2);
if (result.isSuccess()) {
  console.log(result.getValue()); // 5
}
```

---

## Error Handling

**Location:** `src/core/errors/DomainError.ts`

### Base Class: DomainError (ABSTRACT)

- ❌ **CANNOT instantiate:** `new DomainError(...)` will fail!
- ✅ **Must create concrete subclasses**

### Constructor Parameters

```typescript
constructor(
  code: string,                      // Error code (e.g., 'MCP_CONNECTION_FAILED')
  message: string,                   // Human-readable message
  context?: Record<string, unknown>  // Optional structured context
)
```

### Pattern: Domain-Specific Error Classes

**Option A: Pre-fill error code (recommended for domain-specific errors)**

```typescript
export class MCPConnectionError extends DomainError {
  constructor(message: string, context?: Record<string, unknown>) {
    super('MCP_CONNECTION_FAILED', message, context);
  }
}

// Usage
return Result.fail(new MCPConnectionError(error.message, { serverId }));
```

**Option B: Pass-through (generic error types like NotFoundError)**

```typescript
export class NotFoundError extends DomainError {
  constructor(code: string, message: string, context?: Record<string, unknown>) {
    super(code, message, context);
  }
}

// Usage
return Result.fail(new NotFoundError('MCP_SERVER_NOT_FOUND', 'Server not found', { serverId }));
```

### Example: MCP Error Classes

```typescript
export class MCPConnectionError extends DomainError {
  constructor(message: string, context?: Record<string, unknown>) {
    super('MCP_CONNECTION_FAILED', message, context);
  }
}

export class MCPServerNotFoundError extends DomainError {
  constructor(serverId: string, context?: Record<string, unknown>) {
    super('MCP_SERVER_NOT_FOUND', `MCP server not found: ${serverId}`, context);
  }
}

export class MCPToolError extends DomainError {
  constructor(message: string, context?: Record<string, unknown>) {
    super('MCP_TOOL_ERROR', message, context);
  }
}
```

---

## Tracing

**Location:** `src/core/interfaces/ITracer.ts`

### ITracer Interface

- ✅ `span<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T>`
- ✅ `childSpan<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T>`
- ❌ **NO `startSpan()` method!**

### Pattern: Callback-Based Tracing

**WRONG (imperative - DO NOT USE):**
```typescript
const span = tracer.startSpan('operation');  // ❌ Does not exist!
try {
  // work
  span.end();
} catch (e) {
  span.setStatus('error');
  span.end();
}
```

**CORRECT (callback pattern):**
```typescript
return await tracer.span('operation', async (span) => {
  span.setAttribute('key', 'value');
  // do work
  span.setStatus('ok');
  return result;
});
```

### ISpan Methods

- `setAttribute(key: string, value: string | number | boolean): void`
- `addEvent(name: string, attributes?: Record<string, unknown>): void`
- `setStatus(status: 'ok' | 'error', message?: string): void`
- `end(): void` (usually automatic - don't call manually)

### Example: Traced Operation

```typescript
async function connectToServer(serverId: string): Promise<Result<void, DomainError>> {
  return await this.tracer.span('MCPServerConnection.connect', async (span) => {
    span.setAttribute('mcp.server.id', serverId);
    
    try {
      // connection logic
      await this.client.connect(this.config);
      
      span.setStatus('ok');
      return Result.ok(undefined);
    } catch (error) {
      span.setStatus('error', error.message);
      span.setAttribute('error.message', error.message);
      return Result.fail(new MCPConnectionError(error.message, { serverId }));
    }
  });
}
```

### Real-World Usage

From `PluginOrchestrator.ts`:
```typescript
return this.tracer.span('PluginOrchestrator.discoverAndLoadAll', async (span) => {
  try {
    this.logger!.info('Starting plugin discovery...');
    const discoveryResult = await this.discoveryService!.discoverFromConfig();
    // ...
  } catch (error) {
    // ...
  }
});
```

---

## Events

**Location:** `src/core/interfaces/IEventBus.ts`

### DomainEvent Interface

```typescript
interface DomainEvent<T = unknown> {
  readonly eventName: string;   // ✅ NOT 'type'
  readonly occurredAt: Date;
  readonly payload: T;          // ✅ NOT 'data'
}
```

### ❌ WRONG Field Names
- `type` → Use `eventName`
- `data` → Use `payload`

### Pattern: Concrete Event Classes

```typescript
export interface PluginLoadedPayload {
  pluginId: PluginId;
  name: string;
  version: string;
}

export class PluginLoadedEvent implements DomainEvent<PluginLoadedPayload> {
  public readonly eventId: string;
  public readonly eventName = 'plugin.loaded';
  public readonly occurredAt: Date;
  public readonly payload: PluginLoadedPayload;

  constructor(pluginId: PluginId, name: string, version: string) {
    this.eventId = randomUUID();
    this.occurredAt = new Date();
    this.payload = {
      pluginId,
      name,
      version,
    };
  }
}
```

### Publishing Events

```typescript
await eventBus.publish(event);
```

### Example: MCP Events

```typescript
export interface MCPServerConnectedPayload {
  serverId: string;
  transport: 'stdio' | 'http';
  toolCount: number;
}

export class MCPServerConnectedEvent implements DomainEvent<MCPServerConnectedPayload> {
  public readonly eventId: string;
  public readonly eventName = 'mcp.server.connected';
  public readonly occurredAt: Date;
  public readonly payload: MCPServerConnectedPayload;

  constructor(serverId: string, transport: 'stdio' | 'http', toolCount: number) {
    this.eventId = randomUUID();
    this.occurredAt = new Date();
    this.payload = {
      serverId,
      transport,
      toolCount,
    };
  }
}

// Usage
const event = new MCPServerConnectedEvent(serverId, 'stdio', tools.length);
await this.eventBus.publish(event);
```

---

## Summary: Common Mistakes from PBI-1.3 Failure

| ❌ WRONG | ✅ CORRECT |
|----------|-----------|
| `Result.success(value)` | `Result.ok(value)` |
| `Result.failure(error)` | `Result.fail(error)` |
| `new DomainError('CODE', 'msg')` | Create concrete class extending DomainError |
| `tracer.startSpan('name')` | `tracer.span('name', async (span) => {})` |
| `{ type: 'event', data: {} }` | `{ eventName: 'event', payload: {} }` |
| `span.setStatus({ code: SpanStatusCode.OK })` | `span.setStatus('ok')` |

---

## Verification Commands

After implementing any code using these APIs, **always run:**

```bash
npm run build        # Must exit 0
npm run type-check   # Must exit 0
npm test             # Must show passing tests
```

**Never claim success without showing actual command output!**
