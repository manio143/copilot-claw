/**
 * Register sub-agent services
 * Registers ModelSelector, SmartCompactionSession, SubAgentManager, 
 * OpenClawStyleOrchestrator, and ForkableSession
 * 
 * PBI-2.6.1: Integration & Orchestration
 */

import { Container, Tokens } from './Container.js';
import { ModelSelector } from '../agent/model-selection/ModelSelector.js';
import { SmartCompactionSession } from '../agent/context/SmartCompactionSession.js';
import { SubAgentManager } from '../agent/sub-agents/SubAgentManager.js';
import { OpenClawStyleOrchestrator } from '../agent/sub-agents/OpenClawStyleOrchestrator.js';
import { ForkableSession } from '../agent/sub-agents/ForkableSession.js';
import { ICopilotClient } from '../agent/domain/interfaces/ICopilotClient.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { ITracer } from '../core/interfaces/ITracer.js';
import { IEventBus } from '../core/interfaces/IEventBus.js';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths.js';
import { ConfigLoader } from '../core/config/ConfigLoader.js';

/**
 * Register sub-agent slice dependencies
 * 
 * Component hierarchy:
 * - ModelSelector (standalone)
 * - SmartCompactionSession (depends on: ICopilotClient, ITracer, IEventBus, ModelSelector)
 * - SubAgentManager (depends on: ICopilotClient, ITracer, IEventBus, ModelSelector, SmartCompactionSession)
 * - OpenClawStyleOrchestrator (depends on: SubAgentManager)
 * - ForkableSession (depends on: SubAgentManager, ModelSelector, ITracer)
 */
export function registerSubAgents(): void {
  const logger = Container.resolve<ILogger>(Tokens.ILogger);
  const tracer = Container.resolve<ITracer>(Tokens.ITracer);
  const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);
  const copilotClient = Container.resolve<ICopilotClient>(Tokens.ICopilotClient);
  const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);

  logger.debug('Registering sub-agent services...');

  // 1. Register ModelSelector (singleton)
  // Create ConfigLoader for ModelSelector
  const configLoader = new ConfigLoader(platformPaths);
  const modelSelector = new ModelSelector(configLoader);
  Container.registerInstance(Tokens.ModelSelector, modelSelector);
  logger.debug('ModelSelector registered');

  // 2. Register SmartCompactionSession (singleton)
  const smartCompactionSession = new SmartCompactionSession(
    copilotClient,
    tracer,
    eventBus,
    modelSelector
  );
  Container.registerInstance(Tokens.SmartCompactionSession, smartCompactionSession);
  logger.debug('SmartCompactionSession registered');

  // 3. Register SubAgentManager (singleton)
  const subAgentManager = new SubAgentManager(
    copilotClient,
    tracer,
    eventBus,
    modelSelector,
    smartCompactionSession
  );
  Container.registerInstance(Tokens.SubAgentManager, subAgentManager);
  logger.debug('SubAgentManager registered');

  // 4. Register OpenClawStyleOrchestrator (singleton)
  const openClawStyleOrchestrator = new OpenClawStyleOrchestrator(subAgentManager);
  Container.registerInstance(Tokens.OpenClawStyleOrchestrator, openClawStyleOrchestrator);
  logger.debug('OpenClawStyleOrchestrator registered');

  // 5. Register ForkableSession (singleton)
  const forkableSession = new ForkableSession(
    subAgentManager,
    modelSelector,
    tracer
  );
  Container.registerInstance(Tokens.ForkableSession, forkableSession);
  logger.debug('ForkableSession registered');

  logger.info('Sub-agent services registered successfully', {
    components: [
      'ModelSelector',
      'SmartCompactionSession',
      'SubAgentManager',
      'OpenClawStyleOrchestrator',
      'ForkableSession',
    ],
  });
}
