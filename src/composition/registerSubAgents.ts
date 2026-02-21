/**
 * Register sub-agent services
 * Registers ModelSelector, SmartCompactionSession, SubAgentManager, 
 * OpenClawStyleOrchestrator, ForkableSession, and sub-agent tools
 * 
 * PBI-2.6.1: Integration & Orchestration
 * Phase 2 Remediation: Tool Registration (Priority 1)
 */

import { Container, Tokens } from './Container.js';
import { ModelSelector } from '../agent/model-selection/ModelSelector.js';
import { SmartCompactionSession } from '../agent/context/SmartCompactionSession.js';
import { SubAgentManager } from '../agent/sub-agents/SubAgentManager.js';
import { OpenClawStyleOrchestrator } from '../agent/sub-agents/OpenClawStyleOrchestrator.js';
import { ForkableSession } from '../agent/sub-agents/ForkableSession.js';
import { registerSubAgentTools } from '../agent/sub-agents/tools.js';
import { ICopilotClient } from '../agent/domain/interfaces/ICopilotClient.js';
import { ISystemPromptBuilder } from '../agent/domain/interfaces/ISystemPromptBuilder.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { ITracer } from '../core/interfaces/ITracer.js';
import { IEventBus } from '../core/interfaces/IEventBus.js';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths.js';
import { IToolRegistry } from '../tools/domain/interfaces/IToolRegistry.js';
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
 * - Sub-agent tools registration (Phase 2 remediation)
 */
export async function registerSubAgents(): Promise<void> {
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
  const systemPromptBuilder = Container.resolve<ISystemPromptBuilder>(Tokens.ISystemPromptBuilder);
  const subAgentManager = new SubAgentManager(
    copilotClient,
    tracer,
    eventBus,
    modelSelector,
    smartCompactionSession,
    systemPromptBuilder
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

  // 6. Register sub-agent tools with Phase 0 tool system
  const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
  try {
    await registerSubAgentTools(toolRegistry, openClawStyleOrchestrator, forkableSession);
    logger.debug('Sub-agent tools registered with tool system');
  } catch (err) {
    logger.error('Failed to register sub-agent tools', err as Error);
    throw err;
  }

  logger.info('Sub-agent services registered successfully', {
    components: [
      'ModelSelector',
      'SmartCompactionSession',
      'SubAgentManager',
      'OpenClawStyleOrchestrator',
      'ForkableSession',
      'SubAgentTools',
    ],
  });
}
