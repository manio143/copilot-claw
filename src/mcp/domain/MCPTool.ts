export class MCPTool {
  constructor(
    public readonly serverId: string,
    public readonly name: string,
    public readonly namespacedName: string, // "serverId:name"
    public readonly description: string,
    public readonly schema: Record<string, unknown>
  ) {}
  
  static create(serverId: string, toolData: {
    name: string;
    description?: string;
    inputSchema?: Record<string, unknown>;
  }): MCPTool {
    return new MCPTool(
      serverId,
      toolData.name,
      `${serverId}:${toolData.name}`,
      toolData.description || '',
      toolData.inputSchema || {}
    );
  }
}
