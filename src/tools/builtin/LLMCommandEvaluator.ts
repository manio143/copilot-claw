/**
 * LLMCommandEvaluator — Uses the Copilot SDK to evaluate ambiguous
 * shell commands for safety.
 *
 * Creates a lightweight session dedicated to command safety evaluation.
 * The session is reused across evaluations and closed on cleanup.
 */

import { ILLMCommandEvaluator, SafetyDecision, CommandContext } from './CommandSafetyGuard.js';
import { ICopilotClient } from '../../agent/domain/interfaces/ICopilotClient.js';
import { ILogger } from '../../core/interfaces/ILogger.js';

const SAFETY_PROMPT = `You are a shell command safety evaluator. Given a command with arguments and workspace context, classify it as:
- "allow" — safe to run (read-only, non-destructive, within workspace)
- "block" — dangerous (data loss, system modification, security risk)
- "approve" — ambiguous or potentially risky (needs user confirmation)

Respond with ONLY a JSON object (no markdown, no explanation):
{"action": "allow"|"block"|"approve", "reason": "brief explanation"}`;

export class LLMCommandEvaluator implements ILLMCommandEvaluator {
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
    // Ensure session exists
    if (!this.sessionId) {
      const result = await this.copilotClient.createSession({
        model: 'gpt-4o-mini', // Fast, cheap model for safety evaluation
        systemPrompt: SAFETY_PROMPT,
        temperature: 0.1,
        tools: [], // No tools — pure text evaluation only
      });
      if (result.isFailure()) {
        throw new Error(`Failed to create safety evaluation session: ${result.getError().message}`);
      }
      this.sessionId = result.getValue();
    }

    const cmdStr = [command, ...args].join(' ');
    const prompt = `Command: ${cmdStr}\nWorkspace: ${context.workspacePath}\nCWD: ${context.workingDirectory}`;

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

  async cleanup(): Promise<void> {
    if (this.sessionId) {
      await this.copilotClient.closeSession(this.sessionId);
      this.sessionId = null;
    }
  }
}
