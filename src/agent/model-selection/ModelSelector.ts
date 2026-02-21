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
 * Model cost mapping (relative cost units per request)
 * These are estimates for Phase 2.1 and can be refined based on actual usage
 * 
 * Cost Tiers:
 * - 5: Premium models (highest quality, highest cost)
 * - 4: Specialized models (code-focused, domain-specific)
 * - 3: Reserved for future models
 * - 2: Standard models (good balance of quality and cost)
 * - 1: Budget models (basic capabilities, lowest cost)
 */
const MODEL_COSTS: Record<string, number> = {
  'gpt-5': 5,              // Premium - highest quality
  'claude-sonnet-4.5': 5,  // Premium - highest quality
  'gpt-codex-5.3': 4,      // Specialized - code-focused
  'gpt-4.1': 2,            // Standard - reliable baseline
  'gpt-3.5': 1,            // Budget - basic tasks
};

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
   * Select a model within a specified budget constraint
   * Filters available models by cost and selects the best one within budget
   * 
   * @param taskType - Type of task (coding, research, data-processing, general)
   * @param complexity - Complexity level (simple, medium, complex)
   * @param maxCost - Maximum cost tier allowed (1-5)
   * @returns Promise resolving to selected model name
   * 
   * @example
   * ```typescript
   * // Get best coding model within budget constraint
   * const model = await selector.selectWithinBudget(TaskType.CODING, 'complex', 3);
   * // Returns: 'gpt-4.1' (cost 2, within budget of 3)
   * ```
   */
  async selectWithinBudget(
    taskType: TaskType,
    complexity: ComplexityLevel,
    maxCost: number
  ): Promise<string> {
    if (!this.config.enabled) {
      return this.config.defaultModel;
    }

    // Get candidate models for this task type
    const candidates = this.getTaskModels(taskType);
    
    if (candidates.length === 0) {
      // No task-specific models, fall back to default selection
      return this.selectForTask(taskType, complexity);
    }

    // Filter by budget constraint
    const affordable = candidates.filter(model => {
      const cost = this.getModelCost(model);
      return cost <= maxCost;
    });

    if (affordable.length === 0) {
      // No affordable models, log and fall back to standard selection
      console.info(
        `[ModelSelector] No models within budget (maxCost: ${maxCost}) for ${taskType}. ` +
        `Falling back to standard selection.`
      );
      return this.selectForTask(taskType, complexity);
    }

    // Select first affordable model (already in priority order)
    const selectedModel = affordable[0];
    const selectedCost = this.getModelCost(selectedModel);
    
    console.info(
      `[ModelSelector] Selected model within budget: ${selectedModel} ` +
      `(cost: ${selectedCost}, maxCost: ${maxCost}, task: ${taskType}, complexity: ${complexity})`
    );

    return selectedModel;
  }

  /**
   * Get the cost tier of a model
   * Returns the cost from the MODEL_COSTS mapping, or a default value
   * 
   * @param model - Model name
   * @returns Cost tier (1-5)
   */
  getModelCost(model: string): number {
    return MODEL_COSTS[model] ?? 3; // Default to mid-tier cost if unknown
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
