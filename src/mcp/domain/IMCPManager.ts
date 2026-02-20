import { Result } from '../../core/types/Result.js';
import { Option } from '../../core/types/Option.js';
import { DomainError } from '../../core/errors/DomainError.js';
import { IMCPServerConnection } from './IMCPServerConnection.js';
import { MCPTool } from './MCPTool.js';

export interface IMCPManager {
  initialize(): Promise<Result<void, DomainError>>;
  connectAll(): Promise<Result<void, DomainError>>;
  disconnect(serverId: string): Promise<Result<void, DomainError>>;
  disconnectAll(): Promise<Result<void, DomainError>>;
  getConnection(serverId: string): Option<IMCPServerConnection>;
  getAllConnections(): IMCPServerConnection[];
  discoverTools(): Promise<Result<MCPTool[], DomainError>>;
}
