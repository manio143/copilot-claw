/**
 * Tools slice - Tool registry and execution (FCIS pattern).
 * Public API for tool operations.
 */

// Domain interfaces
export type { ITool } from './domain/interfaces/ITool';
export type { IToolRegistry } from './domain/interfaces/IToolRegistry';

// Domain value objects
export { ToolParameter } from './domain/value-objects/ToolParameter';
export { ToolResult } from './domain/value-objects/ToolResult';

// Domain types
export type { JSONSchema, JSONSchemaProperty } from './domain/types/JSONSchema';
export { isJSONSchema } from './domain/types/JSONSchema';

// Domain events
export { ToolRegisteredEvent } from './domain/events/ToolRegisteredEvent';
export type { ToolRegisteredPayload } from './domain/events/ToolRegisteredEvent';
export { ToolUnregisteredEvent } from './domain/events/ToolUnregisteredEvent';
export type { ToolUnregisteredPayload } from './domain/events/ToolUnregisteredEvent';

// Application layer
export { ToolInvoker, validateParameters } from './application/ToolExecutor';
export type { ValidationResult } from './application/ToolExecutor';

// Infrastructure (for DI registration only)
export { InMemoryToolRegistry } from './infrastructure/InMemoryToolRegistry';
