/**
 * System prompt builder
 * 
 * Aggregates instructions from all plugins and MCP servers into
 * a comprehensive system prompt for the agent.
 */
export interface ISystemPromptBuilder {
  /**
   * Build system prompt from all loaded plugins and MCP servers
   * 
   * @returns System prompt text
   */
  buildSystemPrompt(): Promise<string>;

  /**
   * Get plugin instructions
   * 
   * @param pluginId - Plugin ID
   * @returns Plugin instructions or null
   */
  getPluginInstructions(pluginId: string): Promise<string | null>;
}
