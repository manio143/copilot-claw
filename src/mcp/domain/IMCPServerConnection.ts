import { Result } from '../../core/types/Result.js';
import { DomainError } from '../../core/errors/DomainError.js';
import { MCPTool } from './MCPTool.js';

export enum ConnectionStatus {
  Disconnected = 'disconnected',
  Connecting = 'connecting',
  Connected = 'connected',
  Reconnecting = 'reconnecting',
  Failed = 'failed'
}

export interface IMCPServerConnection {
  readonly serverId: string;
  readonly status: ConnectionStatus;
  
  connect(): Promise<Result<void, DomainError>>;
  disconnect(): Promise<Result<void, DomainError>>;
  listTools(): Promise<Result<MCPTool[], DomainError>>;
  callTool(name: string, args: Record<string, unknown>): Promise<Result<unknown, DomainError>>;
  isConnected(): boolean;
}
