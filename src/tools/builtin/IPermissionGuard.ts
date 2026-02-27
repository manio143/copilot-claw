import type { SafetyDecision, CommandContext, CommandEvaluationOptions } from './CommandSafetyGuard.js';

export interface SDKPermissionRequest {
  kind: 'shell' | 'write' | 'read' | 'mcp' | 'url';
  command?: string;
  fullCommandText?: string;
  path?: string;
  url?: string;
  serverName?: string;
  toolName?: string;
  [key: string]: unknown;
}

export interface IPermissionGuard {
  evaluateCommand(
    command: string,
    args: string[],
    context: CommandContext,
    options?: CommandEvaluationOptions
  ): Promise<SafetyDecision>;

  evaluateSDKRequest(request: SDKPermissionRequest): Promise<SafetyDecision>;
}
