/**
 * Plugin Slice Public API
 * 
 * This is the main entry point for the plugin system.
 * External consumers should import ONLY from this file, never from
 * internal domain/infrastructure/application modules directly.
 * 
 * @module plugins
 * 
 * @example
 * ```typescript
 * import { PluginOrchestrator, Plugin, IPluginRepository } from '@/plugins';
 * 
 * // Use orchestrator for high-level operations
 * const orchestrator = container.resolve<PluginOrchestrator>(Tokens.PluginOrchestrator);
 * await orchestrator.loadPlugin('/path/to/plugin');
 * 
 * // Work with plugin entities
 * const plugins = await orchestrator.listPlugins();
 * plugins.forEach(plugin => {
 *   console.log(`${plugin.name} v${plugin.version}`);
 * });
 * ```
 */

// ============================================================
// DOMAIN: Core Types and Interfaces
// ============================================================

/**
 * Plugin repository interface
 * 
 * Defines operations for plugin discovery, loading, and persistence.
 * Implementations can use filesystem, database, or remote sources.
 */
export type { IPluginRepository } from './domain/repositories/IPluginRepository';

/**
 * Plugin entity
 * 
 * Immutable aggregate root representing a loaded plugin with its
 * manifest, path, and tools.
 */
export { Plugin } from './domain/entities/Plugin';

/**
 * Plugin manifest (skill.json data)
 * 
 * Metadata and configuration for a plugin, including tools,
 * dependencies, and instructions.
 */
export { PluginManifest } from './domain/entities/PluginManifest';

/**
 * Plugin tool definitions from manifest
 */
export type {
  PluginToolDefinition,
  MCPServerConfig,
  ConfigField,
} from './domain/entities/PluginManifest';

/**
 * Plugin identifier value object
 */
export { PluginId } from './domain/value-objects/PluginId';

/**
 * Plugin version value object
 */
export { PluginVersion } from './domain/value-objects/PluginVersion';

// ============================================================
// APPLICATION: Commands and Queries
// ============================================================

/**
 * Command to load a plugin from a path
 */
export { LoadPluginCommand } from './application/commands/LoadPluginCommand';

/**
 * Handler for LoadPluginCommand
 * 
 * Note: Typically not imported directly - use PluginOrchestrator instead.
 */
export { LoadPluginHandler } from './application/commands/LoadPluginHandler';

/**
 * Query to list all loaded plugins
 */
export { ListPluginsQuery } from './application/queries/ListPluginsQuery';

/**
 * Handler for ListPluginsQuery
 * 
 * Note: Typically not imported directly - use PluginOrchestrator instead.
 */
export { ListPluginsHandler } from './application/queries/ListPluginsHandler';

/**
 * Plugin Orchestrator - Main entry point for plugin operations
 * 
 * High-level facade that coordinates commands and queries.
 * Use this for all plugin operations.
 * 
 * @example
 * ```typescript
 * const orchestrator = container.resolve<PluginOrchestrator>(Tokens.PluginOrchestrator);
 * 
 * // Load a plugin
 * const result = await orchestrator.loadPlugin('/plugins/weather');
 * 
 * // List all plugins
 * const plugins = await orchestrator.listPlugins();
 * 
 * // Find by ID
 * const plugin = await orchestrator.findPlugin('weather');
 * ```
 */
export { PluginOrchestrator } from './application/PluginOrchestrator';

// ============================================================
// EVENTS: Domain Events for Cross-Slice Communication
// ============================================================

/**
 * Event published when a plugin is loaded
 * 
 * Other slices can subscribe to this event to react to plugin loading.
 * Example: MCP slice starts servers when a plugin with MCP config loads.
 */
export { PluginLoadedEvent } from './domain/events/PluginLoadedEvent';

/**
 * Payload type for PluginLoadedEvent
 */
export type { PluginLoadedPayload } from './domain/events/PluginLoadedEvent';

// ============================================================
// INFRASTRUCTURE: Concrete Implementations
// ============================================================
// Note: Infrastructure is NOT exported - it's internal to the slice.
// The DI container wires up concrete implementations.
// External consumers should depend on interfaces (IPluginRepository), not implementations.

/**
 * Plugin validator (functional core)
 * 
 * Pure validation logic for plugin manifests.
 * Useful for pre-validation before loading.
 * 
 * @example
 * ```typescript
 * import { validateManifest } from '@/plugins';
 * 
 * const result = validateManifest(manifestData);
 * if (!result.valid) {
 *   console.error('Invalid manifest:', result.issues);
 * }
 * ```
 */
export { validateManifest, isValidSemver, isValidPluginType, isValidToolType } from './infrastructure/PluginValidator';

/**
 * Validation types
 */
export type { 
  ValidationResult as PluginValidationResult, 
  ValidationIssue 
} from './infrastructure/PluginValidator';

// ============================================================
// DOCUMENTATION
// ============================================================

/**
 * ## Architecture
 * 
 * The plugin slice follows Vertical Slice Architecture with:
 * - **Domain:** Core business logic (entities, value objects, interfaces)
 * - **Application:** Use cases (commands, queries, orchestrator)
 * - **Infrastructure:** Implementation details (filesystem, validation)
 * 
 * ## Dependency Flow
 * 
 * ```
 * External Code
 *      ↓
 * PluginOrchestrator (public API)
 *      ↓
 * Command/Query Handlers
 *      ↓
 * IPluginRepository (interface)
 *      ↓
 * FileSystemPluginRepository (injected by DI)
 * ```
 * 
 * ## Usage Patterns
 * 
 * ### Loading Plugins
 * 
 * ```typescript
 * import { PluginOrchestrator } from '@/plugins';
 * 
 * const result = await orchestrator.loadPlugin('/path/to/plugin');
 * 
 * result.match(
 *   (plugin) => console.log(`Loaded ${plugin.name}`),
 *   (error) => console.error(`Failed: ${error.message}`)
 * );
 * ```
 * 
 * ### Listing Plugins
 * 
 * ```typescript
 * const result = await orchestrator.listPlugins();
 * 
 * if (result.isSuccess()) {
 *   const plugins = result.getValue();
 *   plugins.forEach(plugin => {
 *     console.log(`${plugin.name} v${plugin.version} (${plugin.type})`);
 *   });
 * }
 * ```
 * 
 * ### Finding Plugins
 * 
 * ```typescript
 * const result = await orchestrator.findPlugin('weather');
 * 
 * if (result.isSuccess()) {
 *   const pluginOption = result.getValue();
 *   if (pluginOption.isSome()) {
 *     const plugin = pluginOption.unwrap();
 *     console.log(`Found: ${plugin.name}`);
 *   }
 * }
 * ```
 * 
 * ### Subscribing to Events
 * 
 * ```typescript
 * import { IEventBus } from '@/core';
 * import { PluginLoadedEvent } from '@/plugins';
 * 
 * eventBus.subscribe<PluginLoadedPayload>('plugin.loaded', async (event) => {
 *   console.log(`Plugin loaded: ${event.payload.name}`);
 *   // React to plugin loading (e.g., start MCP servers)
 * });
 * ```
 * 
 * ## Testing
 * 
 * The plugin slice provides clean interfaces for testing:
 * 
 * ```typescript
 * import { IPluginRepository } from '@/plugins';
 * 
 * // Mock the repository interface
 * const mockRepository: IPluginRepository = {
 *   loadByPath: jest.fn(),
 *   findById: jest.fn(),
 *   save: jest.fn(),
 *   getAll: jest.fn(),
 *   discoverAll: jest.fn(),
 * };
 * 
 * // Inject mock into handlers
 * const handler = new LoadPluginHandler(
 *   mockRepository,
 *   mockEventBus,
 *   mockLogger,
 *   mockTracer
 * );
 * ```
 */
