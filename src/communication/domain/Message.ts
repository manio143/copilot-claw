/**
 * Message - Core types for agent-to-agent messaging
 * 
 * Pure types, no I/O.
 */

export type MessagePriority = 'low' | 'normal' | 'high' | 'urgent';
export type MessageType = 'request' | 'response' | 'notification' | 'progress' | 'completion';

export interface Message {
  /** Unique message ID */
  id: string;
  /** Sender agent ID */
  from: string;
  /** Recipient: agent ID, 'parent', or 'broadcast' */
  to: string;
  /** Message type */
  type: MessageType;
  /** Message content */
  content: string;
  /** Priority level */
  priority: MessagePriority;
  /** Timestamp (epoch ms) */
  timestamp: number;
  /** Optional metadata */
  metadata?: Record<string, unknown>;
}

export interface AgentFilter {
  /** Filter by agent IDs */
  agentIds?: string[];
  /** Filter by labels */
  labels?: string[];
  /** Exclude specific agent IDs */
  exclude?: string[];
}

export type MessageHandler = (message: Message) => void | Promise<void>;

/**
 * Priority ordering for queue sorting
 */
export const PRIORITY_ORDER: Record<MessagePriority, number> = {
  low: 0,
  normal: 1,
  high: 2,
  urgent: 3,
};
