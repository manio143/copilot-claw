/**
 * Plugins slice - Plugin discovery, loading, and lifecycle management.
 * Public API for plugin operations.
 */

// Domain entities and value objects
export { Plugin } from './domain/entities/Plugin';
export { PluginManifest } from './domain/entities/PluginManifest';
export type {
  PluginManifestData,
  PluginToolDefinition,
  MCPServerConfig,
  ConfigField,
} from './domain/entities/PluginManifest';
export { PluginId } from './domain/value-objects/PluginId';
export { PluginVersion } from './domain/value-objects/PluginVersion';

// Domain events
export { PluginLoadedEvent } from './domain/events/PluginLoadedEvent';
export type { PluginLoadedPayload } from './domain/events/PluginLoadedEvent';

// Domain repositories (interfaces)
export type { IPluginRepository } from './domain/repositories/IPluginRepository';

// Infrastructure implementations (for DI registration)
export { FileSystemPluginRepository } from './infrastructure/FileSystemPluginRepository';
