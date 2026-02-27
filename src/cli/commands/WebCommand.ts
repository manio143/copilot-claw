/**
 * Web Command - Start the web chat interface
 *
 * Bootstraps an agent session and launches the local web server
 * for browser-based chat.
 *
 * @module cli/commands/WebCommand
 */

import { Command as CommanderCommand } from 'commander';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';
import { spawn } from 'child_process';
import { BaseCommand } from './BaseCommand.js';
import { Result } from '../../core/types/Result.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { AppConfig } from '../../core/config/AppConfig.js';
import { Container, Tokens } from '../../composition/index.js';
import { IAgentSessionManager, AgentSessionConfig } from '../../agent/domain/interfaces/IAgentSessionManager.js';
import { IUserApprovalProvider } from '../../tools/builtin/IUserApprovalProvider.js';
import { WebApprovalProvider } from '../../web/WebApprovalProvider.js';
import { WebServer } from '../../web/WebServer.js';

/**
 * Options for web command
 */
export interface WebCommandOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  port?: number;
  open?: boolean;
  timeout?: number;
}

/**
 * Web Command - Starts the web chat UI
 *
 * @example
 * ```bash
 * openclaw-lite web
 * openclaw-lite web --port 8080 --open
 * openclaw-lite web --model gpt-5
 * ```
 */
export class WebCommand extends BaseCommand {
  readonly name = 'web';
  readonly description = 'Start the web chat interface';

  constructor(
    private readonly config: AppConfig,
    private readonly logger: ILogger
  ) {
    super();
  }

  configure(program: CommanderCommand): CommanderCommand {
    return program
      .option(
        '-m, --model <model>',
        `Model to use (available: ${this.config.agent.model.availableModels.join(', ')})`,
        this.config.agent.model.defaultModel
      )
      .option(
        '-t, --temperature <number>',
        'Sampling temperature (0.0-1.0)',
        String(this.config.agent.model.temperature)
      )
      .option(
        '--max-tokens <number>',
        'Maximum tokens in response',
        String(this.config.agent.model.maxTokens)
      )
      .option(
        '-p, --port <number>',
        'Port for the web server (default: 3210)',
        '3210'
      )
      .option(
        '--open',
        'Open the web chat in your default browser'
      )
      .option(
        '--timeout <number>',
        'Message timeout in milliseconds (default: 0 = no timeout).',
        '0'
      );
  }

  async execute(options: WebCommandOptions): Promise<Result<void, Error>> {
    try {
      this.logger.info('Starting web chat server', options as Record<string, unknown>);

      const model = options.model || this.config.agent.model.defaultModel;
      if (!this.config.agent.model.availableModels.includes(model)) {
        const error = new Error(
          `Invalid model: ${model}. Available models: ${this.config.agent.model.availableModels.join(', ')}`
        );
        this.logger.error('Invalid model specified', error);
        return Result.fail(error);
      }

      const temperature = options.temperature !== undefined
        ? parseFloat(String(options.temperature))
        : this.config.agent.model.temperature;

      if (isNaN(temperature) || temperature < 0 || temperature > 1) {
        const error = new Error('Temperature must be a number between 0.0 and 1.0');
        this.logger.error('Invalid temperature specified', error);
        return Result.fail(error);
      }

      const maxTokens = options.maxTokens !== undefined
        ? parseInt(String(options.maxTokens), 10)
        : this.config.agent.model.maxTokens;

      if (isNaN(maxTokens) || maxTokens <= 0) {
        const error = new Error('Max tokens must be a positive number');
        this.logger.error('Invalid max tokens specified', error);
        return Result.fail(error);
      }

      const port = options.port !== undefined
        ? parseInt(String(options.port), 10)
        : 3210;

      if (isNaN(port) || port <= 0 || port > 65535) {
        const error = new Error('Port must be a number between 1 and 65535');
        this.logger.error('Invalid port specified', error);
        return Result.fail(error);
      }

      const messageTimeout = options.timeout !== undefined
        ? parseInt(String(options.timeout), 10)
        : 0; // Default: no timeout

      if (isNaN(messageTimeout) || messageTimeout < 0) {
        const error = new Error('Timeout must be a non-negative number in milliseconds (0 = no timeout)');
        this.logger.error('Invalid timeout specified', error);
        return Result.fail(error);
      }

      const sessionConfig: AgentSessionConfig = {
        model,
        temperature,
        maxTokens,
        messageTimeout,
      };

      console.log('\n🌐 OpenClaw Lite - Web Chat\n');
      console.log(`Model: ${model}`);
      console.log(`Temperature: ${temperature}`);
      console.log(`Max Tokens: ${maxTokens}`);
      console.log(`Message Timeout: ${messageTimeout === 0 ? 'none' : `${messageTimeout}ms`}`);
      console.log(`Port: ${port}\n`);

      const sessionManager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);
      const approvalProvider = this.resolveApprovalProvider();

      console.log('Initializing agent session...');
      const initResult = await sessionManager.initialize(sessionConfig);
      if (initResult.isFailure()) {
        const error = initResult.getError();
        this.logger.error('Failed to initialize agent session', error);
        console.error(`\n❌ Failed to initialize session: ${error.message}\n`);
        return Result.fail(error);
      }

      const startResult = await sessionManager.start();
      if (startResult.isFailure()) {
        const error = startResult.getError();
        this.logger.error('Failed to start agent session', error);
        console.error(`\n❌ Failed to start session: ${error.message}\n`);
        return Result.fail(error);
      }

      const webServer = new WebServer(
        sessionManager,
        approvalProvider,
        this.logger,
        {
          host: '127.0.0.1',
          port,
          staticDir: this.resolveStaticDir(),
          model,
        }
      );

      const serverResult = await webServer.start();
      if (serverResult.isFailure()) {
        const error = serverResult.getError();
        this.logger.error('Failed to start web server', error);
        console.error(`\n❌ Failed to start web server: ${error.message}\n`);
        await sessionManager.stop();
        return Result.fail(error);
      }

      const url = `http://127.0.0.1:${port}`;
      console.log(`🌐 Web chat available at ${url}`);

      if (options.open) {
        this.openBrowser(url);
      }

      await this.waitForShutdown(webServer, sessionManager);

      return Result.ok(undefined);
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to start web chat server', err);
      return Result.fail(err);
    }
  }

  private resolveApprovalProvider(): WebApprovalProvider {
    try {
      const provider = Container.resolve<IUserApprovalProvider>(Tokens.IUserApprovalProvider);
      if (provider instanceof WebApprovalProvider) {
        return provider;
      }

      this.logger.warn('Approval provider is not WebApprovalProvider; replacing for web command');
    } catch {
      this.logger.warn('Approval provider not registered; creating WebApprovalProvider');
    }

    const approvalProvider = new WebApprovalProvider(this.logger);
    Container.registerInstance(Tokens.IUserApprovalProvider, approvalProvider);
    return approvalProvider;
  }

  private resolveStaticDir(): string {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
    const distStaticDir = path.resolve(repoRoot, 'dist', 'web', 'static');
    if (existsSync(distStaticDir)) {
      return distStaticDir;
    }

    return path.resolve(repoRoot, 'src', 'web', 'static');
  }

  private openBrowser(targetUrl: string): void {
    try {
      let command = 'xdg-open';
      let args = [targetUrl];

      if (process.platform === 'darwin') {
        command = 'open';
        args = [targetUrl];
      } else if (process.platform === 'win32') {
        command = 'cmd';
        args = ['/c', 'start', '', targetUrl];
      }

      const child = spawn(command, args, {
        stdio: 'ignore',
        detached: true,
      });
      child.unref();
    } catch (error) {
      this.logger.warn('Failed to open browser', {
        error: (error as Error).message,
      });
    }
  }

  private async waitForShutdown(
    webServer: WebServer,
    sessionManager: IAgentSessionManager
  ): Promise<void> {
    return new Promise((resolve) => {
      const shutdown = async (signal: string): Promise<void> => {
        console.log(`\n🛑 ${signal} received. Shutting down...`);
        await webServer.stop();
        await sessionManager.stop();
        console.log('✅ Web chat stopped.');
        resolve();
      };

      process.once('SIGINT', () => {
        void shutdown('SIGINT');
      });

      process.once('SIGTERM', () => {
        void shutdown('SIGTERM');
      });
    });
  }
}
