/**
 * Plugin Slice Public API
 */

// Export public interfaces
export type { IPluginRepository } from './domain/repositories/IPluginRepository.js';
export type { IPluginDiscoveryService, DiscoveredPlugin } from './application/PluginDiscoveryService.js';
export type { ISkillMdParser, SkillMdContent } from './application/SkillMdParser.js';
export type { IPluginConflictDetector, PluginConflict, PluginConflictType } from './application/PluginConflictDetector.js';

// Export domain entities
export { Plugin } from './domain/entities/Plugin.js';
export { PluginManifest } from './domain/entities/PluginManifest.js';
export type { PluginToolDefinition, MCPServerConfig, ConfigField } from './domain/entities/PluginManifest.js';
export { PluginId } from './domain/value-objects/PluginId.js';
export { PluginVersion } from './domain/value-objects/PluginVersion.js';

// Export schema validation
export { PluginManifestValidator, PluginManifestSchema } from './domain/PluginManifestSchema.js';
export type { PluginManifestSchemaType } from './domain/PluginManifestSchema.js';

// Export events
export { PluginLoadedEvent } from './domain/events/PluginLoadedEvent.js';
export type { PluginLoadedPayload } from './domain/events/PluginLoadedEvent.js';

// Export commands/queries
export { LoadPluginCommand } from './application/commands/LoadPluginCommand.js';
export { LoadPluginHandler } from './application/commands/LoadPluginHandler.js';
export { ListPluginsQuery } from './application/queries/ListPluginsQuery.js';
export { ListPluginsHandler } from './application/queries/ListPluginsHandler.js';

// Export application services
export { PluginDiscoveryService } from './application/PluginDiscoveryService.js';
export { SkillMdParser } from './application/SkillMdParser.js';
export { PluginConflictDetector } from './application/PluginConflictDetector.js';

// Export orchestrator (main entry point for this slice)
export { PluginOrchestrator } from './application/PluginOrchestrator.js';

// Export concrete implementations (for DI registration)
export { FileSystemPluginRepository } from './infrastructure/FileSystemPluginRepository.js';
export type { ValidationResult as PluginValidationResult, ValidationIssue } from './infrastructure/PluginValidator.js';
export { validateManifest, isValidSemver, isValidPluginType, isValidToolType } from './infrastructure/PluginValidator.js';
