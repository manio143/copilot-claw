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
import { BaseCommand } from './BaseCommand.js';
import { Result } from '../../core/types/Result.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { IEventBus } from '../../core/interfaces/IEventBus.js';
import { AppConfig } from '../../core/config/AppConfig.js';
import { Container, Tokens } from '../../composition/index.js';
import { ICopilotClient, SessionConfig } from '../../agent/domain/interfaces/ICopilotClient.js';
import { IAgentSession } from '../../agent/domain/interfaces/IAgentSession.js';
import { BasicAgentSession } from '../../agent/infrastructure/BasicAgentSession.js';

/**
 * Options for start command
 */
export interface StartCommandOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  batch?: boolean;
  nonInteractive?: boolean;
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
        '--batch',
        'Batch mode: read messages from stdin, no interactive prompt (for automation/testing)'
      )
      .option(
        '--non-interactive',
        'Alias for --batch'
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

      // Create session configuration
      const sessionConfig: SessionConfig = {
        model,
        temperature,
        maxTokens,
      };

      console.log('\n🤖 OpenClaw Lite - Interactive Agent Session\n');
      console.log(`Model: ${model}`);
      console.log(`Temperature: ${temperature}`);
      console.log(`Max Tokens: ${maxTokens}\n`);

      // Create agent session with custom configuration
      const session = this.createAgentSession(sessionConfig);

      // Start the session
      const startResult = await session.start();
      if (startResult.isFailure()) {
        const error = startResult.getError();
        this.logger.error('Failed to start agent session', error);
        console.error(`\n❌ Failed to start session: ${error.message}\n`);
        return Result.fail(error);
      }

      console.log('Session started successfully. Type your messages below.');
      console.log('Commands: "exit" to quit, "history" to show conversation history\n');

      // Check for batch/non-interactive mode
      const batchMode = options.batch || options.nonInteractive;

      // If batch mode is explicitly requested, use batch processing
      if (batchMode) {
        this.logger.info('Batch mode enabled');
        await this.startBatchMode(session);
        await session.end();
        return Result.ok(undefined);
      }

      // Check if running in a TTY (interactive terminal)
      // Skip REPL if not interactive (e.g., in tests or piped input)
      if (!process.stdin.isTTY) {
        this.logger.info('Non-interactive mode detected (no TTY), using batch mode');
        await this.startBatchMode(session);
        await session.end();
        return Result.ok(undefined);
      }

      // Start interactive REPL
      await this.startRepl(session);

      return Result.ok(undefined);
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to start agent session', err);
      return Result.fail(err);
    }
  }

  /**
   * Create an agent session with custom configuration
   * Resolves dependencies from the DI container
   */
  private createAgentSession(config: SessionConfig): IAgentSession {
    const copilotClient = Container.resolve<ICopilotClient>(Tokens.ICopilotClient);
    const logger = Container.resolve<ILogger>(Tokens.ILogger);
    const tracer = Container.resolve<ITracer>(Tokens.ITracer);
    const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);

    return new BasicAgentSession(
      copilotClient,
      logger,
      tracer,
      eventBus,
      config
    );
  }

  /**
   * Start batch mode: read messages from stdin, process, and output to stdout
   * Used for automation, testing, and non-interactive scenarios
   */
  private async startBatchMode(session: IAgentSession): Promise<void> {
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
            
            const result = await session.sendMessage(message);

            if (result.isSuccess()) {
              const response = result.getValue();
              console.log(`🤖 ${response.content}`);

              // Show tool calls if present
              if (response.toolCalls && response.toolCalls.length > 0) {
                console.log(`\n🔧 Tool calls: ${response.toolCalls.length}`);
                response.toolCalls.forEach((tc) => {
                  console.log(`   - ${tc.name}(${JSON.stringify(tc.parameters)})`);
                });
              }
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
  private async startRepl(session: IAgentSession): Promise<void> {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      prompt: '\n> ',
      terminal: true,
    });

    let isProcessing = false;

    // Display initial prompt
    rl.prompt();

    rl.on('line', async (input: string) => {
      const trimmedInput = input.trim();

      // Skip empty input
      if (!trimmedInput) {
        rl.prompt();
        return;
      }

      // Handle special commands
      if (trimmedInput === 'exit') {
        console.log('\nEnding session...');
        await this.endSession(session);
        rl.close();
        return;
      }

      if (trimmedInput === 'history') {
        await this.showHistory(session);
        rl.prompt();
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
        const result = await session.sendMessage(trimmedInput);

        if (result.isSuccess()) {
          const response = result.getValue();
          console.log(`\n🤖 ${response.content}`);

          // Show tool calls if present
          if (response.toolCalls && response.toolCalls.length > 0) {
            console.log(`\n🔧 Tool calls requested: ${response.toolCalls.length}`);
            response.toolCalls.forEach((tc) => {
              console.log(`   - ${tc.name}(${JSON.stringify(tc.parameters)})`);
            });
          }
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
      await this.endSession(session);
      rl.close();
      process.exit(0);
    });

    // Handle readline close
    rl.on('close', () => {
      console.log('\nGoodbye! 👋\n');
    });
  }

  /**
   * End the agent session gracefully
   */
  private async endSession(session: IAgentSession): Promise<void> {
    try {
      const endResult = await session.end();
      if (endResult.isFailure()) {
        const error = endResult.getError();
        this.logger.warn('Failed to end session cleanly', {
          error: error.message,
        });
      } else {
        console.log('✅ Session ended successfully.');
      }
    } catch (error) {
      const err = error as Error;
      this.logger.warn('Error while ending session', {
        error: err.message,
      });
    }
  }

  /**
   * Show conversation history
   */
  private async showHistory(session: IAgentSession): Promise<void> {
    try {
      const historyResult = await session.getHistory();
      
      if (historyResult.isFailure()) {
        console.error('❌ Failed to retrieve history');
        return;
      }

      const messages = historyResult.getValue();
      
      if (messages.length === 0) {
        console.log('\n📜 No messages in history yet.\n');
        return;
      }

      console.log('\n📜 Conversation History:\n');
      messages.forEach((msg, index) => {
        const icon = msg.role === 'user' ? '👤' : '🤖';
        const role = msg.role.charAt(0).toUpperCase() + msg.role.slice(1);
        console.log(`${index + 1}. ${icon} ${role}: ${msg.content.substring(0, 100)}${msg.content.length > 100 ? '...' : ''}`);
      });
      console.log('');
    } catch (error) {
      const err = error as Error;
      console.error(`❌ Error retrieving history: ${err.message}`);
    }
  }
}
