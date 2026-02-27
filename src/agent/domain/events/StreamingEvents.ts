export type StreamingEvent =
  | { type: 'delta'; messageId: string; content: string }
  | { type: 'reasoning_delta'; reasoningId: string; content: string }
  | { type: 'reasoning'; content: string };

export type ToolEvent =
  | { type: 'tool_start'; callId: string; name: string; args?: unknown }
  | { type: 'tool_progress'; callId: string; message: string }
  | { type: 'tool_complete'; callId: string; name: string; success: boolean; result?: string }
  | { type: 'tool_permission'; action: 'allowed' | 'blocked'; reason: string; kind: string };
