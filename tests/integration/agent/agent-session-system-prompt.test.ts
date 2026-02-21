/**
 * Agent Session Manager System Prompt Integration Test
 * 
 * Verifies that system prompt is correctly built from plugins and tools,
 * and passed through to the Copilot SDK session.
 */

import { AgentSessionManager } from '../../../src/agent/application/AgentSessionManager.js';
import { AgentSessionConfig } from '../../../src/agent/domain/interfaces/IAgentSessionManager.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer.js';
import { IEventBus, DomainEvent } from '../../../src/core/interfaces/IEventBus.js';
import { MockCopilotClient } from '../../helpers/MockCopilotClient.js';
import { IPluginOrchestrator } from '../../../src/plugins/domain/IPluginOrchestrator.js';
import { IMCPManager } from '../../../src/mcp/domain/IMCPManager.js';
import { IToolRegistry } from '../../../src/tools/domain/interfaces/IToolRegistry.js';
import { ISystemPromptBuilder } from '../../../src/agent/domain/interfaces/ISystemPromptBuilder.js';
import { IToolExecutor } from '../../../src/agent/domain/interfaces/IToolExecutor.js';
import { Result } from '../../../src/core/types/Result.js';
import { PluginId } from '../../../src/plugins/domain/value-objects/PluginId.js';
import { Option } from '../../../src/core/types/Option.js';
import { DomainError } from '../../../src/core/errors/DomainError.js';
import { PluginError } from '../../../src/core/errors/PluginError.js';

// Test doubles
class TestLogger implements ILogger {
  debug = jest.fn();
  info = jest.fn();
  warn = jest.fn();
  error = jest.fn();
}

class TestTracer implements ITracer {
  async span<T>(_name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
    const mockSpan: ISpan = {
      setAttribute: jest.fn(),
      addEvent: jest.fn(),
      setStatus: jest.fn(),
      end: jest.fn(),
    };
    return fn(mockSpan);
  }

  async childSpan<T>(_name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
    return this.span(_name, fn);
  }
}

class TestEventBus implements IEventBus {
  private events: DomainEvent[] = [];

  async publish<T>(event: DomainEvent<T>): Promise<void> {
    this.events.push(event);
  }

  subscribe<T>(_eventName: string, _handler: (event: DomainEvent<T>) => void | Promise<void>): void {}
  unsubscribe<T>(_eventName: string, _handler: (event: DomainEvent<T>) => void | Promise<void>): void {}

  getPublishedEvents(): DomainEvent[] {
    return [...this.events];
  }

  reset(): void {
    this.events = [];
  }
}

// Mock Plugin Orchestrator
class MockPluginOrchestrator implements IPluginOrchestrator {
  private hotReloadEnabled = false;

  async discoverAndLoadAll(): Promise<Result<any[], Error>> {
    // Return mock plugin with tools
    const mockPlugin = {
      id: PluginId.create('test-plugin'),
      name: 'Test Plugin',
      version: '1.0.0',
      tools: [
        {
          name: 'test_tool',
          description: 'A test tool',
          parameters: [],
          execute: async () => ({ success: true }),
        },
      ],
    };
    return Result.ok([mockPlugin]);
  }

  async enableHotReload(): Promise<Result<void, PluginError>> {
    this.hotReloadEnabled = true;
    return Result.ok(undefined);
  }

  async disableHotReload(): Promise<Result<void, PluginError>> {
    this.hotReloadEnabled = false;
    return Result.ok(undefined);
  }

  isHotReloadEnabled(): boolean {
    return this.hotReloadEnabled;
  }

  async reload(_pluginId: PluginId): Promise<Result<any, Error>> {
    return Result.ok({});
  }

  async loadPlugin(_path: string): Promise<Result<any, PluginError>> {
    return Result.ok({});
  }

  async listPlugins(): Promise<Result<any[], PluginError>> {
    return Result.ok([]);
  }

  async findPlugin(_id: PluginId): Promise<Result<any, PluginError>> {
    return Result.fail(new PluginError('PLUGIN_NOT_FOUND', 'Plugin not found'));
  }

  async reloadPlugin(_pluginPath: string): Promise<Result<void, PluginError>> {
    return Result.ok(undefined);
  }

  async getLoadedPlugins(): Promise<any[]> {
    return [];
  }

  getPlugin(_id: PluginId): Option<any> {
    return Option.none();
  }
}

// Mock MCP Manager
class MockMCPManager implements IMCPManager {
  async initialize(): Promise<Result<void, DomainError>> {
    return Result.ok(undefined);
  }

  async connectAll(): Promise<Result<void, DomainError>> {
    return Result.ok(undefined);
  }

  async disconnect(_serverId: string): Promise<Result<void, DomainError>> {
    return Result.ok(undefined);
  }

  async discoverTools(): Promise<Result<any[], DomainError>> {
    return Result.ok([]);
  }

  async disconnectAll(): Promise<Result<void, DomainError>> {
    return Result.ok(undefined);
  }

  getAllConnections(): any[] {
    return [];
  }

  getConnection(_serverId: string): Option<any> {
    return Option.none();
  }
}

// Mock Tool Registry
class MockToolRegistry implements IToolRegistry {
  private tools: Map<string, any> = new Map();

  async register(tool: any): Promise<Result<void, Error>> {
    this.tools.set(tool.name, tool);
    return Result.ok(undefined);
  }

  async unregister(_name: string): Promise<Result<void, Error>> {
    return Result.ok(undefined);
  }

  async get(_name: string): Promise<Result<any | null, Error>> {
    return Result.ok(null);
  }

  async list(): Promise<Result<any[], Error>> {
    return Result.ok(Array.from(this.tools.values()));
  }

  async listByPlugin(_pluginId: any): Promise<Result<any[], Error>> {
    return Result.ok([]);
  }

  getAll(): any[] {
    return Array.from(this.tools.values());
  }

  async clear(): Promise<void> {
    this.tools.clear();
  }
}

// Mock System Prompt Builder
class MockSystemPromptBuilder implements ISystemPromptBuilder {
  async buildSystemPrompt(): Promise<string> {
    const prompt = `You are a helpful assistant.

Available tools:
- test_tool: A test tool

Plugin contributions:
- Test Plugin: Provides test functionality`;
    return prompt;
  }

  async getPluginInstructions(_pluginId: string): Promise<string | null> {
    return null;
  }
}

// Mock Tool Executor
class MockToolExecutor implements IToolExecutor {
  async execute(_toolName: string, _args: Record<string, unknown>): Promise<Result<any, DomainError>> {
    return Result.ok({ success: true, output: 'Tool executed', durationMs: 10 });
  }

  async getAvailableTools(): Promise<string[]> {
    return ['test_tool'];
  }

  async hasTool(_toolName: string): Promise<boolean> {
    return true;
  }
}

describe('Agent Session Manager - System Prompt Integration', () => {
  let mockCopilotClient: MockCopilotClient;
  let logger: TestLogger;
  let tracer: TestTracer;
  let eventBus: TestEventBus;
  let pluginOrchestrator: MockPluginOrchestrator;
  let mcpManager: MockMCPManager;
  let toolRegistry: MockToolRegistry;
  let systemPromptBuilder: MockSystemPromptBuilder;
  let toolExecutor: MockToolExecutor;
  let sessionManager: AgentSessionManager;
  let config: AgentSessionConfig;

  beforeEach(() => {
    mockCopilotClient = new MockCopilotClient();
    logger = new TestLogger();
    tracer = new TestTracer();
    eventBus = new TestEventBus();
    pluginOrchestrator = new MockPluginOrchestrator();
    mcpManager = new MockMCPManager();
    toolRegistry = new MockToolRegistry();
    systemPromptBuilder = new MockSystemPromptBuilder();
    toolExecutor = new MockToolExecutor();

    sessionManager = new AgentSessionManager(
      mockCopilotClient,
      pluginOrchestrator,
      mcpManager,
      toolRegistry,
      systemPromptBuilder,
      toolExecutor,
      logger,
      tracer,
      eventBus
    );

    config = {
      model: 'gpt-5',
      temperature: 0.7,
      maxTokens: 4096,
    };

    // Configure mock response
    mockCopilotClient.queueResponse({
      content: 'Hello! How can I help you?',
      finishReason: 'stop',
    });
  });

  describe('System Prompt Flow', () => {
    it('should build and pass system prompt to Copilot SDK session', async () => {
      // Initialize session
      const initResult = await sessionManager.initialize(config);
      expect(initResult.isSuccess()).toBe(true);

      // Start session
      const startResult = await sessionManager.start();
      expect(startResult.isSuccess()).toBe(true);

      // Verify createSession was called
      expect(mockCopilotClient.wasSessionCreated()).toBe(true);

      // Get the session config that was passed to createSession
      const sessionConfig = mockCopilotClient.getLastSessionConfig();
      expect(sessionConfig).toBeDefined();

      // Verify system prompt was included
      expect(sessionConfig?.systemPrompt).toBeDefined();
      expect(sessionConfig?.systemPrompt).toContain('You are a helpful assistant');
      expect(sessionConfig?.systemPrompt).toContain('Available tools');
      expect(sessionConfig?.systemPrompt).toContain('test_tool');
      expect(sessionConfig?.systemPrompt).toContain('Plugin contributions');
      expect(sessionConfig?.systemPrompt).toContain('Test Plugin');
    });

    it('should complete full lifecycle: initialize → start → sendMessage → stop', async () => {
      // Initialize
      const initResult = await sessionManager.initialize(config);
      expect(initResult.isSuccess()).toBe(true);

      // Start
      const startResult = await sessionManager.start();
      expect(startResult.isSuccess()).toBe(true);

      // Send message
      const messageResult = await sessionManager.sendMessage('Hello');
      expect(messageResult.isSuccess()).toBe(true);
      expect(messageResult.getValue()).toBe('Hello! How can I help you?');

      // Stop
      const stopResult = await sessionManager.stop();
      expect(stopResult.isSuccess()).toBe(true);

      // Verify session was closed
      expect(mockCopilotClient.wasSessionClosed()).toBe(true);
    });

    it('should include tool definitions in system prompt', async () => {
      // Initialize session
      await sessionManager.initialize(config);
      await sessionManager.start();

      // Get session config
      const sessionConfig = mockCopilotClient.getLastSessionConfig();

      // Verify tool definitions are present
      expect(sessionConfig?.systemPrompt).toContain('test_tool');
      expect(sessionConfig?.systemPrompt).toContain('A test tool');
    });

    it('should include plugin contributions in system prompt', async () => {
      // Initialize session
      await sessionManager.initialize(config);
      await sessionManager.start();

      // Get session config
      const sessionConfig = mockCopilotClient.getLastSessionConfig();

      // Verify plugin contributions are present
      expect(sessionConfig?.systemPrompt).toContain('Test Plugin');
      expect(sessionConfig?.systemPrompt).toContain('test functionality');
    });

    it('should fail to start before initialization', async () => {
      // Try to start without initializing
      const startResult = await sessionManager.start();
      expect(startResult.isFailure()).toBe(true);
      expect(startResult.getError().message).toContain('not initialized');
    });

    it('should fail to send message before starting', async () => {
      // Initialize but don't start
      await sessionManager.initialize(config);

      // Try to send message
      const messageResult = await sessionManager.sendMessage('Hello');
      expect(messageResult.isFailure()).toBe(true);
      expect(messageResult.getError().message).toContain('not running');
    });
  });

  describe('Events', () => {
    it('should publish initialization and started events', async () => {
      // Initialize and start
      await sessionManager.initialize(config);
      await sessionManager.start();

      // Get published events
      const events = eventBus.getPublishedEvents();

      // Verify events were published
      const initEvent = events.find((e) => e.eventName === 'agent.initialized');
      expect(initEvent).toBeDefined();

      const startEvent = events.find((e) => e.eventName === 'agent.started');
      expect(startEvent).toBeDefined();
    });
  });
});
