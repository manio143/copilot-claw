/**
 * AgentSessionManager Unit Tests
 */

import { AgentSessionManager } from '../../../../src/agent/application/AgentSessionManager.js';
import { IWorkspaceInstructionLoader } from '../../../../src/agent/domain/interfaces/IWorkspaceInstructionLoader.js';
import { IToolExecutor } from '../../../../src/agent/domain/interfaces/IToolExecutor.js';
import { IToolRegistry } from '../../../../src/tools/domain/interfaces/IToolRegistry.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { ITracer } from '../../../../src/core/interfaces/ITracer.js';
import { IEventBus } from '../../../../src/core/interfaces/IEventBus.js';
import { Result } from '../../../../src/core/types/Result.js';
import { ICopilotClient } from '../../../../src/agent/domain/interfaces/ICopilotClient.js';

jest.mock('fs/promises', () => ({
  readFile: jest.fn(),
  writeFile: jest.fn(),
  mkdir: jest.fn(),
}));

describe('AgentSessionManager', () => {
  let manager: AgentSessionManager;
  let mockCopilotClient: ICopilotClient;
  let mockToolRegistry: IToolRegistry;
  let mockWorkspaceLoader: IWorkspaceInstructionLoader;
  let mockToolExecutor: IToolExecutor;
  let mockLogger: ILogger;
  let mockTracer: ITracer;
  let mockEventBus: IEventBus;

  beforeEach(() => {
    jest.clearAllMocks();

    mockToolRegistry = {
      register: jest.fn().mockResolvedValue(Result.ok(undefined)),
      unregister: jest.fn(),
      get: jest.fn(),
      list: jest.fn().mockResolvedValue(Result.ok([])),
    } as any;

    mockWorkspaceLoader = {
      loadInstructions: jest.fn().mockResolvedValue('Workspace instructions'),
    };

    mockToolExecutor = {
      execute: jest.fn(),
      hasTool: jest.fn(),
      getAvailableTools: jest.fn().mockResolvedValue([]),
    } as any;

    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as any;

    mockTracer = {
      span: jest.fn((name: string, fn: any) =>
        fn({
          setAttribute: jest.fn(),
          addEvent: jest.fn(),
          setStatus: jest.fn(),
        })
      ),
      childSpan: jest.fn(),
    } as any;

    mockEventBus = {
      publish: jest.fn().mockResolvedValue(undefined),
      subscribe: jest.fn(),
      unsubscribe: jest.fn(),
    } as any;

    mockCopilotClient = {
      createSession: jest.fn().mockResolvedValue(Result.ok('test-session-id')),
      resumeSession: jest.fn().mockResolvedValue(Result.ok('test-session-id')),
      closeSession: jest.fn().mockResolvedValue(Result.ok(undefined)),
      sendMessage: jest.fn().mockResolvedValue(Result.ok({
        content: 'Test response',
        finishReason: 'stop',
        toolCalls: [],
      })),
    } as any;

    manager = new AgentSessionManager(
      mockCopilotClient,
      mockToolRegistry,
      mockWorkspaceLoader,
      mockToolExecutor,
      mockLogger,
      mockTracer,
      mockEventBus,
      '/workspace',
      ['SOUL.md', 'AGENTS.md'],
      [],
      [],
      undefined
    );
  });

  describe('initialize', () => {
    it('should load workspace instructions and publish initialized event', async () => {
      const result = await manager.initialize({
        model: 'gpt-5',
        temperature: 0.7,
      });

      expect(result.isSuccess()).toBe(true);
      expect(mockWorkspaceLoader.loadInstructions).toHaveBeenCalledWith(
        '/workspace',
        ['SOUL.md', 'AGENTS.md']
      );
      expect(mockEventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({ eventName: 'agent.initialized' })
      );
    });
  });

  describe('start', () => {
    it('should create a Copilot session after initialization', async () => {
      await manager.initialize({ model: 'gpt-5' });

      const result = await manager.start();

      expect(result.isSuccess()).toBe(true);
      expect(mockCopilotClient.createSession).toHaveBeenCalled();
    });
  });
});
