/**
 * AgentSessionManager Unit Tests
 */

import { AgentSessionManager } from '../../../../src/agent/application/AgentSessionManager.js';
import { ISystemPromptBuilder } from '../../../../src/agent/domain/interfaces/ISystemPromptBuilder.js';
import { IToolExecutor } from '../../../../src/agent/domain/interfaces/IToolExecutor.js';
import { IPluginOrchestrator } from '../../../../src/plugins/domain/IPluginOrchestrator.js';
import { IMCPManager } from '../../../../src/mcp/domain/IMCPManager.js';
import { IToolRegistry } from '../../../../src/tools/domain/interfaces/IToolRegistry.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { ITracer } from '../../../../src/core/interfaces/ITracer.js';
import { IEventBus } from '../../../../src/core/interfaces/IEventBus.js';
import { Result } from '../../../../src/core/types/Result.js';
import { Option } from '../../../../src/core/types/Option.js';
import { PluginError } from '../../../../src/core/errors/PluginError.js';
import { SessionError } from '../../../../src/core/errors/SessionError.js';
import { ICopilotClient } from '../../../../src/agent/domain/interfaces/ICopilotClient.js';

describe('AgentSessionManager', () => {
  let manager: AgentSessionManager;
  let mockCopilotClient: ICopilotClient;
  let mockPluginOrchestrator: IPluginOrchestrator;
  let mockMCPManager: IMCPManager;
  let mockToolRegistry: IToolRegistry;
  let mockSystemPromptBuilder: ISystemPromptBuilder;
  let mockToolExecutor: IToolExecutor;
  let mockLogger: ILogger;
  let mockTracer: ITracer;
  let mockEventBus: IEventBus;

  beforeEach(() => {
    // Clear all mocks
    jest.clearAllMocks();

    // Mock PluginOrchestrator
    mockPluginOrchestrator = {
      discoverAndLoadAll: jest.fn(),
      loadPlugin: jest.fn(),
      listPlugins: jest.fn(),
      findPlugin: jest.fn(),
      enableHotReload: jest.fn().mockResolvedValue(Result.ok(undefined)),
      disableHotReload: jest.fn().mockResolvedValue(Result.ok(undefined)),
      reloadPlugin: jest.fn(),
      isHotReloadEnabled: jest.fn(() => false),
    };

    // Mock MCPManager
    mockMCPManager = {
      initialize: jest.fn(),
      connectAll: jest.fn().mockResolvedValue(Result.ok(undefined)),
      disconnect: jest.fn(),
      disconnectAll: jest.fn().mockResolvedValue(Result.ok(undefined)),
      getConnection: jest.fn(() => Option.none()),
      getAllConnections: jest.fn(() => []),
      discoverTools: jest.fn(),
    };

    // Mock ToolRegistry
    mockToolRegistry = {
      register: jest.fn().mockResolvedValue(Result.ok(undefined)),
      unregister: jest.fn(),
      get: jest.fn(),
      list: jest.fn(),
      listByPlugin: jest.fn(),
    };

    // Mock SystemPromptBuilder
    mockSystemPromptBuilder = {
      buildSystemPrompt: jest.fn().mockResolvedValue('Test system prompt'),
      getPluginInstructions: jest.fn().mockResolvedValue(null),
    };

    // Mock ToolExecutor
    mockToolExecutor = {
      execute: jest.fn(),
      hasTool: jest.fn(),
      getAvailableTools: jest.fn().mockResolvedValue([]),
    };

    // Mock Logger
    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };

    // Mock Tracer
    mockTracer = {
      span: jest.fn((name: string, fn: any) =>
        fn({
          setAttribute: jest.fn(),
          addEvent: jest.fn(),
          setStatus: jest.fn(),
        })
      ),
      childSpan: jest.fn(),
    };

    // Mock EventBus
    mockEventBus = {
      publish: jest.fn().mockResolvedValue(undefined),
      subscribe: jest.fn(),
      unsubscribe: jest.fn(),
    };

    // Mock CopilotClient
    mockCopilotClient = {
      createSession: jest.fn().mockResolvedValue(Result.ok('test-session-id')),
      closeSession: jest.fn().mockResolvedValue(Result.ok(undefined)),
      sendMessage: jest.fn().mockResolvedValue(Result.ok({
        content: 'Test response',
        finishReason: 'stop',
        toolCalls: [],
      })),
    };

    // Create manager instance
    manager = new AgentSessionManager(
      mockCopilotClient,
      mockPluginOrchestrator,
      mockMCPManager,
      mockToolRegistry,
      mockSystemPromptBuilder,
      mockToolExecutor,
      mockLogger,
      mockTracer,
      mockEventBus
    );
  });

  describe('initialize', () => {
    it('should initialize with plugins and MCP servers', async () => {
      // Arrange
      const mockPlugin = {
        id: { toString: () => 'plugin-1', equals: () => false },
        name: 'Test Plugin',
        tools: [],
        manifest: {},
        path: '/test/path',
        loadedAt: new Date(),
        version: '1.0.0',
        type: 'skill' as const,
        description: 'Test',
        hasTools: () => false,
        getTools: () => [],
      };

      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([mockPlugin] as any)
      );

      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));

      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);

      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));

      // Act
      const result = await manager.initialize({
        model: 'gpt-4',
        temperature: 0.7,
      });

      // Assert
      expect(result.isSuccess()).toBe(true);
      expect(mockPluginOrchestrator.discoverAndLoadAll).toHaveBeenCalled();
      expect(mockMCPManager.initialize).toHaveBeenCalled();
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: 'agent.initialized',
        })
      );
    });

    it('should fail if plugin discovery fails', async () => {
      // Arrange
      const error = new Error('Plugin discovery failed');
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.fail(error)
      );

      // Act
      const result = await manager.initialize({
        model: 'gpt-4',
      });

      // Assert
      expect(result.isFailure()).toBe(true);
      expect(result.getError()).toBe(error);
      expect(mockMCPManager.initialize).not.toHaveBeenCalled();
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: 'agent.init_failed',
        })
      );
    });

    it('should continue if MCP initialization fails (non-fatal)', async () => {
      // Arrange
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([] as any)
      );

      jest.mocked(mockMCPManager.initialize).mockResolvedValue(
        Result.fail({
          code: 'MCP_INIT_FAILED',
          message: 'MCP failed',
          toJSON: () => ({ code: 'MCP_INIT_FAILED', message: 'MCP failed' }),
        } as any)
      );

      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));

      // Act
      const result = await manager.initialize({
        model: 'gpt-4',
      });

      // Assert
      expect(result.isSuccess()).toBe(true);
      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('MCP initialization failed'),
        expect.anything()
      );
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: 'agent.initialized',
        })
      );
    });

    it('should prevent double initialization', async () => {
      // Arrange
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([] as any)
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));

      // Initialize once
      await manager.initialize({ model: 'gpt-4' });

      // Act - try to initialize again
      const result = await manager.initialize({ model: 'gpt-4' });

      // Assert
      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('already initialized');
    });
  });

  describe('start', () => {
    it('should start agent session after initialization', async () => {
      // Arrange
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([] as any)
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));

      await manager.initialize({ model: 'gpt-4' });

      // Act
      const result = await manager.start();

      // Assert
      expect(result.isSuccess()).toBe(true);
      expect(manager.isRunning()).toBe(true);
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: 'agent.started',
        })
      );
    });

    it('should fail to start if not initialized', async () => {
      // Act
      const result = await manager.start();

      // Assert
      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('not initialized');
      expect(manager.isRunning()).toBe(false);
    });

    it('should be idempotent (allow starting when already running)', async () => {
      // Arrange
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([] as any)
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));

      await manager.initialize({ model: 'gpt-4' });
      await manager.start();

      // Act - start again
      const result = await manager.start();

      // Assert
      expect(result.isSuccess()).toBe(true);
      expect(manager.isRunning()).toBe(true);
    });
  });

  describe('stop', () => {
    it('should stop agent session gracefully', async () => {
      // Arrange
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([] as any)
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));
      jest.mocked(mockMCPManager.disconnectAll).mockResolvedValue(Result.ok(undefined));

      await manager.initialize({ model: 'gpt-4' });
      await manager.start();

      // Act
      const result = await manager.stop();

      // Assert
      expect(result.isSuccess()).toBe(true);
      expect(manager.isRunning()).toBe(false);
      expect(mockMCPManager.disconnectAll).toHaveBeenCalled();
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: 'agent.stopped',
        })
      );
    });

    it('should disable hot-reload if enabled', async () => {
      // Arrange
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([] as any)
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));
      jest.mocked(mockPluginOrchestrator.isHotReloadEnabled).mockReturnValue(true);
      jest.mocked(mockPluginOrchestrator.disableHotReload).mockResolvedValue(
        Result.ok(undefined)
      );
      jest.mocked(mockMCPManager.disconnectAll).mockResolvedValue(Result.ok(undefined));

      await manager.initialize({ model: 'gpt-4' });
      await manager.start();

      // Act
      await manager.stop();

      // Assert
      expect(mockPluginOrchestrator.disableHotReload).toHaveBeenCalled();
    });

    it('should be idempotent (allow stopping when not running)', async () => {
      // Act
      const result = await manager.stop();

      // Assert
      expect(result.isSuccess()).toBe(true);
      expect(manager.isRunning()).toBe(false);
    });

    // Enhanced shutdown tests
    it('should stop gracefully in correct order', async () => {
      // Setup: initialize and start
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([])
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);

      await manager.initialize({ model: 'gpt-4', enableHotReload: true });
      await manager.start();

      // Mock hot-reload enabled
      jest.mocked(mockPluginOrchestrator.isHotReloadEnabled).mockReturnValue(true);
      jest.mocked(mockPluginOrchestrator.disableHotReload).mockResolvedValue(
        Result.ok(undefined)
      );
      jest.mocked(mockMCPManager.disconnectAll).mockResolvedValue(Result.ok(undefined));

      // Execute stop
      const result = await manager.stop();

      // Verify
      expect(result.isSuccess()).toBe(true);
      expect(mockPluginOrchestrator.disableHotReload).toHaveBeenCalled();
      expect(mockMCPManager.disconnectAll).toHaveBeenCalled();
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({ eventName: 'agent.stopped' })
      );
    });

    it('should continue shutdown even if hot-reload disable fails', async () => {
      // Setup
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([])
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);

      await manager.initialize({ model: 'gpt-4', enableHotReload: true });
      await manager.start();

      // Mock hot-reload disable failure
      jest.mocked(mockPluginOrchestrator.isHotReloadEnabled).mockReturnValue(true);
      jest.mocked(mockPluginOrchestrator.disableHotReload).mockResolvedValue(
        Result.fail(new PluginError('HOT_RELOAD_ERROR', 'Hot-reload disable failed'))
      );
      jest.mocked(mockMCPManager.disconnectAll).mockResolvedValue(Result.ok(undefined));

      // Execute stop
      const result = await manager.stop();

      // Should still succeed (non-fatal error)
      expect(result.isSuccess()).toBe(true);
      expect(mockMCPManager.disconnectAll).toHaveBeenCalled(); // Still called
      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Failed to disable hot-reload'),
        expect.anything()
      );
    });

    it('should track shutdown errors in stopped event', async () => {
      // Setup
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([])
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);

      await manager.initialize({ model: 'gpt-4' });
      await manager.start();

      // Mock MCP disconnect failure
      jest.mocked(mockMCPManager.disconnectAll).mockResolvedValue(
        Result.fail(new SessionError('test-session', 'Disconnect failed'))
      );

      // Execute stop
      const result = await manager.stop();

      // Should succeed but report error
      expect(result.isSuccess()).toBe(true);

      const stoppedEvent = (mockEventBus.publish as jest.Mock).mock.calls.find(
        (call) => call[0].eventName === 'agent.stopped'
      );

      expect(stoppedEvent).toBeDefined();
      expect(stoppedEvent[0].payload.errors).toBe(1);
    });

    it('should clear state on shutdown', async () => {
      // Setup
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([])
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);
      jest.mocked(mockMCPManager.disconnectAll).mockResolvedValue(Result.ok(undefined));

      await manager.initialize({ model: 'gpt-4' });
      await manager.start();

      // Execute stop
      await manager.stop();

      // State should be cleared - trying to start should fail
      const startResult = await manager.start();
      expect(startResult.isFailure()).toBe(true);
      expect(startResult.getError().message).toContain('not initialized');
    });
  });

  describe('sendMessage', () => {
    it('should fail if session not running', async () => {
      // Act
      const result = await manager.sendMessage('Hello');

      // Assert
      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('not running');
    });

    it('should send message when running', async () => {
      // Arrange
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([] as any)
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));

      await manager.initialize({ model: 'gpt-4' });
      await manager.start();

      // Act
      const result = await manager.sendMessage('Hello, world!');

      // Assert
      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toBe('Test response');
      expect(mockCopilotClient.sendMessage).toHaveBeenCalledWith(
        'test-session-id',
        expect.objectContaining({ role: 'user', content: 'Hello, world!' })
      );
    });
  });

  describe('injectMessage', () => {
    it('should fail if session not running', async () => {
      const result = await manager.injectMessage('Sub-agent done');
      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('not running');
    });

    it('should inject message and return response when running', async () => {
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([] as any)
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));

      await manager.initialize({ model: 'gpt-4' });
      await manager.start();

      const result = await manager.injectMessage('Task completed: found 3 issues', 'analyzer-1');

      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toBe('Test response');
      expect(mockCopilotClient.sendMessage).toHaveBeenCalledWith(
        'test-session-id',
        expect.objectContaining({
          role: 'user',
          content: expect.stringContaining('analyzer-1'),
        })
      );
    });

    it('should notify async response callbacks', async () => {
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([] as any)
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));

      await manager.initialize({ model: 'gpt-4' });
      await manager.start();

      const callback = jest.fn();
      manager.onAsyncResponse(callback);

      await manager.injectMessage('Done', 'worker-1');

      expect(callback).toHaveBeenCalledWith('Test response', 'worker-1');
    });

    it('should queue injection if session is busy', async () => {
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([] as any)
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));

      await manager.initialize({ model: 'gpt-4' });
      await manager.start();

      // Make sendMessage slow
      let resolveFirst: any;
      mockCopilotClient.sendMessage = jest.fn().mockImplementation(() => {
        return new Promise((resolve) => {
          resolveFirst = resolve;
        });
      });

      // Start a user message (will block)
      const userMsgPromise = manager.sendMessage('Hello');

      // Inject while busy — should queue
      const injectPromise = manager.injectMessage('Sub-agent done', 'worker');

      // Resolve the first message
      resolveFirst(Result.ok({
        content: 'User response',
        finishReason: 'stop',
      }));

      // Now mock normal response for queued injection
      mockCopilotClient.sendMessage = jest.fn().mockResolvedValue(Result.ok({
        content: 'Injection response',
        finishReason: 'stop',
      }));

      const [userResult, injectResult] = await Promise.all([userMsgPromise, injectPromise]);

      expect(userResult.isSuccess()).toBe(true);
      expect(injectResult.isSuccess()).toBe(true);
    });
  });

  describe('setMessageBroker', () => {
    it('should inject messages received via MessageBroker', async () => {
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([] as any)
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));

      await manager.initialize({ model: 'gpt-4' });
      await manager.start();

      // Create a mock MessageBroker that captures the handler
      let capturedHandler: any;
      const mockBroker = {
        subscribe: jest.fn((agentId: string, handler: any) => {
          capturedHandler = handler;
        }),
        send: jest.fn(),
        sendToParent: jest.fn(),
        broadcast: jest.fn(),
        unsubscribe: jest.fn(),
        getPending: jest.fn().mockReturnValue([]),
        getQueueSize: jest.fn().mockReturnValue(0),
        clearQueue: jest.fn(),
        registerRelationship: jest.fn(),
        getParent: jest.fn(),
        getChildren: jest.fn().mockReturnValue([]),
      };

      manager.setMessageBroker(mockBroker as any);

      expect(mockBroker.subscribe).toHaveBeenCalledWith('main', expect.any(Function));

      // Simulate a message from a sub-agent
      capturedHandler({
        id: 'msg-1',
        from: 'worker-1',
        to: 'main',
        type: 'completion',
        content: 'Task done!',
        priority: 'normal',
        timestamp: Date.now(),
      });

      // Wait for async injection
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(mockCopilotClient.sendMessage).toHaveBeenCalledWith(
        'test-session-id',
        expect.objectContaining({
          role: 'user',
          content: expect.stringContaining('Task done!'),
        })
      );
    });
  });

  describe('isRunning', () => {
    it('should return false initially', () => {
      expect(manager.isRunning()).toBe(false);
    });

    it('should return true after start', async () => {
      // Arrange
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([] as any)
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));

      await manager.initialize({ model: 'gpt-4' });
      await manager.start();

      // Assert
      expect(manager.isRunning()).toBe(true);
    });

    it('should return false after stop', async () => {
      // Arrange
      jest.mocked(mockPluginOrchestrator.discoverAndLoadAll).mockResolvedValue(
        Result.ok([] as any)
      );
      jest.mocked(mockMCPManager.initialize).mockResolvedValue(Result.ok(undefined));
      jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([]);
      jest.mocked(mockMCPManager.discoverTools).mockResolvedValue(Result.ok([]));
      jest.mocked(mockMCPManager.disconnectAll).mockResolvedValue(Result.ok(undefined));

      await manager.initialize({ model: 'gpt-4' });
      await manager.start();
      await manager.stop();

      // Assert
      expect(manager.isRunning()).toBe(false);
    });
  });
});
