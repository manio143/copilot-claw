/**
 * Configuration loader with template expansion and environment variable support
 * 
 * Features:
 * - Template expansion: {CONFIG_DIR}, {DATA_DIR}, {SKILLS_DIR}, {TRACES_DIR}, {HOME}
 * - Environment variable expansion: ${ENV_VAR}
 * - Environment variable overrides: OPENCLAW_* → nested config paths
 * - Load from file with fallback to defaults
 * - Save/generate default config
 * 
 * @example
 * ```typescript
 * const loader = new ConfigLoader(platformPaths);
 * const result = await loader.load('/path/to/config.json');
 * if (result.isSuccess()) {
 *   const config = result.getValue();
 * }
 * ```
 */

import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { AppConfig, AppConfigSchema } from './AppConfig.js';
import { IPlatformPaths } from '../interfaces/IPlatformPaths.js';
import { Result } from '../types/Result.js';
import { ConfigurationError } from '../errors/ConfigurationError.js';
import { ZodError } from 'zod';

/**
 * Template variable mappings
 */
interface TemplateVariables {
  CONFIG_DIR: string;
  DATA_DIR: string;
  SKILLS_DIR: string;
  TRACES_DIR: string;
  HOME: string;
}

/**
 * ConfigLoader class
 * Handles loading, validating, and saving configuration files
 */
export class ConfigLoader {
  private templateVariables: TemplateVariables;

  constructor(private readonly platformPaths: IPlatformPaths) {
    // Initialize template variables
    this.templateVariables = {
      CONFIG_DIR: platformPaths.getConfigDir(),
      DATA_DIR: platformPaths.getDataDir(),
      SKILLS_DIR: platformPaths.getSkillsDir(),
      TRACES_DIR: platformPaths.getTracesDir(),
      HOME: os.homedir(),
    };
  }

  /**
   * Load configuration from file
   * Falls back to defaults if file doesn't exist
   * 
   * @param configPath - Optional path to config file (defaults to {CONFIG_DIR}/config.json)
   * @returns Result containing AppConfig or ConfigurationError
   */
  async load(configPath?: string): Promise<Result<AppConfig, ConfigurationError>> {
    try {
      // 1. Determine config file path
      const filePath = configPath || path.join(
        this.platformPaths.getConfigDir(),
        'config.json'
      );

      // 2. Try to read file, use empty object if doesn't exist
      let configData: any = {};
      try {
        const content = await fs.readFile(filePath, 'utf-8');
        configData = JSON.parse(content);
      } catch (error) {
        // If file doesn't exist, use defaults (ENOENT)
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          // File doesn't exist, use defaults
          configData = {};
        } else if (error instanceof SyntaxError) {
          // JSON parse error
          return Result.fail(
            new ConfigurationError(
              'INVALID_JSON',
              `Failed to parse config file: ${error.message}`,
              { filePath, error: error.message }
            )
          );
        } else {
          // Other read error
          return Result.fail(
            new ConfigurationError(
              'READ_FAILED',
              `Failed to read config file: ${(error as Error).message}`,
              { filePath }
            )
          );
        }
      }

      // 3. Expand template variables
      configData = this.expandTemplates(configData);

      // 4. Expand environment variables
      configData = this.expandEnvironmentVariables(configData);

      // 5. Validate with Zod schema (fills in defaults)
      let validated: AppConfig;
      try {
        validated = AppConfigSchema.parse(configData);
      } catch (error) {
        if (error instanceof ZodError) {
          return Result.fail(
            new ConfigurationError(
              'VALIDATION_FAILED',
              this.formatValidationError(error),
              { filePath, zodError: error.errors }
            )
          );
        }
        throw error;
      }

      // 6. Apply environment variable overrides (after defaults are filled in)
      validated = this.applyEnvironmentOverrides(validated) as AppConfig;

      return Result.ok(validated);
    } catch (error) {
      return Result.fail(
        new ConfigurationError(
          'UNKNOWN_ERROR',
          `Unexpected error loading config: ${(error as Error).message}`,
          { error: (error as Error).message }
        )
      );
    }
  }

  /**
   * Save configuration to file
   * Creates parent directories if they don't exist
   * 
   * @param config - Configuration to save
   * @param filePath - Path to save config file
   * @returns Result indicating success or failure
   */
  async save(config: AppConfig, filePath: string): Promise<Result<void, ConfigurationError>> {
    try {
      // Ensure parent directory exists
      const dir = path.dirname(filePath);
      await fs.mkdir(dir, { recursive: true });

      // Format JSON with indentation
      const content = JSON.stringify(config, null, 2);

      // Write file
      await fs.writeFile(filePath, content, 'utf-8');

      return Result.ok(undefined);
    } catch (error) {
      return Result.fail(
        new ConfigurationError(
          'WRITE_FAILED',
          `Failed to write config file: ${(error as Error).message}`,
          { filePath, error: (error as Error).message }
        )
      );
    }
  }

  /**
   * Generate default configuration file
   * 
   * @param filePath - Path to save default config
   * @returns Result indicating success or failure
   */
  async generateDefault(filePath: string): Promise<Result<void, ConfigurationError>> {
    const defaultConfig = AppConfigSchema.parse({});
    return this.save(defaultConfig, filePath);
  }

  /**
   * Expand template variables in configuration object
   * Recursively processes all string values
   * 
   * Templates: {CONFIG_DIR}, {DATA_DIR}, {SKILLS_DIR}, {TRACES_DIR}, {HOME}
   */
  private expandTemplates(obj: any): any {
    if (typeof obj === 'string') {
      return this.expandTemplateString(obj);
    }

    if (Array.isArray(obj)) {
      return obj.map(item => this.expandTemplates(item));
    }

    if (obj !== null && typeof obj === 'object') {
      const expanded: any = {};
      for (const [key, value] of Object.entries(obj)) {
        expanded[key] = this.expandTemplates(value);
      }
      return expanded;
    }

    return obj;
  }

  /**
   * Expand template variables in a string
   */
  private expandTemplateString(str: string): string {
    let result = str;
    for (const [key, value] of Object.entries(this.templateVariables)) {
      result = result.replace(new RegExp(`\\{${key}\\}`, 'g'), value);
    }
    return result;
  }

  /**
   * Expand environment variables in configuration object
   * Recursively processes all string values
   * 
   * Syntax: ${ENV_VAR}
   * Missing variables are replaced with empty string
   */
  private expandEnvironmentVariables(obj: any): any {
    if (typeof obj === 'string') {
      return this.expandEnvironmentString(obj);
    }

    if (Array.isArray(obj)) {
      return obj.map(item => this.expandEnvironmentVariables(item));
    }

    if (obj !== null && typeof obj === 'object') {
      const expanded: any = {};
      for (const [key, value] of Object.entries(obj)) {
        expanded[key] = this.expandEnvironmentVariables(value);
      }
      return expanded;
    }

    return obj;
  }

  /**
   * Expand environment variables in a string
   * 
   * Replaces ${ENV_VAR} with environment variable values.
   * Missing variables are replaced with empty string.
   * Expanded values are sanitized to prevent injection of
   * null bytes or control characters.
   */
  private expandEnvironmentString(str: string): string {
    return str.replace(/\$\{([^}]+)\}/g, (_, varName) => {
      const value = process.env[varName] || '';
      return this.sanitizeExpandedValue(value);
    });
  }

  /**
   * Sanitize a value expanded from environment variables or templates.
   * Strips null bytes and other control characters (except common whitespace)
   * that could cause path traversal or injection issues.
   */
  private sanitizeExpandedValue(value: string): string {
    // Remove null bytes and non-printable control characters (except \t, \n, \r)
    // eslint-disable-next-line no-control-regex
    return value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  }

  /**
   * Apply environment variable overrides
   * 
   * Environment variables with OPENCLAW_ prefix override config values
   * Format: OPENCLAW_SECTION_SUBSECTION_FIELD
   * Example: OPENCLAW_LOGGING_LEVEL → logging.level
   * Example: OPENCLAW_AGENT_MODEL_DEFAULTMODEL → agent.model.defaultmodel
   * Example: OPENCLAW_AGENT_MODEL_TEMPERATURE → agent.model.temperature
   * 
   * Converts underscore-separated paths to nested object paths (all lowercase).
   * For camelCase fields, omit underscores in env var name.
   */
  private applyEnvironmentOverrides(config: any): any {
    const result = JSON.parse(JSON.stringify(config)); // Deep clone

    // Find all OPENCLAW_ environment variables
    for (const [envKey, envValue] of Object.entries(process.env)) {
      if (!envKey.startsWith('OPENCLAW_')) {
        continue;
      }

      // Remove prefix
      const pathString = envKey.substring('OPENCLAW_'.length);
      
      // Convert to camelCase path intelligently
      const path = this.envKeyToPath(pathString);

      // Set value at path
      this.setValueAtPath(result, path, envValue || '');
    }

    return result;
  }

  /**
   * Convert environment variable key to config path
   * 
   * Strategy: Split by underscore, convert each segment to lowercase,
   * then try to intelligently merge segments that should be camelCase.
   * 
   * Examples:
   * - LOGGING_LEVEL → ["logging", "level"]
   * - AGENT_MODEL_TEMPERATURE → ["agent", "model", "temperature"]
   * - AGENT_MODEL_DEFAULT_MODEL → ["agent", "model", "defaultModel"]
   * - AGENT_MODEL_MAXDEFAULT_TOKENS → ["agent", "model", "maxTokens"]
   * 
   * For compound field names (like defaultModel, maxTokens), consecutive
   * uppercase segments are merged into camelCase.
   */
  private envKeyToPath(envKey: string): string[] {
    const segments = envKey.split('_');
    const result: string[] = [];
    
    let i = 0;
    while (i < segments.length) {
      const segment = segments[i].toLowerCase();
      
      // Check if this could be part of a camelCase compound word
      // Heuristic: if next segment starts with a capital (implied by being all-caps in env var)
      // and current accumulated path has 2+ segments, try merging
      if (i < segments.length - 1 && result.length >= 2) {
        // Try merging this and next segment as camelCase
        const nextSegment = segments[i + 1];
        const camelCased = segment + nextSegment.charAt(0).toUpperCase() + nextSegment.slice(1).toLowerCase();
        
        // Check if this matches common camelCase patterns
        if (this.isLikelyCamelCaseField(camelCased)) {
          result.push(camelCased);
          i += 2; // Skip next segment
          continue;
        }
      }
      
      result.push(segment);
      i++;
    }
    
    return result;
  }

  /**
   * Check if a string looks like a camelCase field name
   * Based on common patterns in config
   */
  private isLikelyCamelCaseField(str: string): boolean {
    // Common camelCase patterns in config
    const patterns = [
      /^default[A-Z]/,    // defaultModel, defaultValue
      /^max[A-Z]/,        // maxTokens, maxLength
      /^min[A-Z]/,        // minValue, minLength
      /^auto[A-Z]/,       // autoDiscover, autoSave
      /^system[A-Z]/,     // systemPrompt, systemPath
      /^output[A-Z]/,     // outputDir, outputFile
      /^search[A-Z]/,     // searchPaths, searchDir
      /^available[A-Z]/,  // availableModels
      /^service[A-Z]/,    // serviceName
    ];
    
    return patterns.some(pattern => pattern.test(str));
  }

  /**
   * Set a value at a nested path in an object
   * Converts string values to appropriate types based on existing value
   */
  private setValueAtPath(obj: any, path: string[], value: string): void {
    let current = obj;

    // Navigate to the parent object
    for (let i = 0; i < path.length - 1; i++) {
      const key = path[i];
      if (!(key in current)) {
        current[key] = {};
      }
      current = current[key];
    }

    const lastKey = path[path.length - 1];

    // Convert value to appropriate type
    let convertedValue: any = value;

    // Check if the target field already exists to infer type
    if (lastKey in current) {
      const existingValue = current[lastKey];
      
      if (typeof existingValue === 'number') {
        convertedValue = parseFloat(value);
        if (isNaN(convertedValue)) {
          convertedValue = value; // Keep as string if parse fails
        }
      } else if (typeof existingValue === 'boolean') {
        convertedValue = value.toLowerCase() === 'true';
      }
      // For string types, keep as string
    } else {
      // Try to infer type from value
      if (value === 'true' || value === 'false') {
        convertedValue = value === 'true';
      } else if (!isNaN(parseFloat(value)) && isFinite(parseFloat(value))) {
        convertedValue = parseFloat(value);
      }
    }

    current[lastKey] = convertedValue;
  }

  /**
   * Format Zod validation error into readable message
   */
  private formatValidationError(error: ZodError): string {
    const messages = error.errors.map(err => {
      const path = err.path.join('.');
      return `  - ${path}: ${err.message}`;
    });

    return `Configuration validation failed:\n${messages.join('\n')}`;
  }
}
