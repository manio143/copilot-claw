/**
 * Start Command - Start an interactive agent session
 * 
 * Initiates a new agent session with optional model configuration.
 * Delegates to AgentOrchestrator for actual session management.
 * 
 * @module cli/commands/StartCommand
 */

import { Command as CommanderCommand } from 'commander';
import { BaseCommand } from './BaseCommand';
import { Result } from '../../core/types/Result';
import { ILogger } from '../../core/interfaces/ILogger';
import { AppConfig } from '../../core/config/AppConfig';

/**
 * Options for start command
 */
export interface StartCommandOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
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

      console.log('\n🤖 OpenClaw Lite - Interactive Agent Session\n');
      console.log(`Model: ${model}`);
      console.log(`Temperature: ${temperature}`);
      console.log(`Max Tokens: ${maxTokens}\n`);
      console.log('Type your messages below. Press Ctrl+C to exit.\n');

      // TODO: Integrate with AgentOrchestrator in future PBI
      // For now, this is a placeholder that validates inputs
      this.logger.info('Agent session started', { model, temperature, maxTokens });
      
      console.log('⚠️  Agent session stub - Full implementation coming in next PBI');
      console.log('   This validates CLI integration is working correctly.\n');

      return Result.ok(undefined);
    } catch (error) {
      const err = error as Error;
      this.logger.error('Failed to start agent session', err);
      return Result.fail(err);
    }
  }
}
