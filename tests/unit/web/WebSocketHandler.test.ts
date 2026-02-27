import { EventEmitter } from 'events';
import WebSocket from 'ws';
import { WebSocketHandler } from '../../../src/web/WebSocketHandler.js';
import { WebApprovalProvider } from '../../../src/web/WebApprovalProvider.js';
import { IAgentSessionManager } from '../../../src/agent/domain/interfaces/IAgentSessionManager.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { Result } from '../../../src/core/types/Result.js';
import { DomainError } from '../../../src/core/errors/DomainError.js';
import type { StreamingEvent, ToolEvent } from '../../../src/agent/domain/events/StreamingEvents.js';
import type { Message } from '../../../src/agent/domain/interfaces/ICopilotClient.js';

class MockLogger implements ILogger {
  debug = jest.fn();
  info = jest.fn();
  warn = jest.fn();
  error = jest.fn();
}

class FakeWebSocket extends EventEmitter {
  public sent: string[] = [];
  public readyState = WebSocket.OPEN;

  send(data: string): void {
    this.sent.push(data);
  }
}

class MockSessionManager implements IAgentSessionManager {
  private streamingCallback?: (event: StreamingEvent) => void;
  private toolCallback?: (event: ToolEvent) => void;
  private asyncCallback?: (response: string, source?: string) => void;

  initialize: IAgentSessionManager['initialize'] = jest.fn(async () => Result.ok(undefined));
  start: IAgentSessionManager['start'] = jest.fn(async () => Result.ok(undefined));
  stop: IAgentSessionManager['stop'] = jest.fn(async () => Result.ok(undefined));
  sendMessage: IAgentSessionManager['sendMessage'] = jest.fn(async () => Result.ok('final'));
  injectMessage: IAgentSessionManager['injectMessage'] = jest.fn(async () => Result.ok('injected'));
  abort: IAgentSessionManager['abort'] = jest.fn(async () => Result.ok(undefined));
  executeTool: IAgentSessionManager['executeTool'] = jest.fn(async () => Result.ok<unknown, DomainError>(undefined));
  getAvailableTools: IAgentSessionManager['getAvailableTools'] = jest.fn(async () => []);
  setMessageBroker: IAgentSessionManager['setMessageBroker'] = jest.fn();
  getSessionId: IAgentSessionManager['getSessionId'] = jest.fn(() => 'session-id');
  getHistory: IAgentSessionManager['getHistory'] = jest.fn();

  constructor(private readonly running: boolean, private readonly history: Message[]) {
    this.getHistory = jest.fn(async () => Result.ok(history));
  }

  isRunning(): boolean {
    return this.running;
  }

  onAsyncResponse(callback: (response: string, source?: string) => void): void {
    this.asyncCallback = callback;
  }

  onStreamingEvent(callback: (event: StreamingEvent) => void): void {
    this.streamingCallback = callback;
  }

  onToolEvent(callback: (event: ToolEvent) => void): void {
    this.toolCallback = callback;
  }

  emitStreaming(event: StreamingEvent): void {
    this.streamingCallback?.(event);
  }

  emitTool(event: ToolEvent): void {
    this.toolCallback?.(event);
  }

  emitAsync(response: string, source?: string): void {
    this.asyncCallback?.(response, source);
  }
}

const parseSent = (ws: FakeWebSocket): Array<{ type: string; [key: string]: unknown }> => {
  return ws.sent.map((entry) => JSON.parse(entry) as { type: string; [key: string]: unknown });
};

describe('WebSocketHandler', () => {
  let logger: MockLogger;

  beforeEach(() => {
    logger = new MockLogger();
  });

  it('sends status and history on connect', async () => {
    const history: Message[] = [
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'hello' },
    ];
    const manager = new MockSessionManager(true, history);
    const approvalProvider = new WebApprovalProvider(logger);
    const handler = new WebSocketHandler(manager, approvalProvider, logger, 'gpt-5');

    const ws = new FakeWebSocket();
    await handler.handleConnection(ws as unknown as WebSocket);

    const messages = parseSent(ws);
    expect(messages[0]).toMatchObject({ type: 'status', running: true, model: 'gpt-5' });
    expect(messages[1]).toMatchObject({
      type: 'history',
      messages: [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: 'hello' },
      ],
    });
  });

  it('broadcasts streaming and tool events', async () => {
    const manager = new MockSessionManager(true, []);
    const approvalProvider = new WebApprovalProvider(logger);
    const handler = new WebSocketHandler(manager, approvalProvider, logger, 'gpt-5');

    const ws1 = new FakeWebSocket();
    const ws2 = new FakeWebSocket();

    await handler.handleConnection(ws1 as unknown as WebSocket);
    await handler.handleConnection(ws2 as unknown as WebSocket);

    manager.emitStreaming({ type: 'delta', messageId: 'm1', content: 'hi' });
    manager.emitStreaming({ type: 'reasoning', content: 'I am thinking...' });
    manager.emitTool({ type: 'tool_start', callId: 'c1', name: 'exec', args: { cmd: 'ls' } });

    const sent1 = parseSent(ws1);
    const sent2 = parseSent(ws2);

    expect(sent1.some((msg) => msg.type === 'delta')).toBe(true);
    expect(sent1.some((msg) => msg.type === 'reasoning')).toBe(true);
    expect(sent1.some((msg) => msg.type === 'tool_start')).toBe(true);
    expect(sent2.some((msg) => msg.type === 'delta')).toBe(true);
    expect(sent2.some((msg) => msg.type === 'reasoning')).toBe(true);
    expect(sent2.some((msg) => msg.type === 'tool_start')).toBe(true);
  });

  it('broadcasts reasoning event with content', async () => {
    const manager = new MockSessionManager(true, []);
    const approvalProvider = new WebApprovalProvider(logger);
    const handler = new WebSocketHandler(manager, approvalProvider, logger, 'gpt-5');

    const ws = new FakeWebSocket();
    await handler.handleConnection(ws as unknown as WebSocket);

    manager.emitStreaming({ type: 'reasoning', content: 'Step one, step two.' });

    const messages = parseSent(ws);
    const reasoningMsg = messages.find((msg) => msg.type === 'reasoning');
    expect(reasoningMsg).toBeDefined();
    expect(reasoningMsg?.content).toBe('Step one, step two.');
  });

  it('processes user messages and broadcasts response', async () => {
    const manager = new MockSessionManager(true, []);
    const approvalProvider = new WebApprovalProvider(logger);
    const handler = new WebSocketHandler(manager, approvalProvider, logger, 'gpt-5');

    const ws = new FakeWebSocket();
    await handler.handleConnection(ws as unknown as WebSocket);

    ws.emit('message', JSON.stringify({ type: 'message', content: 'hello' }));
    await new Promise((resolve) => setImmediate(resolve));

    expect(manager.sendMessage).toHaveBeenCalledWith('hello');
    const messages = parseSent(ws);
    expect(messages.some((msg) => msg.type === 'response')).toBe(true);
  });

  it('rejects concurrent messages with error', async () => {
    const manager = new MockSessionManager(true, []);
    let resolveSend: ((value: Result<string, Error>) => void) | null = null;
    manager.sendMessage.mockImplementation(
      () => new Promise((resolve) => {
        resolveSend = resolve;
      })
    );

    const approvalProvider = new WebApprovalProvider(logger);
    const handler = new WebSocketHandler(manager, approvalProvider, logger, 'gpt-5');

    const ws = new FakeWebSocket();
    await handler.handleConnection(ws as unknown as WebSocket);

    ws.emit('message', JSON.stringify({ type: 'message', content: 'first' }));
    ws.emit('message', JSON.stringify({ type: 'message', content: 'second' }));

    await new Promise((resolve) => setImmediate(resolve));

    const messages = parseSent(ws);
    expect(messages.some((msg) => msg.type === 'error')).toBe(true);

    resolveSend?.(Result.ok<string, Error>('done'));
  });

  it('routes abort and approval response', async () => {
    const manager = new MockSessionManager(true, []);
    const approvalProvider = new WebApprovalProvider(logger);
    const handler = new WebSocketHandler(manager, approvalProvider, logger, 'gpt-5');

    const ws = new FakeWebSocket();
    await handler.handleConnection(ws as unknown as WebSocket);

    const approvalPromise = approvalProvider.requestApproval({
      command: 'rm -rf /tmp',
      args: ['-rf', '/tmp'],
      reason: 'dangerous',
      kind: 'exec',
    });

    const approvalRequest = parseSent(ws).find((msg) => msg.type === 'approval_request');
    expect(approvalRequest).toBeDefined();

    const approvalId = approvalRequest && typeof approvalRequest.id === 'string'
      ? approvalRequest.id
      : null;
    expect(approvalId).not.toBeNull();

    ws.emit('message', JSON.stringify({ type: 'abort' }));
    ws.emit('message', JSON.stringify({
      type: 'approval_response',
      id: approvalId as string,
      approved: true,
    }));

    await new Promise((resolve) => setImmediate(resolve));

    expect(manager.abort).toHaveBeenCalled();
    await expect(approvalPromise).resolves.toBe(true);
  });
});
