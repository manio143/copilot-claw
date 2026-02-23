/**
 * Dependency Injection Container
 * Wrapper around tsyringe with typed tokens
 */

import 'reflect-metadata';
import { container, InjectionToken, DependencyContainer } from 'tsyringe';

/**
 * Typed tokens for all services
 * Using Symbol.for() ensures uniqueness across modules
 */
export const Tokens = {
  // Core services
  ILogger: Symbol.for('ILogger'),
  ITracer: Symbol.for('ITracer'),
  SessionDirectory: Symbol.for('SessionDirectory'),
  SessionMetadata: Symbol.for('SessionMetadata'),
  IEventBus: Symbol.for('IEventBus'),
  IPlatformPaths: Symbol.for('IPlatformPaths'),
  IPlatform: Symbol.for('IPlatform'),
  IProcessManager: Symbol.for('IProcessManager'),
  ICopilotCLI: Symbol.for('ICopilotCLI'),
  IToolRegistry: Symbol.for('IToolRegistry'),

  // Configuration
  AppConfig: Symbol.for('AppConfig'),

  // Plugins slice
  IPluginRepository: Symbol.for('IPluginRepository'),
  IPluginDiscoveryService: Symbol.for('IPluginDiscoveryService'),
  IPluginManifestValidator: Symbol.for('IPluginManifestValidator'),
  ISkillMdParser: Symbol.for('ISkillMdParser'),
  IPluginConflictDetector: Symbol.for('IPluginConflictDetector'),
  IPluginOrchestrator: Symbol.for('IPluginOrchestrator'),
  PluginOrchestrator: Symbol.for('PluginOrchestrator'),

  // Agent slice
  ICopilotClient: Symbol.for('ICopilotClient'),
  ICopilotAuthService: Symbol.for('ICopilotAuthService'),
  IAgentSession: Symbol.for('IAgentSession'),
  IAgentSessionManager: Symbol.for('IAgentSessionManager'),
  ISystemPromptBuilder: Symbol.for('ISystemPromptBuilder'),
  AgentOrchestrator: Symbol.for('AgentOrchestrator'),

  // Tools slice
  ToolInvoker: Symbol.for('ToolInvoker'),
  IUserApprovalProvider: Symbol.for('IUserApprovalProvider'),

  // Plugin handlers
  LoadPluginHandler: Symbol.for('LoadPluginHandler'),
  ListPluginsHandler: Symbol.for('ListPluginsHandler'),

  // MCP slice
  IMCPManager: Symbol.for('IMCPManager'),
  IMCPToolRegistry: Symbol.for('IMCPToolRegistry'),

  // Sub-agents (Phase 2)
  ModelSelector: Symbol.for('ModelSelector'),
  SmartCompactionSession: Symbol.for('SmartCompactionSession'),
  SubAgentManager: Symbol.for('SubAgentManager'),
  OpenClawStyleOrchestrator: Symbol.for('OpenClawStyleOrchestrator'),
  ForkableSession: Symbol.for('ForkableSession'),

  // Communication (Phase 3B)
  IMessageBroker: Symbol.for('IMessageBroker'),
  ISteeringManager: Symbol.for('ISteeringManager'),
  AgentStateManager: Symbol.for('AgentStateManager'),
  ProgressReporter: Symbol.for('ProgressReporter'),
  SharedState: Symbol.for('SharedState'),
  Coordination: Symbol.for('Coordination'),
} as const;

/**
 * DI Container wrapper
 * Provides type-safe registration and resolution methods
 */
export class Container {
  private static instance: DependencyContainer = container;

  /**
   * Register a transient service (new instance per resolution)
   */
  static register<T>(
    token: InjectionToken<T>,
    provider: new (...args: unknown[]) => T
  ): void {
    this.instance.register(token, { useClass: provider });
  }

  /**
   * Register a singleton service (same instance per resolution)
   */
  static registerSingleton<T>(
    token: InjectionToken<T>,
    provider: new (...args: unknown[]) => T
  ): void {
    this.instance.registerSingleton(token, provider);
  }

  /**
   * Register a pre-created instance
   */
  static registerInstance<T>(token: InjectionToken<T>, instance: T): void {
    this.instance.registerInstance(token, instance);
  }

  /**
   * Resolve a service from the container
   */
  static resolve<T>(token: InjectionToken<T>): T {
    return this.instance.resolve(token);
  }

  /**
   * Reset the container (useful for testing)
   */
  static reset(): void {
    this.instance.clearInstances();
    this.instance.reset();
  }

  /**
   * Get the underlying tsyringe container (for advanced usage)
   */
  static getInstance(): DependencyContainer {
    return this.instance;
  }
}
