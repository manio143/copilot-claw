/**
 * WebSocket protocol message types for web chat.
 */

export type ClientMessage =
  | { type: 'message'; content: string }
  | { type: 'abort' }
  | { type: 'approval_response'; id: string; approved: boolean };

export type ServerMessage =
  | { type: 'status'; running: boolean; model: string }
  | { type: 'history'; messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }> }
  | { type: 'delta'; messageId: string; content: string }
  | { type: 'reasoning_delta'; reasoningId: string; content: string }
  | { type: 'reasoning'; content: string }
  | { type: 'tool_start'; callId: string; name: string; args?: unknown }
  | { type: 'tool_progress'; callId: string; message: string }
  | { type: 'tool_complete'; callId: string; name: string; success: boolean; result?: string }
  | { type: 'tool_permission'; action: 'allowed' | 'blocked'; reason: string; kind: string }
  | { type: 'approval_request'; id: string; command: string; args: string[]; reason: string; kind: string }
  | { type: 'response'; content: string }
  | { type: 'notification'; content: string; source: string }
  | { type: 'error'; message: string };

export interface IWebSocketBroadcaster {
  broadcast(message: ServerMessage): void;
}
