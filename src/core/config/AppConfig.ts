/**
 * Application configuration schema
 * Defines the structure of config.json
 */

import { z } from 'zod';

/**
 * Logging configuration
 */
export const LoggingConfigSchema = z.object({
  level: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  file: z.string().optional(),
});

export type LoggingConfig = z.infer<typeof LoggingConfigSchema>;

/**
 * Model configuration for Copilot
 */
export const ModelConfigSchema = z.object({
  /**
   * Default model to use for new sessions
   */
  defaultModel: z.string().default('gpt-5'),

  /**
   * Sampling temperature (0.0 - 1.0)
   * Lower = more deterministic, Higher = more creative
   */
  temperature: z.coerce.number().min(0).max(1).default(0.7),

  /**
   * Maximum tokens in model responses
   */
  maxTokens: z.coerce.number().positive().default(4096),

  /**
   * List of available models
   */
  availableModels: z
    .array(z.string())
    .default(['gpt-5', 'claude-sonnet-4.5', 'claude-opus-4']),
});

export type ModelConfig = z.infer<typeof ModelConfigSchema>;

/**
 * Model selection configuration
 * Used by the model selection system to choose appropriate models for tasks
 */
export const ModelSelectionConfigSchema = z.object({
  /**
   * Whether model selection is enabled
   */
  enabled: z.boolean().default(true),

  /**
   * Default model to use when no specific match is found
   */
  defaultModel: z.string().default('gpt-5'),

  /**
   * Task-specific model mappings (priority order)
   */
  taskMappings: z.record(z.array(z.string())).default({
    coding: ['gpt-codex-5.3', 'gpt-5'],
    research: ['claude-sonnet-4.5', 'gpt-5'],
    'data-processing': ['gpt-5', 'gpt-4.1'],
    general: ['gpt-5'],
  }),

  /**
   * Complexity-based score multipliers
   */
  complexityMultipliers: z.object({
    simple: z.coerce.number().default(0.8),
    medium: z.coerce.number().default(1.0),
    complex: z.coerce.number().default(1.2),
  }).default({
    simple: 0.8,
    medium: 1.0,
    complex: 1.2,
  }),
});

export type ModelSelectionConfig = z.infer<typeof ModelSelectionConfigSchema>;

/**
 * Agent configuration
 */
export const AgentConfigSchema = z.object({
  /**
   * Model settings for the agent
   */
  model: ModelConfigSchema.default({}),

  /**
   * Model selection settings
   */
  modelSelection: ModelSelectionConfigSchema.optional(),

  /**
   * Optional path to custom system prompt file
   */
  systemPromptPath: z.string().optional(),

  /**
   * Path to workspace directory containing instruction files
   */
  workspacePath: z.string().optional(),

  /**
   * List of instruction files to load from workspace
   */
  instructionFiles: z.array(z.string()).default(['SOUL.md', 'AGENTS.md', 'USER.md', 'TOOLS.md']),
});

export type AgentConfig = z.infer<typeof AgentConfigSchema>;

/**
 * Plugin configuration
 */
export const PluginConfigSchema = z.object({
  searchPaths: z.array(z.string()).default([]),
  autoDiscover: z.boolean().default(true),
  /**
   * Hot-reload configuration
   */
  hotReload: z.object({
    /**
     * Enable hot-reload (watch for file changes)
     */
    enabled: z.boolean().default(false),
    /**
     * Debounce delay in milliseconds (default: 500)
     */
    debounceMs: z.coerce.number().positive().default(500),
    /**
     * File patterns to watch (default: ['skill.json', 'SKILL.md', '*.ts', '*.js'])
     */
    watchPatterns: z.array(z.string()).default(['skill.json', 'SKILL.md', '*.ts', '*.js']),
  }).optional(),
});

export type PluginConfig = z.infer<typeof PluginConfigSchema>;

/**
 * Tracing configuration
 */
export const TracingConfigSchema = z.object({
  enabled: z.boolean().default(true),
  outputDir: z.string().optional(),
  serviceName: z.string().default('openclaw-lite'),
  /**
   * Sampling rate (0.0 - 1.0)
   * 0.0 = no sampling (no traces)
   * 0.1 = 10% sampling
   * 1.0 = 100% sampling (all traces)
   * Default: 1.0 (100% sampling) if not specified
   */
  samplingRate: z.coerce.number().min(0).max(1).optional(),
  /**
   * Maximum age in days for session directories before cleanup
   * Default: 30
   */
  sessionMaxAgeDays: z.coerce.number().min(1).default(30),
  /**
   * Optional OpenTelemetry export endpoint (e.g., Jaeger, OTLP)
   */
  exportEndpoint: z.string().optional(),
});

export type TracingConfig = z.infer<typeof TracingConfigSchema>;

/**
 * MCP Server configuration
 */
export const MCPServerConfigSchema = z.object({
  name: z.string().optional(),
  transport: z.enum(['stdio', 'http']),
  
  // stdio config
  command: z.string().optional(),
  args: z.array(z.string()).optional(),
  env: z.record(z.string()).optional(),

  // http config
  url: z.string().optional(),
  headers: z.record(z.string()).optional(),

  // common
  timeout: z.number().optional(),
  reconnect: z.boolean().default(true),
  reconnectDelay: z.number().default(1000),
  maxReconnectAttempts: z.number().default(5),
});

export type MCPServerConfigType = z.infer<typeof MCPServerConfigSchema>;

/**
 * MCP configuration
 */
export const MCPConfigSchema = z.object({
  servers: z.record(MCPServerConfigSchema).optional(),
});

export type MCPConfig = z.infer<typeof MCPConfigSchema>;

/**
 * Complete application configuration
 */
export const AppConfigSchema = z.object({
  logging: LoggingConfigSchema.default({}),
  agent: AgentConfigSchema.default({}),
  plugins: PluginConfigSchema.default({}),
  tracing: TracingConfigSchema.default({}),
  mcp: MCPConfigSchema.optional(),
});

export type AppConfig = z.infer<typeof AppConfigSchema>;

/**
 * Validate and parse configuration
 */
export function parseConfig(config: unknown): AppConfig {
  return AppConfigSchema.parse(config);
}

/**
 * Create default configuration
 */
export function defaultConfig(): AppConfig {
  return AppConfigSchema.parse({});
}
