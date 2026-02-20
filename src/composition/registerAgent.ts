/**
 * Register agent services
 * Registers Copilot SDK client, agent session, and session manager
 */

import { Container, Tokens } from './Container';
import { CopilotClient } from '../agent/infrastructure/CopilotClient';
import { BasicAgentSession } from '../agent/infrastructure/BasicAgentSession';
import { AgentSessionManager } from '../agent/application/AgentSessionManager';
import { SystemPromptBuilder } from '../agent/application/SystemPromptBuilder';
import { ToolExecutor } from '../agent/application/ToolExecutor';
import { ICopilotClient, SessionConfig } from '../agent/domain/interfaces/ICopilotClient';
import { IAgentSession } from '../agent/domain/interfaces/IAgentSession';
import { IAgentSessionManager } from '../agent/domain/interfaces/IAgentSessionManager';
import { IPluginOrchestrator } from '../plugins/domain/IPluginOrchestrator';
import { IMCPManager } from '../mcp/domain/IMCPManager';
import { IToolRegistry } from '../tools/domain/interfaces/IToolRegistry';
import { ILogger } from '../core/interfaces/ILogger';
import { ITracer } from '../core/interfaces/ITracer';
import { IEventBus } from '../core/interfaces/IEventBus';
import { AppConfig } from '../core/config/AppConfig';

/**
 * Register agent slice dependencies
 */
export function registerAgent(config?: AppConfig): void {
  // Resolve dependencies
  const logger = Container.resolve<ILogger>(Tokens.ILogger);
  const tracer = Container.resolve<ITracer>(Tokens.ITracer);

  // Create and register CopilotClient (singleton)
  const copilotClient = new CopilotClient(logger, tracer);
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
  const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
  const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);

  // Create SystemPromptBuilder
  const systemPromptBuilder = new SystemPromptBuilder(
    pluginOrchestrator,
    mcpManager,
    logger,
    tracer
  );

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
