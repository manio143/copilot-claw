import { Result } from '../../core/types/Result';
import { Option } from '../../core/types/Option';
import { DomainError } from '../../core/errors/DomainError';
import { MCPTool } from './MCPTool';

export interface IMCPToolRegistry {
  /**
   * Register tools from a server
   */
  register(tools: MCPTool[]): Result<void, DomainError>;
  
  /**
   * Unregister all tools from a specific server
   */
  unregister(serverId: string): Result<void, DomainError>;
  
  /**
   * Get a tool by its namespaced name (e.g., "filesystem:read_file")
   */
  get(namespacedName: string): Option<MCPTool>;
  
  /**
   * Get all registered tools
   */
  getAll(): MCPTool[];
  
  /**
   * Get all tools from a specific server
   */
  getByServer(serverId: string): MCPTool[];
  
  /**
   * Clear all registered tools
   */
  clear(): void;
}
