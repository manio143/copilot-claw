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
 * Agent configuration
 */
export const AgentConfigSchema = z.object({
  /**
   * Model settings for the agent
   */
  model: ModelConfigSchema.default({}),

  /**
   * Optional path to custom system prompt file
   */
  systemPromptPath: z.string().optional(),
});

export type AgentConfig = z.infer<typeof AgentConfigSchema>;

/**
 * Plugin configuration
 */
export const PluginConfigSchema = z.object({
  searchPaths: z.array(z.string()).default([]),
  autoDiscover: z.boolean().default(true),
});

export type PluginConfig = z.infer<typeof PluginConfigSchema>;

/**
 * Tracing configuration
 */
export const TracingConfigSchema = z.object({
  enabled: z.boolean().default(true),
  outputDir: z.string().optional(),
  serviceName: z.string().default('openclaw-lite'),
});

export type TracingConfig = z.infer<typeof TracingConfigSchema>;

/**
 * Complete application configuration
 */
export const AppConfigSchema = z.object({
  logging: LoggingConfigSchema.default({}),
  agent: AgentConfigSchema.default({}),
  plugins: PluginConfigSchema.default({}),
  tracing: TracingConfigSchema.default({}),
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
