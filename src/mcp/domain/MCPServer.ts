export interface MCPServerConfig {
  // stdio config
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  
  // http config
  url?: string;
  headers?: Record<string, string>;
  
  // common
  timeout?: number;
  reconnect?: boolean;
  reconnectDelay?: number;
  maxReconnectAttempts?: number;
}

export class MCPServer {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly transport: 'stdio' | 'http',
    public readonly config: MCPServerConfig
  ) {}
  
  static create(data: {
    id: string;
    name: string;
    transport: 'stdio' | 'http';
    config: MCPServerConfig;
  }): MCPServer {
    return new MCPServer(data.id, data.name, data.transport, data.config);
  }
}
