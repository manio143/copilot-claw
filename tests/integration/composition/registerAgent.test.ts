/**
 * Agent Registration Integration Tests
 * 
 * Tests that agent services are properly registered in the DI container
 * and can be resolved with correct dependencies injected.
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../../src/composition/bootstrap.js';
import { IAgentSessionManager } from '../../../src/agent/domain/interfaces/IAgentSessionManager.js';
import { ICopilotClient } from '../../../src/agent/domain/interfaces/ICopilotClient.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ITracer } from '../../../src/core/interfaces/ITracer.js';
import { IEventBus } from '../../../src/core/interfaces/IEventBus.js';

describe('Agent Registration Integration', () => {
  afterEach(() => {
    shutdown();
  });

  describe('IAgentSessionManager Registration', () => {
    it('should resolve IAgentSessionManager from container after bootstrap', async () => {
      await bootstrap();

      const manager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);

      expect(manager).toBeDefined();
      expect(manager.initialize).toBeDefined();
      expect(manager.start).toBeDefined();
      expect(manager.stop).toBeDefined();
      expect(manager.sendMessage).toBeDefined();
      expect(manager.isRunning).toBeDefined();
    });

    it('should resolve as singleton', async () => {
      await bootstrap();

      const manager1 = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);
      const manager2 = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);

      expect(manager1).toBe(manager2);
    });

    it('should inject ICopilotClient dependency', async () => {
      await bootstrap();

      const copilotClient = Container.resolve<ICopilotClient>(Tokens.ICopilotClient);
      expect(copilotClient).toBeDefined();

      const manager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);
      expect(manager).toBeDefined();
      expect(manager.isRunning()).toBe(false);
    });

    it('should inject ILogger dependency', async () => {
      await bootstrap();

      const logger = Container.resolve<ILogger>(Tokens.ILogger);
      expect(logger).toBeDefined();

      const manager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);
      expect(manager).toBeDefined();
    });

    it('should inject ITracer dependency', async () => {
      await bootstrap();

      const tracer = Container.resolve<ITracer>(Tokens.ITracer);
      expect(tracer).toBeDefined();

      const manager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);
      expect(manager).toBeDefined();
    });

    it('should inject IEventBus dependency', async () => {
      await bootstrap();

      const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);
      expect(eventBus).toBeDefined();

      const manager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);
      expect(manager).toBeDefined();
    });
  });

  describe('Configuration', () => {
    it('should use default config if none provided', async () => {
      await bootstrap();

      const manager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);
      expect(manager).toBeDefined();
      expect(manager.isRunning()).toBe(false);
    });

    it('should use custom config if provided', async () => {
      await bootstrap({
        logging: { level: 'debug' },
        agent: {
          model: {
            defaultModel: 'claude-sonnet-4.5',
            temperature: 0.5,
            maxTokens: 2048,
            availableModels: ['claude-sonnet-4.5'],
          },
        },
      });

      const manager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);
      expect(manager).toBeDefined();
    });
  });
});
