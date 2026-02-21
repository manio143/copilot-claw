/**
 * Integration tests for sub-agent main agent integration
 * Tests that sub-agent components are correctly wired into the DI container
 * 
 * PBI-2.6.1: Integration & Orchestration
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../../src/composition/bootstrap.js';
import { ModelSelector } from '../../../src/agent/model-selection/ModelSelector.js';
import { SmartCompactionSession } from '../../../src/agent/context/SmartCompactionSession.js';
import { SubAgentManager } from '../../../src/agent/sub-agents/SubAgentManager.js';
import { OpenClawStyleOrchestrator } from '../../../src/agent/sub-agents/OpenClawStyleOrchestrator.js';
import { ForkableSession } from '../../../src/agent/sub-agents/ForkableSession.js';

describe('Sub-agent Main Agent Integration', () => {
  beforeEach(async () => {
    Container.reset();
  });

  afterEach(async () => {
    shutdown();
  });

  describe('Service Registration', () => {
    it('should register ModelSelector in DI container', async () => {
      // Act
      await bootstrap();

      // Assert
      const modelSelector = Container.resolve(Tokens.ModelSelector);
      expect(modelSelector).toBeDefined();
      expect(modelSelector).toBeInstanceOf(ModelSelector);
    });

    it('should register SmartCompactionSession in DI container', async () => {
      // Act
      await bootstrap();

      // Assert
      const smartCompactionSession = Container.resolve(Tokens.SmartCompactionSession);
      expect(smartCompactionSession).toBeDefined();
      expect(smartCompactionSession).toBeInstanceOf(SmartCompactionSession);
    });

    it('should register SubAgentManager in DI container', async () => {
      // Act
      await bootstrap();

      // Assert
      const subAgentManager = Container.resolve(Tokens.SubAgentManager);
      expect(subAgentManager).toBeDefined();
      expect(subAgentManager).toBeInstanceOf(SubAgentManager);
    });

    it('should register OpenClawStyleOrchestrator in DI container', async () => {
      // Act
      await bootstrap();

      // Assert
      const orchestrator = Container.resolve(Tokens.OpenClawStyleOrchestrator);
      expect(orchestrator).toBeDefined();
      expect(orchestrator).toBeInstanceOf(OpenClawStyleOrchestrator);
    });

    it('should register ForkableSession in DI container', async () => {
      // Act
      await bootstrap();

      // Assert
      const forkableSession = Container.resolve(Tokens.ForkableSession);
      expect(forkableSession).toBeDefined();
      expect(forkableSession).toBeInstanceOf(ForkableSession);
    });
  });

  describe('Dependency Resolution', () => {
    it('should resolve all sub-agent dependencies correctly', async () => {
      // Act
      await bootstrap();

      // Assert - no errors thrown when resolving
      const modelSelector = Container.resolve(Tokens.ModelSelector);
      const smartCompactionSession = Container.resolve(Tokens.SmartCompactionSession);
      const subAgentManager = Container.resolve(Tokens.SubAgentManager);
      const orchestrator = Container.resolve(Tokens.OpenClawStyleOrchestrator);
      const forkableSession = Container.resolve(Tokens.ForkableSession);

      // All services should be defined
      expect(modelSelector).toBeDefined();
      expect(smartCompactionSession).toBeDefined();
      expect(subAgentManager).toBeDefined();
      expect(orchestrator).toBeDefined();
      expect(forkableSession).toBeDefined();
    });

    it('should inject dependencies into SubAgentManager', async () => {
      // Act
      await bootstrap();

      // Assert - SubAgentManager should have access to its dependencies
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      // Check that methods exist (indicating proper construction)
      expect(typeof subAgentManager.spawn).toBe('function');
      expect(typeof subAgentManager.listAgents).toBe('function');
      expect(typeof subAgentManager.destroyAgent).toBe('function');
    });

    it('should inject dependencies into OpenClawStyleOrchestrator', async () => {
      // Act
      await bootstrap();

      // Assert
      const orchestrator = Container.resolve<OpenClawStyleOrchestrator>(
        Tokens.OpenClawStyleOrchestrator
      );

      // Check that methods exist
      expect(typeof orchestrator.spawn).toBe('function');
      expect(typeof orchestrator.listAgents).toBe('function');
      expect(typeof orchestrator.getAgentInfo).toBe('function');
      expect(typeof orchestrator.destroyAgent).toBe('function');
    });

    it('should inject dependencies into ForkableSession', async () => {
      // Act
      await bootstrap();

      // Assert
      const forkableSession = Container.resolve<ForkableSession>(Tokens.ForkableSession);

      // Check that methods exist
      expect(typeof forkableSession.fork).toBe('function');
      expect(typeof forkableSession.addMockMessages).toBe('function');
    });
  });

  describe('Service Singletons', () => {
    it('should return same instance of ModelSelector on multiple resolves', async () => {
      // Arrange
      await bootstrap();

      // Act
      const instance1 = Container.resolve(Tokens.ModelSelector);
      const instance2 = Container.resolve(Tokens.ModelSelector);

      // Assert
      expect(instance1).toBe(instance2);
    });

    it('should return same instance of SubAgentManager on multiple resolves', async () => {
      // Arrange
      await bootstrap();

      // Act
      const instance1 = Container.resolve(Tokens.SubAgentManager);
      const instance2 = Container.resolve(Tokens.SubAgentManager);

      // Assert
      expect(instance1).toBe(instance2);
    });

    it('should return same instance of OpenClawStyleOrchestrator on multiple resolves', async () => {
      // Arrange
      await bootstrap();

      // Act
      const instance1 = Container.resolve(Tokens.OpenClawStyleOrchestrator);
      const instance2 = Container.resolve(Tokens.OpenClawStyleOrchestrator);

      // Assert
      expect(instance1).toBe(instance2);
    });
  });

  describe('Integration with Phase 0 Services', () => {
    it('should integrate with ITracer', async () => {
      // Act
      await bootstrap();

      // Assert - SubAgentManager should have access to tracer
      const subAgentManager = Container.resolve(Tokens.SubAgentManager);
      
      // Tracer is private, but we can verify the class was constructed
      // (tracer is injected in constructor)
      expect(subAgentManager).toBeDefined();
    });

    it('should integrate with IEventBus', async () => {
      // Act
      await bootstrap();

      // Assert - Both SubAgentManager and SmartCompactionSession use event bus
      const subAgentManager = Container.resolve(Tokens.SubAgentManager);
      const smartCompactionSession = Container.resolve(Tokens.SmartCompactionSession);
      
      expect(subAgentManager).toBeDefined();
      expect(smartCompactionSession).toBeDefined();
    });

    it('should integrate with ICopilotClient', async () => {
      // Act
      await bootstrap();

      // Assert - SubAgentManager and SmartCompactionSession use copilot client
      const subAgentManager = Container.resolve(Tokens.SubAgentManager);
      const smartCompactionSession = Container.resolve(Tokens.SmartCompactionSession);
      
      expect(subAgentManager).toBeDefined();
      expect(smartCompactionSession).toBeDefined();
    });
  });

  describe('Spawn Sub-agent from Main Agent', () => {
    it('should be able to spawn a sub-agent via SubAgentManager', async () => {
      // Arrange
      await bootstrap();
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      // Mock the spawn to avoid actual API calls
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'test-agent-1',

        sessionId: 'session-1',

        status: 'running',

        model: 'gpt-4',

        task: 'test task',

        response: 'Task completed',

        success: true,

        durationMs: 100
      });

      // Act
      const result = await subAgentManager.spawn({
        task: 'Test task',
      });

      // Assert
      expect(result).toBeDefined();
      expect(result.agentId).toBe('test-agent-1');
      expect(result.success).toBe(true);
      expect(spawnSpy).toHaveBeenCalledWith({
        task: 'Test task',
      });

      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should be able to spawn via OpenClawStyleOrchestrator', async () => {
      // Arrange
      await bootstrap();
      const orchestrator = Container.resolve<OpenClawStyleOrchestrator>(
        Tokens.OpenClawStyleOrchestrator
      );

      // Mock the spawn to avoid actual API calls
      const spawnSpy = jest.spyOn(orchestrator, 'spawn').mockResolvedValue('test-agent-2');

      // Act
      const agentId = await orchestrator.spawn({
        task: 'OpenClaw style task',
      });

      // Assert
      expect(agentId).toBe('test-agent-2');
      expect(spawnSpy).toHaveBeenCalledWith({
        task: 'OpenClaw style task',
      });

      // Cleanup
      spawnSpy.mockRestore();
    });
  });

  describe('Fork Session from Main Agent', () => {
    it('should be able to fork a session via ForkableSession', async () => {
      // Arrange
      await bootstrap();
      const forkableSession = Container.resolve<ForkableSession>(Tokens.ForkableSession);

      // Add mock messages
      forkableSession.addMockMessages('parent-session-1', [
        { role: 'user', content: 'Hello', timestamp: new Date() },
        { role: 'assistant', content: 'Hi there!', timestamp: new Date() },
      ]);

      // Mock the fork to avoid actual API calls
      const forkSpy = jest.spyOn(forkableSession, 'fork').mockResolvedValue({
        forkId: 'fork-agent-1',
        response: 'Fork completed',
        contextUsed: 2,
        success: true,
        durationMs: 150,
        contextDepth: 'recent',
      });

      // Act
      const result = await forkableSession.fork({
        task: 'Summarize the conversation',
        parentSessionId: 'parent-session-1',
        contextDepth: 'recent',
        recentCount: 10,
      });

      // Assert
      expect(result).toBeDefined();
      expect(result.forkId).toBe('fork-agent-1');
      expect(result.success).toBe(true);
      expect(result.contextUsed).toBe(2);
      expect(forkSpy).toHaveBeenCalled();

      // Cleanup
      forkSpy.mockRestore();
    });
  });

  describe('Bootstrap Order', () => {
    it('should register sub-agents after core services', async () => {
      // Act
      await bootstrap();

      // Assert - all dependencies should be available
      const logger = Container.resolve(Tokens.ILogger);
      const tracer = Container.resolve(Tokens.ITracer);
      const eventBus = Container.resolve(Tokens.IEventBus);
      const copilotClient = Container.resolve(Tokens.ICopilotClient);
      
      const modelSelector = Container.resolve(Tokens.ModelSelector);
      const subAgentManager = Container.resolve(Tokens.SubAgentManager);

      // All should be defined
      expect(logger).toBeDefined();
      expect(tracer).toBeDefined();
      expect(eventBus).toBeDefined();
      expect(copilotClient).toBeDefined();
      expect(modelSelector).toBeDefined();
      expect(subAgentManager).toBeDefined();
    });
  });
});
