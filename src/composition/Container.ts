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

  // Agent slice
  ICopilotClient: Symbol.for('ICopilotClient'),
  ICopilotAuthService: Symbol.for('ICopilotAuthService'),
  IAgentSession: Symbol.for('IAgentSession'),
  IAgentSessionManager: Symbol.for('IAgentSessionManager'),
  IWorkspaceInstructionLoader: Symbol.for('IWorkspaceInstructionLoader'),
  AgentOrchestrator: Symbol.for('AgentOrchestrator'),

  // Tools slice
  ToolInvoker: Symbol.for('ToolInvoker'),
  IUserApprovalProvider: Symbol.for('IUserApprovalProvider'),
  IPermissionGuard: Symbol.for('IPermissionGuard'),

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
  SchedulerService: Symbol.for('SchedulerService'),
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
   * Register a factory (called lazily at first resolution)
   */
  static registerFactory<T>(token: InjectionToken<T>, factory: (c: DependencyContainer) => T): void {
    this.instance.register(token, { useFactory: factory });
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
