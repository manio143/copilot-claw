/**
 * Register agent services
 * Registers Copilot SDK client and agent-related services
 */

import { Container, Tokens } from './Container';
import { CopilotClient } from '../agent/infrastructure/CopilotClient';
import { BasicAgentSession } from '../agent/infrastructure/BasicAgentSession';
import { ICopilotClient, SessionConfig } from '../agent/domain/interfaces/ICopilotClient';
import { IAgentSession } from '../agent/domain/interfaces/IAgentSession';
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

      super(client, log, trace, events, defaultConfig);
    }
  });

  logger.debug('Agent services registered', {
    defaultModel: config?.agent?.model?.defaultModel ?? 'gpt-5',
    temperature: config?.agent?.model?.temperature ?? 0.7,
    maxTokens: config?.agent?.model?.maxTokens ?? 4096,
  });
}
