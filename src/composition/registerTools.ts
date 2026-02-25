/**
 * Register tool slice dependencies in DI container
 * 
 * Wires up tool system components following the Dependency Inversion Principle.
 * Components are registered as instances to maintain state (registry).
 */

import { Container, Tokens } from './Container.js';
import { IToolRegistry } from '../tools/domain/interfaces/IToolRegistry.js';
import { InMemoryToolRegistry } from '../tools/infrastructure/InMemoryToolRegistry.js';
import { ToolInvoker } from '../tools/application/ToolExecutor.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { IEventBus } from '../core/interfaces/IEventBus.js';
import { ITracer } from '../core/interfaces/ITracer.js';
import { ReadFileTool } from '../tools/builtin/ReadFileTool.js';
import { ListFilesTool } from '../tools/builtin/ListFilesTool.js';
import { ExecTool } from '../tools/builtin/ExecTool.js';
import { CommandSafetyGuard } from '../tools/builtin/CommandSafetyGuard.js';
import { LLMCommandEvaluator } from '../tools/builtin/LLMCommandEvaluator.js';
import { IUserApprovalProvider } from '../tools/builtin/IUserApprovalProvider.js';
import { ToolOutputFileManager } from '../tools/infrastructure/ToolOutputFileManager.js';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths.js';
import { ICopilotClient } from '../agent/domain/interfaces/ICopilotClient.js';
import * as path from 'path';

/**
 * Register tool system components
 * 
 * @example
 * ```typescript
 * registerTools();
 * 
 * // Resolve components
 * const registry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
 * const invoker = Container.resolve<ToolInvoker>(Tokens.ToolInvoker);
 * ```
 */
export function registerTools(): void {
  // Resolve dependencies
  const logger = Container.resolve<ILogger>(Tokens.ILogger);
  const tracer = Container.resolve<ITracer>(Tokens.ITracer);
  const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);

  // Register tool registry (singleton instance)
  Container.registerInstance<IToolRegistry>(
    Tokens.IToolRegistry,
    new InMemoryToolRegistry(logger, eventBus)
  );

  // Resolve registry for invoker
  const registry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);

  // Set up tool output file manager
  let outputFileManager: ToolOutputFileManager | undefined;
  try {
    const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
    const outputDir = path.join(platformPaths.getDataDir(), 'tool-outputs');
    outputFileManager = new ToolOutputFileManager(outputDir, logger);
    outputFileManager.cleanupStale(); // Clean old files on startup
  } catch {
    // IPlatformPaths may not be registered yet
    logger.debug('ToolOutputFileManager not initialized — IPlatformPaths unavailable');
  }

  // Register tool invoker (with optional output file manager)
  Container.registerInstance<ToolInvoker>(
    Tokens.ToolInvoker,
    new ToolInvoker(registry, logger, tracer, outputFileManager)
  );

  // Register built-in tools (read_file, list_files, exec)
  const workspaceRoot = process.cwd();
  const readFileTool = new ReadFileTool(workspaceRoot);
  const listFilesTool = new ListFilesTool(workspaceRoot);
  // Set up LLM command evaluator (optional — needs CopilotClient)
  let llmEvaluator: LLMCommandEvaluator | undefined;
  try {
    const copilotClient = Container.resolve<ICopilotClient>(Tokens.ICopilotClient);
    llmEvaluator = new LLMCommandEvaluator(copilotClient, logger);
  } catch {
    logger.debug('LLM command evaluator not available — CopilotClient not registered');
  }

  const safetyGuard = new CommandSafetyGuard(logger, llmEvaluator);

  // Try to resolve approval provider (registered by CLI layer)
  let approvalProvider: IUserApprovalProvider | undefined;
  try {
    approvalProvider = Container.resolve<IUserApprovalProvider>(Tokens.IUserApprovalProvider);
  } catch {
    // Not registered — exec will return approval-required status instead
  }

  const execTool = new ExecTool(workspaceRoot, safetyGuard, approvalProvider);

  void registry.register(readFileTool).then(r => {
    if (r.isFailure()) logger.warn('Failed to register read_file tool');
  });
  void registry.register(listFilesTool).then(r => {
    if (r.isFailure()) logger.warn('Failed to register list_files tool');
  });
  void registry.register(execTool).then(r => {
    if (r.isFailure()) logger.warn('Failed to register exec tool');
  });

  logger.debug('Built-in tools registered: read_file, list_files, exec');
}
