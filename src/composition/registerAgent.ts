/**
 * Register agent services
 * Registers Copilot SDK client and agent-related services
 */

import { Container, Tokens } from './Container';
import { CopilotClient } from '../agent/infrastructure/CopilotClient';
import { ICopilotClient } from '../agent/domain/interfaces/ICopilotClient';
import { ILogger } from '../core/interfaces/ILogger';
import { ITracer } from '../core/interfaces/ITracer';
import { AppConfig } from '../core/config/AppConfig';

/**
 * Register agent slice dependencies
 */
export function registerAgent(config?: AppConfig): void {
  // Resolve dependencies
  const logger = Container.resolve<ILogger>(Tokens.ILogger);
  const tracer = Container.resolve<ITracer>(Tokens.ITracer);

  // Create and register CopilotClient
  const copilotClient = new CopilotClient(logger, tracer);
  Container.registerInstance<ICopilotClient>(Tokens.ICopilotClient, copilotClient);

  logger.debug('Agent services registered', {
    defaultModel: config?.agent?.model?.defaultModel ?? 'gpt-5',
    temperature: config?.agent?.model?.temperature ?? 0.7,
  });
}
