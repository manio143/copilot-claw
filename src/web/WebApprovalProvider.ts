/**
 * WebApprovalProvider - bridges approval requests to WebSocket clients.
 */

import { randomUUID } from 'crypto';
import { IUserApprovalProvider, ApprovalRequest } from '../tools/builtin/IUserApprovalProvider.js';
import { IWebSocketBroadcaster, ServerMessage } from './types.js';
import { ILogger } from '../core/interfaces/ILogger.js';

interface PendingApproval {
  resolve: (approved: boolean) => void;
  timer?: NodeJS.Timeout;
}

export class WebApprovalProvider implements IUserApprovalProvider {
  private readonly pending = new Map<string, PendingApproval>();
  private readonly listeners: Array<(message: ServerMessage) => void> = [];

  constructor(
    private readonly logger: ILogger,
    private readonly timeoutMs?: number
  ) {}

  onApprovalRequest(callback: (message: ServerMessage) => void): void {
    this.listeners.push(callback);
  }

  async requestApproval(request: ApprovalRequest): Promise<boolean> {
    const id = randomUUID();
    const message: ServerMessage = {
      type: 'approval_request',
      id,
      command: request.command,
      args: request.args,
      reason: request.reason,
      kind: request.kind ?? 'exec',
    };

    this.broadcast(message);

    return new Promise<boolean>((resolve) => {
      const timer = this.timeoutMs
        ? setTimeout(() => {
            this.pending.delete(id);
            resolve(false);
          }, this.timeoutMs)
        : undefined;

      this.pending.set(id, { resolve, timer: timer as NodeJS.Timeout });
    });
  }

  handleApprovalResponse(id: string, approved: boolean): boolean {
    const pending = this.pending.get(id);
    if (!pending) {
      this.logger.warn('Received approval response for unknown id', { id });
      return false;
    }

    if (pending.timer) clearTimeout(pending.timer);
    this.pending.delete(id);
    pending.resolve(approved);
    return true;
  }

  bindBroadcaster(broadcaster: IWebSocketBroadcaster): void {
    this.onApprovalRequest((message) => broadcaster.broadcast(message));
  }

  private broadcast(message: ServerMessage): void {
    for (const listener of this.listeners) {
      try {
        listener(message);
      } catch (error) {
        this.logger.warn('Approval request listener failed', {
          error: (error as Error).message,
        });
      }
    }
  }
}
