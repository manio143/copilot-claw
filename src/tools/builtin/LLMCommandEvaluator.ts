/**
 * LLMCommandEvaluator — Uses the Copilot SDK to evaluate ambiguous
 * shell commands and full SDK permission requests for safety.
 *
 * Creates a lightweight session dedicated to safety evaluation.
 * The session is reused across evaluations and closed on cleanup.
 *
 * Implements both ILLMCommandEvaluator (shell command strings) and
 * ILLMPermissionEvaluator (full SDK permission requests covering
 * shell/read/write/url/mcp kinds).
 */

import { ILLMCommandEvaluator, ILLMPermissionEvaluator, SafetyDecision, CommandContext } from './CommandSafetyGuard.js';
import { SDKPermissionRequest } from './IPermissionGuard.js';
import { ICopilotClient } from '../../agent/domain/interfaces/ICopilotClient.js';
import { ILogger } from '../../core/interfaces/ILogger.js';

const SAFETY_PROMPT = `You are a security policy evaluator for an AI coding agent. You assess whether operations should be allowed, blocked, or require user approval.

For SHELL commands, classify based on:
- "allow" — read-only, non-destructive, within workspace
- "block" — dangerous (data loss, system modification, security risk)
- "approve" — ambiguous or potentially risky (needs user confirmation)

For READ/WRITE file access, classify based on:
- "allow" — path is within the workspace or a known safe location (/tmp)
- "block" — sensitive system path (/etc/passwd, /root, etc.)
- "approve" — outside workspace but not obviously dangerous

For URL access, classify based on:
- "allow" — well-known, safe domain (e.g. github.com, npmjs.com, docs sites)
- "block" — known malicious or data-exfiltration pattern
- "approve" — unknown or ambiguous URL

For MCP server access, classify based on:
- "allow" — server name matches a common, trusted local tool
- "block" — server name suggests a dangerous or exfiltration capability
- "approve" — unknown server

Always respond with ONLY a JSON object (no markdown, no explanation).
The "reason" field MUST be a human-readable explanation shown directly to the user:
{"action": "allow"|"block"|"approve", "reason": "brief explanation"}`;

export class LLMCommandEvaluator implements ILLMCommandEvaluator, ILLMPermissionEvaluator {
  private sessionId: string | null = null;

  constructor(
    private readonly copilotClient: ICopilotClient,
    private readonly logger: ILogger,
  ) {}

  async evaluate(
    command: string,
    args: string[],
    context: CommandContext,
  ): Promise<SafetyDecision> {
    const cmdStr = [command, ...args].join(' ');
    const prompt = `Command: ${cmdStr}\nWorkspace: ${context.workspacePath}\nCWD: ${context.workingDirectory}`;
    return this.queryLLM(prompt);
  }

  private async queryLLM(prompt: string): Promise<SafetyDecision> {
    // Ensure session exists
    if (!this.sessionId) {
      const result = await this.copilotClient.createSession({
        model: 'gpt-4o-mini', // Fast, cheap model for safety evaluation
        systemPrompt: SAFETY_PROMPT,
        systemPromptMode: 'replace',
        temperature: 0.1,
        tools: [], // No tools — pure text evaluation only
      });
      if (result.isFailure()) {
        throw new Error(`Failed to create safety evaluation session: ${result.getError().message}`);
      }
      this.sessionId = result.getValue();
    }

    const response = await this.copilotClient.sendMessage(this.sessionId, {
      role: 'user',
      content: prompt,
    });

    if (response.isFailure()) {
      throw new Error(`Safety evaluation failed: ${response.getError().message}`);
    }

    const text = response.getValue().content;

    try {
      // Extract JSON from response (may be wrapped in markdown)
      const jsonMatch = text.match(/\{[^}]+\}/);
      if (!jsonMatch) {
        throw new Error('No JSON in response');
      }

      const parsed = JSON.parse(jsonMatch[0]) as { action?: string; reason?: string };
      const action = parsed.action as 'allow' | 'block' | 'approve';

      if (!['allow', 'block', 'approve'].includes(action)) {
        throw new Error(`Invalid action: ${action}`);
      }

      return {
        action,
        reason: parsed.reason ?? 'LLM evaluation',
      };
    } catch (parseError) {
      this.logger.warn('Failed to parse LLM safety response, defaulting to approve', {
        response: text,
        error: (parseError as Error).message,
      });
      return {
        action: 'approve',
        reason: 'LLM response could not be parsed — requires user approval',
      };
    }
  }

  async evaluateRequest(request: SDKPermissionRequest): Promise<SafetyDecision> {
    const prompt = this.buildPermissionPrompt(request);
    return this.queryLLM(prompt);
  }

  private buildPermissionPrompt(request: SDKPermissionRequest): string {
    switch (request.kind) {
      case 'shell': {
        const cmd = request.command ?? request.fullCommandText ?? '(unknown)';
        return `Permission kind: shell\nCommand: ${cmd}`;
      }
      case 'read':
        return `Permission kind: read\nPath: ${request.path ?? '(unknown)'}`;
      case 'write':
        return `Permission kind: write\nPath: ${request.path ?? '(unknown)'}`;
      case 'url':
        return `Permission kind: url\nURL: ${request.url ?? '(unknown)'}`;
      case 'mcp':
        return `Permission kind: mcp\nServer: ${request.serverName ?? '(unknown)'}${request.toolName ? `\nTool: ${request.toolName}` : ''}`;
      default:
        return `Permission kind: ${request.kind}\nRequest: ${JSON.stringify(request)}`;
    }
  }

  async cleanup(): Promise<void> {
    if (this.sessionId) {
      await this.copilotClient.closeSession(this.sessionId);
      this.sessionId = null;
    }
  }
}
