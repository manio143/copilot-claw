/**
 * IUserApprovalProvider — Interface for requesting user approval
 * for commands that need human confirmation.
 *
 * CLI implements this with interactive y/n prompt.
 * Other UIs can implement their own approval flow.
 */

export interface ApprovalRequest {
  readonly command: string;
  readonly args: string[];
  readonly reason: string;
  readonly kind?: 'exec' | 'shell' | 'write' | 'read' | 'url' | 'mcp';
}

export interface IUserApprovalProvider {
  /**
   * Request user approval for a command.
   * @returns true if approved, false if denied
   */
  requestApproval(request: ApprovalRequest): Promise<boolean>;
}
