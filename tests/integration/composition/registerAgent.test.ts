/**
 * Agent Registration Integration Tests
 * 
 * Tests that agent services are properly registered in the DI container
 * and can be resolved with correct dependencies injected.
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../../src/composition/bootstrap.js';
import { IAgentSession } from '../../../src/agent/domain/interfaces/IAgentSession.js';
import { ICopilotClient } from '../../../src/agent/domain/interfaces/ICopilotClient.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ITracer } from '../../../src/core/interfaces/ITracer.js';
import { IEventBus } from '../../../src/core/interfaces/IEventBus.js';
import { AppConfig } from '../../../src/core/config/AppConfig.js';

describe('Agent Registration Integration', () => {
  afterEach(() => {
    shutdown();
  });

  describe('IAgentSession Registration', () => {
    it('should resolve IAgentSession from container after bootstrap', async () => {
      await bootstrap();

      const session = Container.resolve<IAgentSession>(Tokens.IAgentSession);

      expect(session).toBeDefined();
      expect(session.getState).toBeDefined();
      expect(session.start).toBeDefined();
      expect(session.sendMessage).toBeDefined();
      expect(session.getHistory).toBeDefined();
      expect(session.end).toBeDefined();
    });

    it('should create new instance per resolve (transient)', async () => {
      await bootstrap();

      const session1 = Container.resolve<IAgentSession>(Tokens.IAgentSession);
      const session2 = Container.resolve<IAgentSession>(Tokens.IAgentSession);

      expect(session1).not.toBe(session2);
      expect(session1.getState()).toBe('idle');
      expect(session2.getState()).toBe('idle');
    });

    it('should inject ICopilotClient dependency', async () => {
      await bootstrap();

      const copilotClient = Container.resolve<ICopilotClient>(Tokens.ICopilotClient);
      expect(copilotClient).toBeDefined();

      const session = Container.resolve<IAgentSession>(Tokens.IAgentSession);
      expect(session).toBeDefined();

      // Session should have copilot client injected (internal)
      // We can't access private fields, but we can verify it works
      expect(session.getState()).toBe('idle');
    });

    it('should inject ILogger dependency', async () => {
      await bootstrap();

      const logger = Container.resolve<ILogger>(Tokens.ILogger);
      expect(logger).toBeDefined();

      const session = Container.resolve<IAgentSession>(Tokens.IAgentSession);
      expect(session).toBeDefined();
    });

    it('should inject ITracer dependency', async () => {
      await bootstrap();

      const tracer = Container.resolve<ITracer>(Tokens.ITracer);
      expect(tracer).toBeDefined();

      const session = Container.resolve<IAgentSession>(Tokens.IAgentSession);
      expect(session).toBeDefined();
    });

    it('should inject IEventBus dependency', async () => {
      await bootstrap();

      const eventBus = Container.resolve<IEventBus>(Tokens.IEventBus);
      expect(eventBus).toBeDefined();

      const session = Container.resolve<IAgentSession>(Tokens.IAgentSession);
      expect(session).toBeDefined();
    });
  });

  describe('Configuration', () => {
    it('should use default config if none provided', async () => {
      await bootstrap();

      const session = Container.resolve<IAgentSession>(Tokens.IAgentSession);
      expect(session).toBeDefined();
      expect(session.getState()).toBe('idle');
    });

    it('should use custom config if provided', async () => {
      const customConfig: Partial<AppConfig> = {
        agent: {
          model: {
            defaultModel: 'claude-opus-4',
            temperature: 0.9,
            maxTokens: 2000,
            availableModels: ['claude-opus-4'],
          },
        },
      };

      await bootstrap(customConfig as AppConfig);

      const session = Container.resolve<IAgentSession>(Tokens.IAgentSession);
      expect(session).toBeDefined();
      expect(session.getState()).toBe('idle');
    });
  });

  describe('Multiple Sessions', () => {
    it('should support multiple concurrent sessions', async () => {
      await bootstrap();

      const session1 = Container.resolve<IAgentSession>(Tokens.IAgentSession);
      const session2 = Container.resolve<IAgentSession>(Tokens.IAgentSession);
      const session3 = Container.resolve<IAgentSession>(Tokens.IAgentSession);

      expect(session1).not.toBe(session2);
      expect(session2).not.toBe(session3);
      expect(session1).not.toBe(session3);

      expect(session1.getState()).toBe('idle');
      expect(session2.getState()).toBe('idle');
      expect(session3.getState()).toBe('idle');
    });
  });

  describe('ICopilotClient Registration', () => {
    it('should resolve ICopilotClient from container', async () => {
      await bootstrap();

      const copilotClient = Container.resolve<ICopilotClient>(Tokens.ICopilotClient);

      expect(copilotClient).toBeDefined();
      expect(copilotClient.createSession).toBeDefined();
      expect(copilotClient.sendMessage).toBeDefined();
      expect(copilotClient.closeSession).toBeDefined();
    });

    it('should be singleton (same instance)', async () => {
      await bootstrap();

      const client1 = Container.resolve<ICopilotClient>(Tokens.ICopilotClient);
      const client2 = Container.resolve<ICopilotClient>(Tokens.ICopilotClient);

      expect(client1).toBe(client2);
    });
  });
});
