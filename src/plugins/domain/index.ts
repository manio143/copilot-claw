/**
 * Plugin domain layer
 * 
 * Core business logic and domain models for the plugin system.
 */

// Entities
export { Plugin } from './entities/Plugin';
export { PluginManifest } from './entities/PluginManifest';
export type {
  PluginManifestData,
  PluginToolDefinition,
  MCPServerConfig,
  ConfigField,
} from './entities/PluginManifest';

// Value objects
export { PluginId } from './value-objects/PluginId';
export { PluginVersion } from './value-objects/PluginVersion';

// Events
export { PluginLoadedEvent } from './events/PluginLoadedEvent';
export type { PluginLoadedPayload } from './events/PluginLoadedEvent';

// Repositories (interfaces)
export type { IPluginRepository } from './repositories/IPluginRepository';

// Services (interfaces)
export type { IPluginWatcher, PluginChangeEvent } from './IPluginWatcher';
export type { IPluginOrchestrator } from './IPluginOrchestrator';
