/**
 * Plugin Slice Public API
 */

// Export public interfaces
export type { IPluginRepository } from './domain/repositories/IPluginRepository';
export type { IPluginDiscoveryService, DiscoveredPlugin } from './application/PluginDiscoveryService';
export type { ISkillMdParser, SkillMdContent } from './application/SkillMdParser';
export type { IPluginConflictDetector, PluginConflict, PluginConflictType } from './application/PluginConflictDetector';

// Export domain entities
export { Plugin } from './domain/entities/Plugin';
export { PluginManifest } from './domain/entities/PluginManifest';
export type { PluginToolDefinition, MCPServerConfig, ConfigField } from './domain/entities/PluginManifest';
export { PluginId } from './domain/value-objects/PluginId';
export { PluginVersion } from './domain/value-objects/PluginVersion';

// Export schema validation
export { PluginManifestValidator, PluginManifestSchema } from './domain/PluginManifestSchema';
export type { PluginManifestSchemaType } from './domain/PluginManifestSchema';

// Export events
export { PluginLoadedEvent } from './domain/events/PluginLoadedEvent';
export type { PluginLoadedPayload } from './domain/events/PluginLoadedEvent';

// Export commands/queries
export { LoadPluginCommand } from './application/commands/LoadPluginCommand';
export { LoadPluginHandler } from './application/commands/LoadPluginHandler';
export { ListPluginsQuery } from './application/queries/ListPluginsQuery';
export { ListPluginsHandler } from './application/queries/ListPluginsHandler';

// Export application services
export { PluginDiscoveryService } from './application/PluginDiscoveryService';
export { SkillMdParser } from './application/SkillMdParser';
export { PluginConflictDetector } from './application/PluginConflictDetector';

// Export orchestrator (main entry point for this slice)
export { PluginOrchestrator } from './application/PluginOrchestrator';

// Export concrete implementations (for DI registration)
export { FileSystemPluginRepository } from './infrastructure/FileSystemPluginRepository';
export type { ValidationResult as PluginValidationResult, ValidationIssue } from './infrastructure/PluginValidator';
export { validateManifest, isValidSemver, isValidPluginType, isValidToolType } from './infrastructure/PluginValidator';
