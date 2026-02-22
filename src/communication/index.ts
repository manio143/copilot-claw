// Communication module public API

// Domain
export type { Message, MessagePriority, MessageType, MessageHandler, AgentFilter } from './domain/Message.js';
export { PRIORITY_ORDER } from './domain/Message.js';
export type { IMessageBroker } from './domain/IMessageBroker.js';

// Logic
export { MessageQueue, type QueueConfig } from './logic/MessageQueue.js';

// Infrastructure
export { MessageBroker, type MessageBrokerConfig } from './infrastructure/MessageBroker.js';

// Steering (PBI-3B.2)
export type { ISteeringManager, InjectOptions, PendingInjection } from './domain/ISteeringManager.js';
export { SteeringManager, type SteeringConfig } from './infrastructure/SteeringManager.js';
