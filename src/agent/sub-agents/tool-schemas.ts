/**
 * Tool schema definitions for sub-agent management tools
 *
 * Defines the interface between Phase 0 tool system and Phase 2 sub-agent
 * functionality. These schemas enable the main agent to spawn and manage
 * sub-agents via natural language commands.
 *
 * @module tool-schemas
 */

/**
 * Tool schema for sessions_spawn
 *
 * Spawns a new sub-agent to handle a specific task in parallel (non-blocking).
 * The sub-agent runs independently with its own context and can be
 * automatically cleaned up after completion.
 */
export const SessionsSpawnToolSchema = {
  name: 'sessions_spawn',
  description:
    'Spawn a new sub-agent to handle a specific task in parallel (non-blocking). Use this when you need to delegate work, perform parallel analysis, or handle multiple concerns simultaneously. The sub-agent runs independently with its own context. Returns immediately with agentId - use sessions_status to check completion.',
  parameters: {
    type: 'object' as const,
    properties: {
      task: {
        type: 'string' as const,
        description:
          'Detailed description of the task for the sub-agent to perform. Be specific about the goal, context, and expected output. Example: "Analyze the security vulnerabilities in SubAgentManager.ts and provide a detailed report with recommendations."',
      },
      agentId: {
        type: 'string' as const,
        description:
          'Optional custom identifier for the sub-agent. If not provided, a unique ID will be auto-generated. Use meaningful names for easier tracking (e.g., "security-audit", "perf-analyzer").',
      },
      cleanup: {
        type: 'string' as const,
        enum: ['delete', 'keep'],
        description:
          'Whether to automatically cleanup the sub-agent after task completion. "delete" (default) removes the agent when done, "keep" leaves it running for follow-up interactions.',
        default: 'delete',
      },
      model: {
        type: 'string' as const,
        description:
          'Override automatic model selection. By default, the system auto-selects based on task complexity. Only specify if you need a specific model (e.g., "github-copilot/gpt-codex-5.3" for code tasks).',
      },
      timeout: {
        type: 'number' as const,
        description:
          'Task timeout in seconds. Default is 600 (10 minutes). Increase for complex tasks that need more time.',
        default: 600,
      },
    },
    required: ['task'],
  },
};

/**
 * Tool schema for sessions_fork
 *
 * Forks the current session with context to handle a related subtask.
 * Unlike spawn, fork carries conversation context from the parent session.
 */
export const SessionsForkToolSchema = {
  name: 'sessions_fork',
  description:
    'Fork the current session with context to handle a related subtask. The forked session inherits conversation history based on the strategy. Use this when a subtask needs context from the current conversation, such as refactoring code that was just discussed.',
  parameters: {
    type: 'object' as const,
    properties: {
      task: {
        type: 'string' as const,
        description:
          'Task description for the forked session. This should be related to the current conversation context. Example: "Refactor the code we just discussed to use async/await instead of callbacks."',
      },
      contextStrategy: {
        type: 'string' as const,
        enum: ['full', 'recent', 'summary'],
        description:
          'How much context to include from parent session. "full" = entire conversation history, "recent" = last N messages (configurable), "summary" = AI-generated summary of key points. Default is "recent".',
        default: 'recent',
      },
      recentMessages: {
        type: 'number' as const,
        description:
          'Number of recent messages to include when contextStrategy is "recent". Default is 10. Increase if more context is needed, decrease to save tokens.',
        default: 10,
      },
    },
    required: ['task'],
  },
};

/**
 * Tool schema for sessions_list
 *
 * Lists all active sub-agent sessions with their current status.
 */
export const SessionsListToolSchema = {
  name: 'sessions_list',
  description:
    'List all active sub-agent sessions. Returns information about each agent including ID, status, task, model, and resource usage. Use this to check on spawned agents or find an agent ID for sending messages.',
  parameters: {
    type: 'object' as const,
    properties: {},
  },
};

/**
 * Tool schema for sessions_send
 *
 * Sends a message to an existing sub-agent session.
 */
export const SessionsSendToolSchema = {
  name: 'sessions_send',
  description:
    'Send a message to another agent session. Child agents: use this ONCE to send "Task complete: [summary]" when done. Parent agents: use to communicate mid-task if needed. The agent must be in "keep" mode (not auto-deleted).',
  parameters: {
    type: 'object' as const,
    properties: {
      agentId: {
        type: 'string' as const,
        description:
          'ID of the sub-agent to send the message to. Use sessions_list to get available agent IDs.',
      },
      message: {
        type: 'string' as const,
        description:
          'Message content to send to the sub-agent. This will be added to the agent\'s conversation as a user message. Example: "Please also analyze edge cases and error handling."',
      },
    },
    required: ['agentId', 'message'],
  },
};

/**
 * Tool schema for sessions_status
 *
 * Checks the status of a spawned sub-agent.
 */
export const SessionsStatusToolSchema = {
  name: 'sessions_status',
  description:
    'Check the status of a spawned sub-agent. Optionally wait for completion with a timeout. Returns the current status (running/completed/failed), response (if completed), duration, and any error messages.',
  parameters: {
    type: 'object' as const,
    properties: {
      agentId: {
        type: 'string' as const,
        description:
          'ID of the sub-agent to check. This is the agentId returned from sessions_spawn.',
      },
      wait: {
        type: 'boolean' as const,
        description:
          'If true, block until the agent completes or the timeout is reached. Default: false.',
      },
      timeoutMs: {
        type: 'number' as const,
        description:
          'Max milliseconds to wait when wait=true. Default: 30000 (30s). Max: 120000 (2min).',
      },
    },
    required: ['agentId'],
  },
};

/**
 * Collection of all sub-agent tool schemas
 *
 * Exported as a single object for easy iteration and registration.
 */
export const SubAgentToolSchemas = {
  sessions_spawn: SessionsSpawnToolSchema,
  sessions_fork: SessionsForkToolSchema,
  sessions_list: SessionsListToolSchema,
  sessions_send: SessionsSendToolSchema,
  sessions_status: SessionsStatusToolSchema,
} as const;

/**
 * Type representing all available sub-agent tool names
 */
export type SubAgentToolName = keyof typeof SubAgentToolSchemas;

/**
 * Type guard to check if a string is a valid sub-agent tool name
 */
export function isSubAgentToolName(name: string): name is SubAgentToolName {
  return name in SubAgentToolSchemas;
}
