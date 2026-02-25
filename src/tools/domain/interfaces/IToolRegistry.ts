/**
 * IToolRegistry - Interface for tool storage and retrieval
 * 
 * The tool registry manages the collection of available tools.
 * It provides methods for registering, unregistering, and querying tools.
 */

import { Result } from '../../../core/types/Result.js';
import { ITool } from './ITool.js';

export interface IToolRegistry {
  /**
   * Register a tool
   */
  register(tool: ITool): Promise<Result<void, Error>>;

  /**
   * Unregister a tool by name
   */
  unregister(toolName: string): Promise<Result<void, Error>>;

  /**
   * Get a tool by name
   */
  get(toolName: string): Promise<Result<ITool | null, Error>>;

  /**
   * List all registered tools
   */
  list(): Promise<Result<ITool[], Error>>;
}
