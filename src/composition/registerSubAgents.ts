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
import { SchedulerService } from '../scheduler/application/SchedulerService.js';
import { FileSchedulerStore } from '../scheduler/infrastructure/FileSchedulerStore.js';
import { registerSchedulerTools } from '../scheduler/tools/registerSchedulerTools.js';
import { ICopilotClient } from '../agent/domain/interfaces/ICopilotClient.js';
import { IWorkspaceInstructionLoader } from '../agent/domain/interfaces/IWorkspaceInstructionLoader.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { ITracer } from '../core/interfaces/ITracer.js';
import { IEventBus } from '../core/interfaces/IEventBus.js';
import { AppConfig } from '../core/config/AppConfig.js';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths.js';
import { IToolRegistry } from '../tools/domain/interfaces/IToolRegistry.js';
import { IAgentSessionManager } from '../agent/domain/interfaces/IAgentSessionManager.js';
import { ConfigLoader } from '../core/config/ConfigLoader.js';
import { MessageBroker } from '../communication/infrastructure/MessageBroker.js';
import { AgentStateManager } from '../communication/infrastructure/AgentStateManager.js';
import { SteeringManager } from '../communication/infrastructure/SteeringManager.js';
import { ProgressReporter } from '../communication/infrastructure/ProgressReporter.js';
import { SharedState } from '../communication/infrastructure/SharedState.js';
import { Coordination } from '../communication/infrastructure/Coordination.js';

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

  // 3. Register Communication layer (Phase 3B)
  const messageBroker = new MessageBroker(logger);
  Container.registerInstance(Tokens.IMessageBroker, messageBroker);

  const agentStateManager = new AgentStateManager(logger);
  Container.registerInstance(Tokens.AgentStateManager, agentStateManager);

  const steeringManager = new SteeringManager(logger);
  Container.registerInstance(Tokens.ISteeringManager, steeringManager);

  const progressReporter = new ProgressReporter(messageBroker, agentStateManager, logger);
  Container.registerInstance(Tokens.ProgressReporter, progressReporter);

  const sharedState = new SharedState();
  Container.registerInstance(Tokens.SharedState, sharedState);

  const coordination = new Coordination();
  Container.registerInstance(Tokens.Coordination, coordination);

  logger.debug('Communication layer registered (Phase 3B)');

  // Wire MessageBroker into parent session for event-driven wake-up.
  // Any message sent to 'main' (sub-agent completions, scheduled events, etc.)
  // will be injected into the parent agent session as a new turn.
  const sessionManager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);
  sessionManager.setMessageBroker(messageBroker);
  logger.debug('MessageBroker wired into parent session manager');

  // 4. Register SubAgentManager (singleton, with communication layer)
  const workspaceInstructionLoader = Container.resolve<IWorkspaceInstructionLoader>(Tokens.IWorkspaceInstructionLoader);
  const appConfig = Container.resolve<AppConfig>(Tokens.AppConfig);

  const workspaceRoot = appConfig.agent.workspacePath ?? platformPaths.getWorkspaceDir();
  const instructionFiles = appConfig.agent.instructionFiles;
  const skillDirectories = appConfig.agent.skillDirectories;
  const excludedTools = appConfig.agent.excludedTools;
  const mcpServers = appConfig.mcp?.servers;

  const subAgentManager = new SubAgentManager(
    copilotClient,
    tracer,
    eventBus,
    modelSelector,
    smartCompactionSession,
    workspaceInstructionLoader,
    workspaceRoot,
    instructionFiles,
    skillDirectories,
    excludedTools,
    mcpServers,
    messageBroker,
    agentStateManager
  );

  Container.registerInstance(Tokens.SubAgentManager, subAgentManager);
  logger.debug('SubAgentManager registered (with communication)');

  // 4. Register OpenClawStyleOrchestrator (singleton)
  const openClawStyleOrchestrator = new OpenClawStyleOrchestrator(subAgentManager, 'main');
  Container.registerInstance(Tokens.OpenClawStyleOrchestrator, openClawStyleOrchestrator);
  logger.debug('OpenClawStyleOrchestrator registered');

  // 5. Register ForkableSession (singleton)
  const forkableSession = new ForkableSession(
    subAgentManager,
    modelSelector,
    tracer,
    copilotClient,
    logger
  );
  Container.registerInstance(Tokens.ForkableSession, forkableSession);
  logger.debug('ForkableSession registered');

  // 5b. Wire parent messages provider (in-memory transcript, not SDK events)
  forkableSession.setParentMessagesProvider(() => {
    const transcript = sessionManager.getTranscript?.();
    if (!transcript) return [];
    return transcript.forContext();
  });

  // 6. Register sub-agent tools with Phase 0 tool system (with communication deps)
  const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
  try {
    await registerSubAgentTools(
      toolRegistry,
      openClawStyleOrchestrator,
      forkableSession,
      messageBroker,
      agentStateManager,
      () => sessionManager.getSessionId()
    );
    logger.debug('Sub-agent tools registered with tool system');
  } catch (err) {
    logger.error('Failed to register sub-agent tools', err as Error);
    throw err;
  }

  // 7. Register Scheduler (schedule_task + manage_schedule tools)
  try {
    const schedulerDataDir = platformPaths.getDataDir() + '/scheduler';
    const schedulerStore = new FileSchedulerStore(schedulerDataDir);
    await schedulerStore.load();

    const schedulerService = new SchedulerService(
      schedulerStore,
      openClawStyleOrchestrator,
      eventBus,
    );
    schedulerService.start();
    Container.registerInstance(Tokens.SchedulerService, schedulerService);

    await registerSchedulerTools(toolRegistry, schedulerService);
    logger.debug('Scheduler tools registered');
  } catch (err) {
    logger.error('Failed to register scheduler', err as Error);
    throw err;
  }

  logger.info('Sub-agent services registered successfully', {
    components: [
      'ModelSelector',
      'SmartCompactionSession',
      'MessageBroker',
      'AgentStateManager',
      'SteeringManager',
      'ProgressReporter',
      'SharedState',
      'Coordination',
      'SubAgentManager',
      'OpenClawStyleOrchestrator',
      'ForkableSession',
      'SubAgentTools',
      'SchedulerService',
    ],
  });
}
