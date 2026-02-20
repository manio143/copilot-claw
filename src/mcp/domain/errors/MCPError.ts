import { DomainError } from '../../../core/errors/DomainError.js';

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

export class MCPDisconnectError extends DomainError {
  constructor(message: string, context?: Record<string, unknown>) {
    super('MCP_DISCONNECT_FAILED', message, context);
  }
}

export class MCPDiscoveryError extends DomainError {
  constructor(message: string, context?: Record<string, unknown>) {
    super('MCP_DISCOVERY_FAILED', message, context);
  }
}
