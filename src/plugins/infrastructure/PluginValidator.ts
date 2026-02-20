/**
 * Plugin Validator - Pure validation logic
 * 
 * Validates plugin manifests (skill.json) without any I/O operations.
 * This is functional core logic - pure functions with no side effects.
 * 
 * @module plugins/infrastructure/PluginValidator
 */

/**
 * Validation issue describing a specific problem with the manifest
 */
export interface ValidationIssue {
  /** Field path (e.g., 'name', 'tools[0].type') */
  field: string;

  /** Human-readable description of the issue */
  message: string;

  /** Optional additional context */
  context?: Record<string, unknown>;
}

/**
 * Result of manifest validation
 */
export interface ValidationResult {
  /** Whether the manifest is valid */
  valid: boolean;

  /** List of validation issues (empty if valid) */
  issues: ValidationIssue[];
}

/**
 * Semantic version regex (simplified)
 * Matches: 1.0.0, 1.2.3, 0.0.1, 1.0.0-alpha, 1.0.0+build
 */
const SEMVER_REGEX = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

/**
 * Valid plugin types
 */
const VALID_PLUGIN_TYPES = ['skill', 'tool', 'mcp', 'hybrid'] as const;

/**
 * Valid tool types
 */
const VALID_TOOL_TYPES = ['native', 'script'] as const;

/**
 * Validate a plugin manifest
 * 
 * Pure function that checks all validation rules and returns issues.
 * Does not throw exceptions - returns ValidationResult with issues array.
 * 
 * @param manifest - Raw manifest data to validate
 * @returns Validation result with issues
 * 
 * @example
 * ```typescript
 * const result = validateManifest({ name: 'weather', version: '1.0.0' });
 * 
 * if (result.valid) {
 *   console.log('Manifest is valid');
 * } else {
 *   result.issues.forEach(issue => {
 *     console.error(`${issue.field}: ${issue.message}`);
 *   });
 * }
 * ```
 */
export function validateManifest(manifest: unknown): ValidationResult {
  const issues: ValidationIssue[] = [];

  // Check if manifest is an object
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    issues.push({
      field: 'root',
      message: 'Manifest must be an object',
      context: { type: typeof manifest, isArray: Array.isArray(manifest) },
    });
    // Cannot continue validation if not an object
    return { valid: false, issues };
  }

  const obj = manifest as Record<string, unknown>;

  // Validate required field: name
  if (!obj.name) {
    issues.push({
      field: 'name',
      message: 'Field "name" is required',
    });
  } else if (typeof obj.name !== 'string') {
    issues.push({
      field: 'name',
      message: 'Field "name" must be a string',
      context: { type: typeof obj.name },
    });
  }

  // Validate required field: version
  if (!obj.version) {
    issues.push({
      field: 'version',
      message: 'Field "version" is required',
    });
  } else if (typeof obj.version !== 'string') {
    issues.push({
      field: 'version',
      message: 'Field "version" must be a string',
      context: { type: typeof obj.version },
    });
  } else if (!SEMVER_REGEX.test(obj.version)) {
    issues.push({
      field: 'version',
      message: `Field "version" must be a valid semantic version (e.g., 1.0.0)`,
      context: { value: obj.version },
    });
  }

  // Validate optional field: type
  if (obj.type !== undefined) {
    if (typeof obj.type !== 'string') {
      issues.push({
        field: 'type',
        message: 'Field "type" must be a string',
        context: { type: typeof obj.type },
      });
    } else if (!VALID_PLUGIN_TYPES.includes(obj.type as any)) {
      issues.push({
        field: 'type',
        message: `Field "type" must be one of: ${VALID_PLUGIN_TYPES.join(', ')}`,
        context: { value: obj.type, validTypes: VALID_PLUGIN_TYPES },
      });
    }
  }

  // Validate optional field: tools
  if (obj.tools !== undefined) {
    if (!Array.isArray(obj.tools)) {
      issues.push({
        field: 'tools',
        message: 'Field "tools" must be an array',
        context: { type: typeof obj.tools },
      });
    } else {
      // Validate each tool definition
      obj.tools.forEach((tool, index) => {
        validateTool(tool, index, issues);
      });
    }
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

/**
 * Validate a single tool definition
 * 
 * @param tool - Tool definition to validate
 * @param index - Tool index in the array (for error messages)
 * @param issues - Array to collect validation issues
 */
function validateTool(
  tool: unknown,
  index: number,
  issues: ValidationIssue[]
): void {
  const fieldPrefix = `tools[${index}]`;

  // Tool must be an object
  if (!tool || typeof tool !== 'object' || Array.isArray(tool)) {
    issues.push({
      field: fieldPrefix,
      message: 'Tool definition must be an object',
      context: { type: typeof tool },
    });
    return; // Cannot continue validation
  }

  const toolObj = tool as Record<string, unknown>;

  // Validate required field: type
  if (!toolObj.type) {
    issues.push({
      field: `${fieldPrefix}.type`,
      message: 'Tool "type" is required',
    });
  } else if (typeof toolObj.type !== 'string') {
    issues.push({
      field: `${fieldPrefix}.type`,
      message: 'Tool "type" must be a string',
      context: { type: typeof toolObj.type },
    });
  } else if (!VALID_TOOL_TYPES.includes(toolObj.type as any)) {
    issues.push({
      field: `${fieldPrefix}.type`,
      message: `Tool "type" must be one of: ${VALID_TOOL_TYPES.join(', ')}`,
      context: { value: toolObj.type, validTypes: VALID_TOOL_TYPES },
    });
  }

  // Validate required field: name
  if (!toolObj.name) {
    issues.push({
      field: `${fieldPrefix}.name`,
      message: 'Tool "name" is required',
    });
  } else if (typeof toolObj.name !== 'string') {
    issues.push({
      field: `${fieldPrefix}.name`,
      message: 'Tool "name" must be a string',
      context: { type: typeof toolObj.name },
    });
  }
}

/**
 * Helper: Check if a string is a valid semantic version
 * 
 * @param version - Version string to check
 * @returns True if valid semver
 */
export function isValidSemver(version: string): boolean {
  return SEMVER_REGEX.test(version);
}

/**
 * Helper: Check if a plugin type is valid
 * 
 * @param type - Plugin type to check
 * @returns True if valid
 */
export function isValidPluginType(type: string): boolean {
  return VALID_PLUGIN_TYPES.includes(type as any);
}

/**
 * Helper: Check if a tool type is valid
 * 
 * @param type - Tool type to check
 * @returns True if valid
 */
export function isValidToolType(type: string): boolean {
  return VALID_TOOL_TYPES.includes(type as any);
}
