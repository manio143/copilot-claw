import { Result } from '../../core/types/Result';
import { Option } from '../../core/types/Option';
import { DomainError } from '../../core/errors/DomainError';
import { IMCPServerConnection } from './IMCPServerConnection';
import { MCPTool } from './MCPTool';

export interface IMCPManager {
  initialize(): Promise<Result<void, DomainError>>;
  connectAll(): Promise<Result<void, DomainError>>;
  disconnect(serverId: string): Promise<Result<void, DomainError>>;
  disconnectAll(): Promise<Result<void, DomainError>>;
  getConnection(serverId: string): Option<IMCPServerConnection>;
  getAllConnections(): IMCPServerConnection[];
  discoverTools(): Promise<Result<MCPTool[], DomainError>>;
}
