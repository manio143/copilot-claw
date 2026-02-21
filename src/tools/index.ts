/**
 * Tools slice - Tool registry and execution (FCIS pattern).
 * Public API for tool operations.
 */

// Domain interfaces
export type { ITool } from './domain/interfaces/ITool.js';
export type { IToolRegistry } from './domain/interfaces/IToolRegistry.js';

// Domain value objects
export { ToolParameter } from './domain/value-objects/ToolParameter.js';
export { ToolResult } from './domain/value-objects/ToolResult.js';

// Domain types
export type { JSONSchema, JSONSchemaProperty } from './domain/types/JSONSchema.js';
export { isJSONSchema } from './domain/types/JSONSchema.js';

// Domain events
export { ToolRegisteredEvent } from './domain/events/ToolRegisteredEvent.js';
export type { ToolRegisteredPayload } from './domain/events/ToolRegisteredEvent.js';
export { ToolUnregisteredEvent } from './domain/events/ToolUnregisteredEvent.js';
export type { ToolUnregisteredPayload } from './domain/events/ToolUnregisteredEvent.js';

// Application layer
export { ToolInvoker, validateParameters } from './application/ToolExecutor.js';
export type { ValidationResult } from './application/ToolExecutor.js';

// Infrastructure (for DI registration only)
export { InMemoryToolRegistry } from './infrastructure/InMemoryToolRegistry.js';
