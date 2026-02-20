#!/usr/bin/env node
/**
 * CLI Entry Point - Main executable for openclaw-lite CLI
 * 
 * This is the entry point for the CLI binary.
 * It bootstraps the application, registers commands, and routes to the appropriate handler.
 */

import 'reflect-metadata';
import { bootstrap, Container, Tokens } from './composition';
import { CommandRouter } from './cli/CommandRouter';
import { StartCommand } from './cli/commands/StartCommand';
import { PluginsCommand } from './cli/commands/PluginsCommand';
import { ConfigCommand } from './cli/commands/ConfigCommand';
import { ILogger } from './core/interfaces/ILogger';
import { IPlatformPaths } from './core/interfaces/IPlatformPaths';
import { AppConfig } from './core/config/AppConfig';
import { ListPluginsHandler } from './plugins/application/queries/ListPluginsHandler';
import { LoadPluginHandler } from './plugins/application/commands/LoadPluginHandler';
import { IPluginOrchestrator } from './plugins/domain/IPluginOrchestrator';
import * as fs from 'fs/promises';
import * as path from 'path';
import { parseConfig } from './core/config/AppConfig';

/**
 * Load configuration from file or use defaults
 */
async function loadConfig(platformPaths: IPlatformPaths): Promise<AppConfig> {
  try {
    const configPath = path.join(platformPaths.getConfigDir(), 'config.json');
    const configData = await fs.readFile(configPath, 'utf-8');
    const configJson = JSON.parse(configData);
    return parseConfig(configJson);
  } catch (error) {
    // If config file doesn't exist, use defaults
    return parseConfig({});
  }
}

/**
 * Main CLI entry point
 */
async function main(): Promise<void> {
  try {
    // Get version from package.json
    const packageJson = require('../package.json');
    const version = packageJson.version || '0.1.0';

    // Bootstrap the application
    await bootstrap();

    // Resolve dependencies
    const logger = Container.resolve<ILogger>(Tokens.ILogger);
    const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
    
    // Load config
    const config = await loadConfig(platformPaths);

    // Resolve command dependencies
    const listPluginsHandler = Container.resolve<ListPluginsHandler>(Tokens.ListPluginsHandler);
    const loadPluginHandler = Container.resolve<LoadPluginHandler>(Tokens.LoadPluginHandler);
    const pluginOrchestrator = Container.resolve<IPluginOrchestrator>(Tokens.IPluginOrchestrator);

    // Create command router
    const router = new CommandRouter(logger, version);

    // Register commands
    router.register(new StartCommand(config, logger));
    router.register(new PluginsCommand(listPluginsHandler, loadPluginHandler, pluginOrchestrator, logger));
    router.register(new ConfigCommand(config, platformPaths, logger));

    // Route to appropriate command
    await router.route(process.argv);
  } catch (error) {
    console.error(`\n❌ Fatal error: ${(error as Error).message}\n`);
    process.exit(1);
  }
}

// Run main
main().catch((error) => {
  console.error(`\n❌ Unhandled error: ${error.message}\n`);
  console.error(error.stack);
  process.exit(1);
});
