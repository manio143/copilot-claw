/**
 * Plugin domain layer
 * 
 * Core business logic and domain models for the plugin system.
 */

// Entities
export { Plugin } from './entities/Plugin.js';
export { PluginManifest } from './entities/PluginManifest.js';
export type {
  PluginManifestData,
  PluginToolDefinition,
  MCPServerConfig,
  ConfigField,
} from './entities/PluginManifest.js';

// Value objects
export { PluginId } from './value-objects/PluginId.js';
export { PluginVersion } from './value-objects/PluginVersion.js';

// Events
export { PluginLoadedEvent } from './events/PluginLoadedEvent.js';
export type { PluginLoadedPayload } from './events/PluginLoadedEvent.js';

// Repositories (interfaces)
export type { IPluginRepository } from './repositories/IPluginRepository.js';

// Services (interfaces)
export type { IPluginWatcher, PluginChangeEvent } from './IPluginWatcher.js';
export type { IPluginOrchestrator } from './IPluginOrchestrator.js';
