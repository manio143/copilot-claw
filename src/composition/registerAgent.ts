/**
 * Register agent services
 * Registers Copilot SDK client, agent session, and session manager
 */

import { Container, Tokens } from './Container.js';
import { CopilotClient } from '../agent/infrastructure/CopilotClient.js';
import { BasicAgentSession } from '../agent/infrastructure/BasicAgentSession.js';
import { AgentSessionManager } from '../agent/application/AgentSessionManager.js';
import { SystemPromptBuilder } from '../agent/application/SystemPromptBuilder.js';
import { ToolExecutor } from '../agent/application/ToolExecutor.js';
import { ICopilotClient, SessionConfig } from '../agent/domain/interfaces/ICopilotClient.js';
import { IAgentSession } from '../agent/domain/interfaces/IAgentSession.js';
import { IAgentSessionManager } from '../agent/domain/interfaces/IAgentSessionManager.js';
import { IPluginOrchestrator } from '../plugins/domain/IPluginOrchestrator.js';
import { IMCPManager } from '../mcp/domain/IMCPManager.js';
import { IToolRegistry } from '../tools/domain/interfaces/IToolRegistry.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { ITracer } from '../core/interfaces/ITracer.js';
import { IEventBus } from '../core/interfaces/IEventBus.js';
import { AppConfig } from '../core/config/AppConfig.js';

/**
 * Register agent slice dependencies
 */
export function registerAgent(config?: AppConfig): void {
  // Resolve dependencies
  const logger = Container.resolve<ILogger>(Tokens.ILogger);
  const tracer = Container.resolve<ITracer>(Tokens.ITracer);
  const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);

  // Create and register CopilotClient (singleton)
  const copilotClient = new CopilotClient(logger, tracer, toolRegistry);
  Container.registerInstance<ICopilotClient>(Tokens.ICopilotClient, copilotClient);

  // Register IAgentSession as transient (new instance per request)
  // This allows multiple concurrent sessions
  Container.register<IAgentSession>(Tokens.IAgentSession, class extends BasicAgentSession {
    constructor() {
      // Default session configuration from app config
      const defaultConfig: SessionConfig = {
        model: config?.agent?.model?.defaultModel ?? 'gpt-5',
        temperature: config?.agent?.model?.temperature ?? 0.7,
        maxTokens: config?.agent?.model?.maxTokens ?? 4096,
      };

      // Resolve dependencies from container
      const client = Container.resolve<ICopilotClient>(Tokens.ICopilotClient);
      const log = Container.resolve<ILogger>(Tokens.ILogger);
      const trace = Container.resolve<ITracer>(Tokens.ITracer);
      const events = Container.resolve<IEventBus>(Tokens.IEventBus);
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);

      super(client, log, trace, events, defaultConfig, toolRegistry);
    }
  });

  // Register AgentSessionManager (singleton)
  // This orchestrates all Phase 1 components
  const pluginOrchestrator = Container.resolve<IPluginOrchestrator>(
    Tokens.IPluginOrchestrator
  );
  const mcpManager = Container.resolve<IMCPManager>(Tokens.IMCPManager);
  const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);

  // Create SystemPromptBuilder
  const systemPromptBuilder = new SystemPromptBuilder(
    pluginOrchestrator,
    mcpManager,
    toolRegistry,
    logger,
    tracer
  );
  Container.registerInstance(Tokens.ISystemPromptBuilder, systemPromptBuilder);

  // Create ToolExecutor
  const toolExecutor = new ToolExecutor(
    toolRegistry,
    logger,
    tracer,
    eventBus
  );

  const agentSessionManager = new AgentSessionManager(
    pluginOrchestrator,
    mcpManager,
    toolRegistry,
    systemPromptBuilder,
    toolExecutor,
    logger,
    tracer,
    eventBus
  );

  Container.registerInstance<IAgentSessionManager>(
    Tokens.IAgentSessionManager,
    agentSessionManager
  );

  logger.debug('Agent services registered', {
    defaultModel: config?.agent?.model?.defaultModel ?? 'gpt-5',
    temperature: config?.agent?.model?.temperature ?? 0.7,
    maxTokens: config?.agent?.model?.maxTokens ?? 4096,
    sessionManagerRegistered: true,
  });
}
