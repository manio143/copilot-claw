/**
 * Register tool slice dependencies in DI container
 *
 * All registrations use the factory pattern so dependencies are resolved lazily
 * at first use — no ordering constraints between registration calls.
 */

import { Container, Tokens } from './Container.js';
import { IToolRegistry } from '../tools/domain/interfaces/IToolRegistry.js';
import { InMemoryToolRegistry } from '../tools/infrastructure/InMemoryToolRegistry.js';
import { ToolInvoker } from '../tools/application/ToolExecutor.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { IEventBus } from '../core/interfaces/IEventBus.js';
import { ITracer } from '../core/interfaces/ITracer.js';
import { ExecTool } from '../tools/builtin/ExecTool.js';
import { PermissionGuard } from '../tools/builtin/CommandSafetyGuard.js';
import { LLMCommandEvaluator } from '../tools/builtin/LLMCommandEvaluator.js';
import { IUserApprovalProvider } from '../tools/builtin/IUserApprovalProvider.js';
import { ToolOutputFileManager } from '../tools/infrastructure/ToolOutputFileManager.js';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths.js';
import { ICopilotClient } from '../agent/domain/interfaces/ICopilotClient.js';
import { IPermissionGuard } from '../tools/builtin/IPermissionGuard.js';
import { AppConfig } from '../core/config/AppConfig.js';
import * as path from 'path';

/**
 * Register tool system component factories.
 * No dependencies are resolved here — all construction is deferred to first use.
 */
export function registerTools(): void {
  const workspaceRoot = process.cwd();

  // IToolRegistry — singleton-like: create once, reuse same instance via factory
  let toolRegistryInstance: InMemoryToolRegistry | undefined;
  Container.registerFactory<IToolRegistry>(Tokens.IToolRegistry, (c) => {
    if (!toolRegistryInstance) {
      const logger = c.resolve<ILogger>(Tokens.ILogger);
      const eventBus = c.resolve<IEventBus>(Tokens.IEventBus);
      toolRegistryInstance = new InMemoryToolRegistry(logger, eventBus);
    }
    return toolRegistryInstance;
  });

  // ToolInvoker — singleton-like: create once, reuse same instance via factory
  let toolInvokerInstance: ToolInvoker | undefined;
  Container.registerFactory<ToolInvoker>(Tokens.ToolInvoker, (c) => {
    if (!toolInvokerInstance) {
      const logger = c.resolve<ILogger>(Tokens.ILogger);
      const tracer = c.resolve<ITracer>(Tokens.ITracer);
      const registry = c.resolve<IToolRegistry>(Tokens.IToolRegistry);
      let outputFileManager: ToolOutputFileManager | undefined;
      try {
        const platformPaths = c.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
        const outputDir = path.join(platformPaths.getDataDir(), 'tool-outputs');
        outputFileManager = new ToolOutputFileManager(outputDir, logger);
        outputFileManager.cleanupStale();
      } catch {
        logger.debug('ToolOutputFileManager not initialized — IPlatformPaths unavailable');
      }
      toolInvokerInstance = new ToolInvoker(registry, logger, tracer, outputFileManager);
    }
    return toolInvokerInstance;
  });

  // IPermissionGuard — depends on ICopilotClient which is registered later by registerAgent
  Container.registerFactory<IPermissionGuard>(Tokens.IPermissionGuard, (c) => {
    const logger = c.resolve<ILogger>(Tokens.ILogger);
    let llmEvaluator: LLMCommandEvaluator | undefined;
    try {
      const copilotClient = c.resolve<ICopilotClient>(Tokens.ICopilotClient);
      llmEvaluator = new LLMCommandEvaluator(copilotClient, logger);
    } catch {
      logger.debug('LLM command evaluator not available — CopilotClient not registered');
    }
    let allowedMcpServers: string[] = [];
    try {
      const appConfig = c.resolve<AppConfig>(Tokens.AppConfig);
      allowedMcpServers = Object.keys(appConfig.mcp?.servers ?? {});
    } catch {
      // Config not available, leave empty
    }
    return new PermissionGuard(
      logger,
      llmEvaluator,
      { workingDirectory: workspaceRoot, workspacePath: workspaceRoot },
      allowedMcpServers,
      llmEvaluator, // also used as ILLMPermissionEvaluator for full SDK requests
    );
  });
}

/**
 * Wire built-in tools into the registry.
 * Must be called after all slice factories are registered (i.e. after registerAgent)
 * so that IPermissionGuard and IUserApprovalProvider are available.
 */
export async function initializeTools(): Promise<void> {
  const workspaceRoot = process.cwd();
  const logger = Container.resolve<ILogger>(Tokens.ILogger);
  const registry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);

  let permissionGuard: IPermissionGuard | undefined;
  try {
    permissionGuard = Container.resolve<IPermissionGuard>(Tokens.IPermissionGuard);
  } catch {
    logger.debug('IPermissionGuard not available for ExecTool');
  }

  let approvalProvider: IUserApprovalProvider | undefined;
  try {
    approvalProvider = Container.resolve<IUserApprovalProvider>(Tokens.IUserApprovalProvider);
  } catch {
    // Not registered — exec will return approval-required status instead
  }

  const execTool = new ExecTool(workspaceRoot, permissionGuard, approvalProvider);
  const result = await registry.register(execTool);
  if (result.isFailure()) {
    logger.warn('Failed to register exec tool');
  } else {
    logger.debug('Built-in tools registered: exec');
  }
}
