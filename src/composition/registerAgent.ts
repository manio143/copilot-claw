/**
 * Register agent services
 * Registers Copilot SDK client, agent session, and session manager
 */

import { Container, Tokens } from './Container.js';
import { CopilotClient } from '../agent/infrastructure/CopilotClient.js';
import { CopilotAuthService } from '../agent/infrastructure/CopilotAuthService.js';
import { AgentSessionManager } from '../agent/application/AgentSessionManager.js';
import { WorkspaceInstructionLoader } from '../agent/application/WorkspaceInstructionLoader.js';
import { ToolExecutor } from '../agent/application/ToolExecutor.js';
import { ICopilotClient } from '../agent/domain/interfaces/ICopilotClient.js';
import { ICopilotAuthService } from '../agent/domain/interfaces/ICopilotAuthService.js';
import { IAgentSessionManager } from '../agent/domain/interfaces/IAgentSessionManager.js';
import { IToolRegistry } from '../tools/domain/interfaces/IToolRegistry.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { ITracer } from '../core/interfaces/ITracer.js';
import { IEventBus } from '../core/interfaces/IEventBus.js';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths.js';
import { AppConfig } from '../core/config/AppConfig.js';
import { IPermissionGuard } from '../tools/builtin/IPermissionGuard.js';
import { IUserApprovalProvider } from '../tools/builtin/IUserApprovalProvider.js';

/**
 * Register agent slice dependencies
 */
export function registerAgent(config?: AppConfig): void {
  // Resolve dependencies
  const logger = Container.resolve<ILogger>(Tokens.ILogger);
  const tracer = Container.resolve<ITracer>(Tokens.ITracer);
  const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);

  // Create and register CopilotAuthService (singleton)
  const authService = new CopilotAuthService(logger);
  Container.registerInstance<ICopilotAuthService>(Tokens.ICopilotAuthService, authService);

  // Create and register CopilotClient with auth service (singleton)
  const copilotEventBus = Container.resolve<IEventBus>(Tokens.IEventBus);

  let permissionGuard: IPermissionGuard | undefined;
  try {
    permissionGuard = Container.resolve<IPermissionGuard>(Tokens.IPermissionGuard);
  } catch {
    logger.warn('PermissionGuard not registered; SDK permissions will be denied');
  }

  let approvalProvider: IUserApprovalProvider | undefined;
  try {
    approvalProvider = Container.resolve<IUserApprovalProvider>(Tokens.IUserApprovalProvider);
  } catch {
    logger.debug('Approval provider not registered; SDK approvals will be denied');
  }

  const copilotClient = new CopilotClient(
    logger,
    tracer,
    toolRegistry,
    permissionGuard,
    approvalProvider,
    authService,
    undefined,
    copilotEventBus
  );
  Container.registerInstance<ICopilotClient>(Tokens.ICopilotClient, copilotClient);

  // Register AgentSessionManager (singleton)
  // This orchestrates all Phase 1 components
  const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);

  const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
  const workspacePath = config?.agent?.workspacePath ?? platformPaths.getWorkspaceDir();
  const instructionFiles = config?.agent?.instructionFiles ?? ['SOUL.md', 'AGENTS.md', 'USER.md', 'TOOLS.md'];
  const skillDirectories = config?.agent?.skillDirectories ?? [];
  const excludedTools = config?.agent?.excludedTools ?? [];
  const mcpServers = config?.mcp?.servers;

  const workspaceInstructionLoader = new WorkspaceInstructionLoader(logger, tracer);
  Container.registerInstance(Tokens.IWorkspaceInstructionLoader, workspaceInstructionLoader);

  // Create ToolExecutor
  const toolExecutor = new ToolExecutor(
    toolRegistry,
    logger,
    tracer,
    eventBus
  );

  // Use existing copilotClient instance
  const agentSessionManager = new AgentSessionManager(
    copilotClient,
    toolRegistry,
    workspaceInstructionLoader,
    toolExecutor,
    logger,
    tracer,
    eventBus,
    workspacePath,
    instructionFiles,
    skillDirectories,
    excludedTools,
    mcpServers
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
