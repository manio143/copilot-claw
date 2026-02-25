/**
 * Workspace instruction loader interface
 * 
 * Loads workspace instruction files (SOUL.md, AGENTS.md, USER.md, TOOLS.md)
 * and returns the combined content for systemMessage append mode.
 */
export interface IWorkspaceInstructionLoader {
  /**
   * Load workspace instruction files and return combined content.
   * 
   * @param workspaceRoot - Workspace root directory
   * @param instructionFiles - Ordered list of instruction files to load
   */
  loadInstructions(workspaceRoot: string, instructionFiles: string[]): Promise<string>;
}
