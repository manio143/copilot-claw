/**
 * Start Command - Start an interactive agent session
 * 
 * Initiates a new agent session with optional model configuration.
 * Creates an interactive REPL for conversing with the agent.
 * 
 * @module cli/commands/StartCommand
 */

import { Command as CommanderCommand } from 'commander';
import * as readline from 'readline';
import * as path from 'path';
import { readFileSync } from 'fs';
import { BaseCommand } from './BaseCommand.js';
import { Result } from '../../core/types/Result.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { AppConfig } from '../../core/config/AppConfig.js';
import { Container, Tokens } from '../../composition/index.js';
import { IAgentSessionManager, AgentSessionConfig } from '../../agent/domain/interfaces/IAgentSessionManager.js';
import { IPlatformPaths } from '../../core/interfaces/IPlatformPaths.js';
import { ReplHistory } from '../ReplHistory.js';

/**
 * Options for start command
 */
export interface StartCommandOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  timeout?: number;
  batch?: boolean;
  nonInteractive?: boolean;
  file?: string;
}

/**
 * Start Command - Initiates an interactive agent session
 * 
 * @example
 * ```bash
 * openclaw-lite start
 * openclaw-lite start --model claude-sonnet-4
 * openclaw-lite start --model gpt-5 --temperature 0.8
 * ```
 */
export class StartCommand extends BaseCommand {
  readonly name = 'start';
  readonly description = 'Start an interactive agent session';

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
        '--timeout <number>',
        'Message timeout in milliseconds (default: 0 = no timeout).',
        '0'
      )
      .option(
        '--batch',
        'Batch mode: read messages from stdin, no interactive prompt (for automation/testing)'
      )
      .option(
        '--non-interactive',
        'Alias for --batch'
      )
      .option(
        '-f, --file <path>',
        'Read a prompt from a file and send as a single message (then exit)'
      );
  }

  async execute(options: StartCommandOptions): Promise<Result<void, Error>> {
    try {
      this.logger.info('Starting agent session', options as Record<string, unknown>);

      // Validate model
      const model = options.model || this.config.agent.model.defaultModel;
      if (!this.config.agent.model.availableModels.includes(model)) {
        const error = new Error(
          `Invalid model: ${model}. Available models: ${this.config.agent.model.availableModels.join(', ')}`
        );
        this.logger.error('Invalid model specified', error);
        return Result.fail(error);
      }

      // Validate temperature
      const temperature = options.temperature !== undefined
        ? parseFloat(String(options.temperature))
        : this.config.agent.model.temperature;
      
      if (isNaN(temperature) || temperature < 0 || temperature > 1) {
        const error = new Error('Temperature must be a number between 0.0 and 1.0');
        this.logger.error('Invalid temperature specified', error);
        return Result.fail(error);
      }

      // Validate maxTokens
      const maxTokens = options.maxTokens !== undefined
        ? parseInt(String(options.maxTokens), 10)
        : this.config.agent.model.maxTokens;
      
      if (isNaN(maxTokens) || maxTokens <= 0) {
        const error = new Error('Max tokens must be a positive number');
        this.logger.error('Invalid max tokens specified', error);
        return Result.fail(error);
      }

      // Validate timeout
      const messageTimeout = options.timeout !== undefined
        ? parseInt(String(options.timeout), 10)
        : 0; // Default: no timeout
      
      if (isNaN(messageTimeout) || messageTimeout < 0) {
        const error = new Error('Timeout must be a non-negative number in milliseconds (0 = no timeout)');
        this.logger.error('Invalid timeout specified', error);
        return Result.fail(error);
      }

      // Create session configuration
      const sessionConfig: AgentSessionConfig = {
        model,
        temperature,
        maxTokens,
        messageTimeout,
      };

      console.log('\n🤖 OpenClaw Lite - Interactive Agent Session\n');
      console.log(`Model: ${model}`);
      console.log(`Temperature: ${temperature}`);
      console.log(`Max Tokens: ${maxTokens}`);
      console.log(`Message Timeout: ${messageTimeout === 0 ? 'none' : `${messageTimeout}ms`}\n`);

      // Resolve agent session manager from container
      const sessionManager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);

      // Initialize the session with all Phase 1 components
      console.log('Initializing agent session...');
      const initResult = await sessionManager.initialize(sessionConfig);
      if (initResult.isFailure()) {
        const error = initResult.getError();
        this.logger.error('Failed to initialize agent session', error);
        console.error(`\n❌ Failed to initialize session: ${error.message}\n`);
        return Result.fail(error);
      }

      // Start the session
      const startResult = await sessionManager.start();
      if (startResult.isFailure()) {
        const error = startResult.getError();
        this.logger.error('Failed to start agent session', error);
        console.error(`\n❌ Failed to start session: ${error.message}\n`);
        return Result.fail(error);
      }

      console.log('Session started successfully. Type your messages below.');
      console.log('Commands: "exit" to quit\n');

      // Check for file mode: read prompt from file as single message
      if (options.file) {
        this.logger.info('File mode: reading prompt from file', { file: options.file });
        try {
          const prompt = readFileSync(options.file, 'utf-8').trim();
          console.log(`\n> [Prompt from ${options.file}] (${prompt.length} chars)\n`);
          const result = await sessionManager.sendMessage(prompt);
          if (result.isSuccess()) {
            console.log(`🤖 ${result.getValue()}`);
          } else {
            console.error(`❌ ${result.getError().message}`);
          }
        } catch (err) {
          console.error(`❌ Failed to read file: ${(err as Error).message}`);
        }
        await sessionManager.stop();
        return Result.ok(undefined);
      }

      // Check for batch/non-interactive mode
      const batchMode = options.batch || options.nonInteractive;

      // If batch mode is explicitly requested, use batch processing
      if (batchMode) {
        this.logger.info('Batch mode enabled');
        await this.startBatchMode(sessionManager);
        await sessionManager.stop();
        return Result.ok(undefined);
      }

      // Check if running in a TTY (interactive terminal)
      // Skip REPL if not interactive (e.g., in tests or piped input)
      if (!process.stdin.isTTY) {
        this.logger.info('Non-interactive mode detected (no TTY), using batch mode');
        await this.startBatchMode(sessionManager);
        await sessionManager.stop();
        return Result.ok(undefined);
      }

      // Start interactive REPL
      await this.startRepl(sessionManager);

      return Result.ok(undefined);
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to start agent session', err);
      return Result.fail(err);
    }
  }

  /**
   * Start batch mode: read messages from stdin, process, and output to stdout
   * Used for automation, testing, and non-interactive scenarios
   */
  private async startBatchMode(sessionManager: IAgentSessionManager): Promise<void> {
    return new Promise((resolve) => {
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
        terminal: false, // Disable terminal features for batch processing
      });

      const messages: string[] = [];

      // Collect all input lines
      rl.on('line', (line: string) => {
        const trimmed = line.trim();
        if (trimmed) {
          messages.push(trimmed);
        }
      });

      // Process messages when input ends
      rl.on('close', async () => {
        this.logger.info(`Batch mode: processing ${messages.length} message(s)`);

        for (const message of messages) {
          try {
            console.log(`\n> ${message}`);
            
            const result = await sessionManager.sendMessage(message);

            if (result.isSuccess()) {
              const response = result.getValue();
              console.log(`🤖 ${response}`);
            } else {
              const error = result.getError();
              console.error(`❌ Error: ${error.message}`);
              this.logger.error('Failed to send message in batch mode', error);
            }
          } catch (error) {
            const err = error as Error;
            console.error(`❌ Unexpected error: ${err.message}`);
            this.logger.error('Unexpected error in batch mode', err);
          }
        }

        resolve();
      });
    });
  }

  /**
   * Start an interactive REPL for the agent session
   * Handles user input and displays agent responses
   */
  private async startRepl(sessionManager: IAgentSessionManager): Promise<void> {
    // Load REPL history
    let replHistory: ReplHistory | undefined;
    try {
      const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
      const historyPath = path.join(platformPaths.getDataDir(), 'repl-history');
      replHistory = new ReplHistory(historyPath);
    } catch {
      // IPlatformPaths may not be registered in tests
    }

    const history = replHistory?.load() ?? [];

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      prompt: '\n> ',
      terminal: true,
      history,
      historySize: 1000,
    });

    let isProcessing = false;

    // Register async response handler for sub-agent completions
    sessionManager.onAsyncResponse((response: string, source?: string) => {
      const label = source ? ` (from sub-agent ${source})` : '';
      console.log(`\n🔔${label}\n🤖 ${response}`);
      if (!isProcessing) {
        rl.prompt();
      }
    });

    // Display initial prompt
    rl.prompt();

    rl.on('line', async (input: string) => {
      const trimmedInput = input.trim();

      // Skip empty input
      if (!trimmedInput) {
        rl.prompt();
        return;
      }

      // Persist to history file
      replHistory?.append(trimmedInput);

      // Handle special commands
      if (trimmedInput === 'exit') {
        console.log('\nEnding session...');
        await this.endSession(sessionManager);
        rl.close();
        return;
      }

      // Prevent concurrent processing
      if (isProcessing) {
        console.log('⏳ Please wait for the current response to complete...');
        rl.prompt();
        return;
      }

      isProcessing = true;

      try {
        // Send message to agent
        const result = await sessionManager.sendMessage(trimmedInput);

        if (result.isSuccess()) {
          const response = result.getValue();
          console.log(`\n🤖 ${response}`);
        } else {
          const error = result.getError();
          console.error(`\n❌ Error: ${error.message}`);
          this.logger.error('Failed to send message', error);
        }
      } catch (error) {
        const err = error as Error;
        console.error(`\n❌ Unexpected error: ${err.message}`);
        this.logger.error('Unexpected error in REPL', err);
      } finally {
        isProcessing = false;
        rl.prompt();
      }
    });

    // Handle Ctrl+C gracefully
    rl.on('SIGINT', async () => {
      console.log('\n\n🛑 Interrupt received. Ending session...');
      await this.endSession(sessionManager);
      rl.close();
      process.exit(0);
    });

    // Handle readline close
    rl.on('close', () => {
      replHistory?.rotate();
      console.log('\nGoodbye! 👋\n');
      process.exit(0);
    });
  }

  /**
   * End the agent session gracefully
   */
  private async endSession(sessionManager: IAgentSessionManager): Promise<void> {
    try {
      const stopResult = await sessionManager.stop();
      if (stopResult.isFailure()) {
        const error = stopResult.getError();
        this.logger.warn('Failed to stop session cleanly', {
          error: error.message,
        });
      } else {
        console.log('✅ Session ended successfully.');
      }
    } catch (error) {
      const err = error as Error;
      this.logger.warn('Error while stopping session', {
        error: err.message,
      });
    }
  }
}
