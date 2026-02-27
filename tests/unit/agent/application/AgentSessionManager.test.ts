/**
 * AgentSessionManager Unit Tests
 */

import { AgentSessionManager } from '../../../../src/agent/application/AgentSessionManager.js';
import { IWorkspaceInstructionLoader } from '../../../../src/agent/domain/interfaces/IWorkspaceInstructionLoader.js';
import { IToolExecutor } from '../../../../src/agent/domain/interfaces/IToolExecutor.js';
import { IToolRegistry } from '../../../../src/tools/domain/interfaces/IToolRegistry.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { ITracer } from '../../../../src/core/interfaces/ITracer.js';
import * as fsMock from 'fs/promises';
import { IEventBus } from '../../../../src/core/interfaces/IEventBus.js';
import { Result } from '../../../../src/core/types/Result.js';
import { ICopilotClient } from '../../../../src/agent/domain/interfaces/ICopilotClient.js';
import { StreamingEvent, ToolEvent } from '../../../../src/agent/domain/events/StreamingEvents.js';

jest.mock('fs/promises', () => ({
  readFile: jest.fn(),
  writeFile: jest.fn(),
  mkdir: jest.fn(),
  unlink: jest.fn(),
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
      abortSession: jest.fn().mockResolvedValue(Result.ok(undefined)),
      registerStreamingCallback: jest.fn(),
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

  describe('streaming callbacks', () => {
    it('should forward streaming events', async () => {
      let streamingCallback: ((event: StreamingEvent | ToolEvent) => void) | undefined;
      (mockCopilotClient.registerStreamingCallback as jest.Mock).mockImplementation(
        (_sessionId: string, cb: (event: StreamingEvent | ToolEvent) => void) => {
          streamingCallback = cb;
        }
      );

      await manager.initialize({ model: 'gpt-5' });
      await manager.start();

      const handler = jest.fn();
      manager.onStreamingEvent(handler);

      const event: StreamingEvent = { type: 'delta', messageId: 'msg-1', content: 'hi' };
      streamingCallback?.(event);

      expect(handler).toHaveBeenCalledWith(event);
    });

    it('should forward tool events', async () => {
      let streamingCallback: ((event: StreamingEvent | ToolEvent) => void) | undefined;
      (mockCopilotClient.registerStreamingCallback as jest.Mock).mockImplementation(
        (_sessionId: string, cb: (event: StreamingEvent | ToolEvent) => void) => {
          streamingCallback = cb;
        }
      );

      await manager.initialize({ model: 'gpt-5' });
      await manager.start();

      const handler = jest.fn();
      manager.onToolEvent(handler);

      const event: ToolEvent = { type: 'tool_start', callId: 'call-1', name: 'exec', args: { command: 'ls' } };
      streamingCallback?.(event);

      expect(handler).toHaveBeenCalledWith(event);
    });
  });

  describe('abort', () => {
    it('should delegate to CopilotClient.abortSession', async () => {
      await manager.initialize({ model: 'gpt-5' });
      await manager.start();

      const result = await manager.abort();

      expect(result.isSuccess()).toBe(true);
      expect(mockCopilotClient.abortSession).toHaveBeenCalledWith('test-session-id');
    });
  });

  describe('/new command', () => {
    beforeEach(async () => {
      // Ensure a clean, running session before each /new test
      (fsMock.unlink as jest.Mock).mockResolvedValue(undefined);
      await manager.initialize({ model: 'gpt-5' });
      await manager.start();
      // Give the second createSession call a distinct ID
      (mockCopilotClient.createSession as jest.Mock).mockResolvedValue(
        Result.ok('fresh-session-id')
      );
    });

    it('should return a confirmation message', async () => {
      const result = await manager.sendMessage('/new');
      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toContain('New session started');
    });

    it('should close the old Copilot session', async () => {
      await manager.sendMessage('/new');
      expect(mockCopilotClient.closeSession).toHaveBeenCalledWith('test-session-id');
    });

    it('should create a brand-new Copilot session', async () => {
      const callsBefore = (mockCopilotClient.createSession as jest.Mock).mock.calls.length;
      await manager.sendMessage('/new');
      expect(mockCopilotClient.createSession).toHaveBeenCalledTimes(callsBefore + 1);
    });

    it('should delete the persisted session file', async () => {
      await manager.sendMessage('/new');
      expect(fsMock.unlink).toHaveBeenCalled();
    });

    it('should persist the new session ID after creating it', async () => {
      await manager.sendMessage('/new');
      expect(fsMock.writeFile).toHaveBeenCalledWith(
        expect.stringContaining('session.json'),
        expect.stringContaining('fresh-session-id'),
        'utf-8'
      );
    });

    it('should NOT forward /new to Copilot as a message', async () => {
      const sendBefore = (mockCopilotClient.sendMessage as jest.Mock).mock.calls.length;
      await manager.sendMessage('/new');
      expect(mockCopilotClient.sendMessage).toHaveBeenCalledTimes(sendBefore);
    });

    it('should also work case-insensitively and with surrounding whitespace', async () => {
      const result = await manager.sendMessage('  /NEW  ');
      expect(result.isSuccess()).toBe(true);
      expect(result.getValue()).toContain('New session started');
    });

    it('should still handle normal messages after a /new', async () => {
      await manager.sendMessage('/new');
      const result = await manager.sendMessage('Hello after reset');
      expect(result.isSuccess()).toBe(true);
      expect(mockCopilotClient.sendMessage).toHaveBeenCalledTimes(1);
    });
  });
});
