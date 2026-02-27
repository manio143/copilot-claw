/**
 * WebSocketHandler - handles WebSocket protocol and session bridging.
 */

import type { RawData } from 'ws';
import WebSocket from 'ws';
import { IAgentSessionManager } from '../agent/index.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { Result } from '../core/types/Result.js';
import type { StreamingEvent, ToolEvent } from '../agent/index.js';
import { WebApprovalProvider } from './WebApprovalProvider.js';
import { ClientMessage, ServerMessage, IWebSocketBroadcaster } from './types.js';

const MESSAGE_BUSY_ERROR = 'Another message is already being processed.';

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null;
};

const parseClientMessage = (raw: string): Result<ClientMessage, Error> => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return Result.fail(new Error('Invalid JSON payload'));
  }

  if (!isRecord(parsed) || typeof parsed.type !== 'string') {
    return Result.fail(new Error('Invalid message format'));
  }

  if (parsed.type === 'message') {
    if (typeof parsed.content !== 'string') {
      return Result.fail(new Error('Invalid message content'));
    }
    return Result.ok({ type: 'message', content: parsed.content });
  }

  if (parsed.type === 'abort') {
    return Result.ok({ type: 'abort' });
  }

  if (parsed.type === 'approval_response') {
    if (typeof parsed.id !== 'string' || typeof parsed.approved !== 'boolean') {
      return Result.fail(new Error('Invalid approval response'));
    }
    return Result.ok({ type: 'approval_response', id: parsed.id, approved: parsed.approved });
  }

  return Result.fail(new Error(`Unknown message type: ${parsed.type}`));
};

const toStringPayload = (data: RawData): string => {
  if (typeof data === 'string') return data;
  if (Buffer.isBuffer(data)) return data.toString('utf-8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf-8');
  return Buffer.from(data).toString('utf-8');
};

export class WebSocketHandler implements IWebSocketBroadcaster {
  private readonly clients = new Set<WebSocket>();
  private processing = false;

  constructor(
    private readonly sessionManager: IAgentSessionManager,
    private readonly approvalProvider: WebApprovalProvider,
    private readonly logger: ILogger,
    private readonly model: string
  ) {
    this.sessionManager.onStreamingEvent((event) => this.handleStreamingEvent(event));
    this.sessionManager.onToolEvent((event) => this.handleToolEvent(event));
    this.sessionManager.onAsyncResponse((response, source) => {
      this.broadcast({
        type: 'notification',
        content: response,
        source: source ?? 'unknown',
      });
    });

    this.approvalProvider.bindBroadcaster(this);
  }

  async handleConnection(ws: WebSocket): Promise<void> {
    this.clients.add(ws);

    ws.on('message', (data) => {
      void this.handleIncomingMessage(ws, toStringPayload(data));
    });

    ws.on('close', () => {
      this.clients.delete(ws);
    });

    ws.on('error', (error) => {
      this.logger.warn('WebSocket error', { error: error.message });
    });

    this.send(ws, {
      type: 'status',
      running: this.sessionManager.isRunning(),
      model: this.model,
    });

    const historyResult = await this.sessionManager.getHistory();
    if (historyResult.isSuccess()) {
      const messages = historyResult.getValue().map((entry) => ({
        role: entry.role,
        content: entry.content,
      }));
      this.send(ws, { type: 'history', messages });
    } else {
      this.send(ws, { type: 'error', message: historyResult.getError().message });
    }
  }

  broadcast(message: ServerMessage): void {
    const payload = JSON.stringify(message);
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    if (ws.readyState !== WebSocket.OPEN) {
      return;
    }
    ws.send(JSON.stringify(message));
  }

  private async handleIncomingMessage(ws: WebSocket, raw: string): Promise<void> {
    const parsed = parseClientMessage(raw);
    if (parsed.isFailure()) {
      this.send(ws, { type: 'error', message: parsed.getError().message });
      return;
    }

    const message = parsed.getValue();

    switch (message.type) {
      case 'message':
        await this.handleUserMessage(ws, message.content);
        break;
      case 'abort':
        await this.handleAbort(ws);
        break;
      case 'approval_response':
        this.handleApprovalResponse(ws, message.id, message.approved);
        break;
      default: {
        const exhaustive: never = message;
        this.logger.warn('Unhandled message type', { type: exhaustive });
      }
    }
  }

  private async handleUserMessage(ws: WebSocket, content: string): Promise<void> {
    if (this.processing) {
      this.send(ws, { type: 'error', message: MESSAGE_BUSY_ERROR });
      return;
    }

    this.processing = true;
    try {
      const result = await this.sessionManager.sendMessage(content);
      if (result.isSuccess()) {
        this.broadcast({ type: 'response', content: result.getValue() });
      } else {
        this.broadcast({ type: 'error', message: result.getError().message });
      }
    } catch (error) {
      this.broadcast({ type: 'error', message: (error as Error).message });
    } finally {
      this.processing = false;
    }
  }

  private async handleAbort(ws: WebSocket): Promise<void> {
    const result = await this.sessionManager.abort();
    if (result.isFailure()) {
      this.send(ws, { type: 'error', message: result.getError().message });
    }
  }

  private handleApprovalResponse(ws: WebSocket, id: string, approved: boolean): void {
    const handled = this.approvalProvider.handleApprovalResponse(id, approved);
    if (!handled) {
      this.send(ws, { type: 'error', message: 'Unknown approval request id' });
    }
  }

  private handleStreamingEvent(event: StreamingEvent): void {
    if (event.type === 'delta') {
      this.broadcast({
        type: 'delta',
        messageId: event.messageId,
        content: event.content,
      });
      return;
    }

    if (event.type === 'reasoning') {
      this.broadcast({
        type: 'reasoning',
        content: event.content,
      });
      return;
    }

    this.broadcast({
      type: 'reasoning_delta',
      reasoningId: event.reasoningId,
      content: event.content,
    });
  }

  private handleToolEvent(event: ToolEvent): void {
    switch (event.type) {
      case 'tool_start':
        this.broadcast({
          type: 'tool_start',
          callId: event.callId,
          name: event.name,
          args: event.args,
        });
        break;
      case 'tool_progress':
        this.broadcast({
          type: 'tool_progress',
          callId: event.callId,
          message: event.message,
        });
        break;
      case 'tool_complete':
        this.broadcast({
          type: 'tool_complete',
          callId: event.callId,
          name: event.name,
          success: event.success,
          result: event.result,
        });
        break;
      case 'tool_permission':
        this.broadcast({
          type: 'tool_permission',
          action: event.action,
          reason: event.reason,
          kind: event.kind,
        });
        break;
      default: {
        const exhaustive: never = event;
        this.logger.warn('Unhandled tool event', { event: exhaustive });
      }
    }
  }
}
