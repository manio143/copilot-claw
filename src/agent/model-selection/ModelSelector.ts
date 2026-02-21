/**
 * Model selector for choosing appropriate models based on task type and complexity
 * Integrates with Phase 0 ConfigLoader for configuration management
 */

import { ConfigLoader } from '../../core/config/ConfigLoader.js';
import { TaskType, ComplexityLevel, ModelSelectionConfig } from './types.js';

/**
 * Default model selection configuration
 */
const DEFAULT_CONFIG: ModelSelectionConfig = {
  enabled: true,
  defaultModel: 'gpt-5',
  taskMappings: {
    [TaskType.CODING]: ['gpt-codex-5.3', 'gpt-5'],
    [TaskType.RESEARCH]: ['claude-sonnet-4.5', 'gpt-5'],
    [TaskType.DATA_PROCESSING]: ['gpt-5', 'gpt-4.1'],
    [TaskType.GENERAL]: ['gpt-5'],
  },
  complexityMultipliers: {
    simple: 0.8,
    medium: 1.0,
    complex: 1.2,
  },
};

/**
 * Known available models (static list for Phase 2.1)
 * In future phases, this could be queried from the Copilot SDK API
 */
const KNOWN_AVAILABLE_MODELS = [
  'gpt-5',
  'gpt-4.1',
  'gpt-3.5',
  'claude-sonnet-4.5',
  'gpt-codex-5.3',
];

/**
 * Ultimate fallback model - most reliable base model
 */
const ULTIMATE_FALLBACK = 'gpt-4.1';

/**
 * ModelSelector class
 * Selects appropriate models based on task type, complexity, and configuration
 */
export class ModelSelector {
  private config: ModelSelectionConfig;

  /**
   * Create a new ModelSelector
   * @param configLoader - Phase 0 ConfigLoader instance
   */
  constructor(private readonly configLoader: ConfigLoader) {
    this.config = DEFAULT_CONFIG;
  }

  /**
   * Initialize the selector by loading configuration
   * Should be called after construction
   */
  async initialize(): Promise<void> {
    const result = await this.configLoader.load();
    
    if (result.isSuccess()) {
      const appConfig = result.getValue();
      
      // Check if agent.modelSelection exists in config
      const modelSelectionConfig = (appConfig as any).agent?.modelSelection;
      
      if (modelSelectionConfig) {
        // Merge with defaults
        this.config = {
          ...DEFAULT_CONFIG,
          ...modelSelectionConfig,
          taskMappings: {
            ...DEFAULT_CONFIG.taskMappings,
            ...modelSelectionConfig.taskMappings,
          },
          complexityMultipliers: {
            ...DEFAULT_CONFIG.complexityMultipliers,
            ...modelSelectionConfig.complexityMultipliers,
          },
        };
      }
    }
    // If config load fails or modelSelection not present, use defaults
  }

  /**
   * Select a model for a specific task type and complexity
   * 
   * @param taskType - Type of task (coding, research, data-processing, general)
   * @param _complexity - Optional complexity level (simple, medium, complex) - reserved for future use
   * @returns Selected model name
   * 
   * @example
   * ```typescript
   * const model = selector.selectForTask(TaskType.CODING, 'complex');
   * // Returns: 'gpt-codex-5.3'
   * ```
   */
  selectForTask(taskType: TaskType, _complexity?: ComplexityLevel): string {
    if (!this.config.enabled) {
      return this.config.defaultModel;
    }

    // Get task-specific models
    const taskModels = this.config.taskMappings[taskType];
    
    if (!taskModels || taskModels.length === 0) {
      return this.config.defaultModel;
    }

    // For now, select the first model from the list
    // In the future, we could use complexity multipliers to choose between models
    // or check model availability
    const selectedModel = taskModels[0];

    return selectedModel;
  }

  /**
   * Select the best available model from a list of preferred models
   * Implements fallback chain with availability checking
   * 
   * @param preferred - Array of preferred model names (in priority order)
   * @returns Promise resolving to the selected model name
   * 
   * @example
   * ```typescript
   * const model = await selector.selectBestAvailable([
   *   'gpt-codex-5.3',
   *   'claude-sonnet-4.5',
   *   'gpt-5'
   * ]);
   * // Returns: 'gpt-codex-5.3' (first available)
   * ```
   */
  async selectBestAvailable(preferred: string[]): Promise<string> {
    if (!this.config.enabled) {
      return this.config.defaultModel;
    }

    // Handle empty array - return ultimate fallback
    if (!preferred || preferred.length === 0) {
      return ULTIMATE_FALLBACK;
    }

    // Try each model in order, checking availability
    for (const model of preferred) {
      if (await this.isModelAvailable(model)) {
        return model;
      }
    }

    // Ultimate fallback if none are available
    return ULTIMATE_FALLBACK;
  }

  /**
   * Check if a model is available
   * Currently uses a static list of known models
   * In future phases, this could query the Copilot SDK API
   * 
   * @param model - Model name to check
   * @returns Promise resolving to true if available, false otherwise
   */
  private async isModelAvailable(model: string): Promise<boolean> {
    // For Phase 2.1, use static list
    // This could be extended to query Copilot SDK in the future
    return KNOWN_AVAILABLE_MODELS.includes(model);
  }

  /**
   * Get the current configuration
   * @returns Current model selection configuration
   */
  getConfig(): Readonly<ModelSelectionConfig> {
    return { ...this.config };
  }

  /**
   * Check if model selection is enabled
   * @returns true if enabled, false otherwise
   */
  isEnabled(): boolean {
    return this.config.enabled;
  }

  /**
   * Get the default model
   * @returns Default model name
   */
  getDefaultModel(): string {
    return this.config.defaultModel;
  }

  /**
   * Get task mappings for a specific task type
   * @param taskType - Task type to query
   * @returns Array of model names for the task type, or empty array if not found
   */
  getTaskModels(taskType: TaskType): string[] {
    return this.config.taskMappings[taskType] || [];
  }
}
