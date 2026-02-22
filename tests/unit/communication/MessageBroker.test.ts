/**
 * Tests for MessageQueue (pure logic) and MessageBroker (integration)
 */

import { MessageQueue } from '../../../src/communication/logic/MessageQueue.js';
import { MessageBroker } from '../../../src/communication/infrastructure/MessageBroker.js';
import type { Message } from '../../../src/communication/domain/Message.js';

const mockLogger = {
  info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn(),
};

function makeMsg(overrides: Partial<Message> = {}): Message {
  return {
    id: Math.random().toString(36),
    from: 'agent-1',
    to: 'agent-2',
    type: 'notification',
    content: 'hello',
    priority: 'normal',
    timestamp: Date.now(),
    ...overrides,
  };
}

describe('MessageQueue', () => {
  it('should enqueue and dequeue in FIFO order', () => {
    const q = new MessageQueue();
    q.enqueue(makeMsg({ content: 'first' }));
    q.enqueue(makeMsg({ content: 'second' }));

    expect(q.dequeue()!.content).toBe('first');
    expect(q.dequeue()!.content).toBe('second');
    expect(q.dequeue()).toBeUndefined();
  });

  it('should respect priority ordering', () => {
    const q = new MessageQueue();
    q.enqueue(makeMsg({ priority: 'low', content: 'low' }));
    q.enqueue(makeMsg({ priority: 'normal', content: 'normal' }));
    q.enqueue(makeMsg({ priority: 'urgent', content: 'urgent' }));
    q.enqueue(makeMsg({ priority: 'high', content: 'high' }));

    expect(q.dequeue()!.content).toBe('urgent');
    expect(q.dequeue()!.content).toBe('high');
    expect(q.dequeue()!.content).toBe('normal');
    expect(q.dequeue()!.content).toBe('low');
  });

  it('should maintain FIFO within same priority', () => {
    const q = new MessageQueue();
    q.enqueue(makeMsg({ priority: 'high', content: 'first-high' }));
    q.enqueue(makeMsg({ priority: 'high', content: 'second-high' }));

    expect(q.dequeue()!.content).toBe('first-high');
    expect(q.dequeue()!.content).toBe('second-high');
  });

  it('should reject when full', () => {
    const q = new MessageQueue({ maxSize: 2 });
    expect(q.enqueue(makeMsg())).toBe(true);
    expect(q.enqueue(makeMsg())).toBe(true);
    expect(q.enqueue(makeMsg())).toBe(false);
    expect(q.isFull).toBe(true);
  });

  it('should drain all messages', () => {
    const q = new MessageQueue();
    q.enqueue(makeMsg());
    q.enqueue(makeMsg());

    const drained = q.drain();
    expect(drained).toHaveLength(2);
    expect(q.isEmpty).toBe(true);
  });

  it('should peek without removing', () => {
    const q = new MessageQueue();
    q.enqueue(makeMsg({ content: 'peek-me' }));

    expect(q.peek()!.content).toBe('peek-me');
    expect(q.size).toBe(1);
  });

  it('should clear', () => {
    const q = new MessageQueue();
    q.enqueue(makeMsg());
    q.clear();
    expect(q.isEmpty).toBe(true);
  });
});

describe('MessageBroker', () => {
  it('should deliver messages to subscribers', async () => {
    const broker = new MessageBroker(mockLogger as any);
    const received: Message[] = [];

    broker.subscribe('agent-2', (msg: Message) => { received.push(msg); });

    await broker.send(makeMsg({ from: 'agent-1', to: 'agent-2', content: 'hello' }));

    expect(received).toHaveLength(1);
    expect(received[0].content).toBe('hello');
  });

  it('should queue messages when no subscriber', async () => {
    const broker = new MessageBroker(mockLogger as any);

    await broker.send(makeMsg({ to: 'agent-2', content: 'queued' }));

    expect(broker.getQueueSize('agent-2')).toBe(1);
    expect(broker.getPending('agent-2')[0].content).toBe('queued');
  });

  it('should deliver queued messages on subscribe', async () => {
    const broker = new MessageBroker(mockLogger as any);
    const received: Message[] = [];

    await broker.send(makeMsg({ to: 'agent-2', content: 'queued' }));

    broker.subscribe('agent-2', (msg: Message) => { received.push(msg); });

    expect(received).toHaveLength(1);
    expect(received[0].content).toBe('queued');
  });

  it('should send to parent', async () => {
    const broker = new MessageBroker(mockLogger as any);
    const received: Message[] = [];

    broker.registerRelationship('child-1', 'parent-1');
    broker.subscribe('parent-1', (msg: Message) => { received.push(msg); });

    await broker.sendToParent('child-1', 'help!');

    expect(received).toHaveLength(1);
    expect(received[0].content).toBe('help!');
    expect(received[0].from).toBe('child-1');
  });

  it('should track parent-child relationships', () => {
    const broker = new MessageBroker(mockLogger as any);

    broker.registerRelationship('child-1', 'parent-1');
    broker.registerRelationship('child-2', 'parent-1');

    expect(broker.getParent('child-1')).toBe('parent-1');
    expect(broker.getChildren('parent-1')).toEqual(['child-1', 'child-2']);
  });

  it('should broadcast to children', async () => {
    const broker = new MessageBroker(mockLogger as any);
    const received1: Message[] = [];
    const received2: Message[] = [];

    broker.registerRelationship('child-1', 'parent-1');
    broker.registerRelationship('child-2', 'parent-1');
    broker.subscribe('child-1', (msg: Message) => { received1.push(msg); });
    broker.subscribe('child-2', (msg: Message) => { received2.push(msg); });

    await broker.broadcast('parent-1', 'attention all');

    expect(received1).toHaveLength(1);
    expect(received2).toHaveLength(1);
    expect(received1[0].content).toBe('attention all');
  });

  it('should broadcast with filter', async () => {
    const broker = new MessageBroker(mockLogger as any);
    const received1: Message[] = [];
    const received2: Message[] = [];

    broker.registerRelationship('child-1', 'parent-1');
    broker.registerRelationship('child-2', 'parent-1');
    broker.subscribe('child-1', (msg: Message) => { received1.push(msg); });
    broker.subscribe('child-2', (msg: Message) => { received2.push(msg); });

    await broker.broadcast('parent-1', 'only child-1', { agentIds: ['child-1'] });

    expect(received1).toHaveLength(1);
    expect(received2).toHaveLength(0);
  });

  it('should unsubscribe handler', async () => {
    const broker = new MessageBroker(mockLogger as any);
    const received: Message[] = [];
    const handler = (msg: Message) => { received.push(msg); };

    broker.subscribe('agent-1', handler);
    broker.unsubscribe('agent-1', handler);

    await broker.send(makeMsg({ to: 'agent-1' }));

    expect(received).toHaveLength(0);
    expect(broker.getQueueSize('agent-1')).toBe(1); // queued instead
  });

  it('should send to dead letter when queue full', async () => {
    const broker = new MessageBroker(mockLogger as any, {
      queueSize: 1,
      deliveryTimeout: 5000,
      retryAttempts: 3,
    });

    await broker.send(makeMsg({ to: 'agent-1' }));
    await broker.send(makeMsg({ to: 'agent-1' })); // should go to dead letter

    expect(broker.getQueueSize('agent-1')).toBe(1);
    expect(broker.getDeadLetters()).toHaveLength(1);
  });

  it('should handle handler errors gracefully', async () => {
    const broker = new MessageBroker(mockLogger as any);

    broker.subscribe('agent-1', () => { throw new Error('handler boom'); });

    // Should not throw
    await broker.send(makeMsg({ to: 'agent-1' }));

    expect(mockLogger.error).toHaveBeenCalled();
  });

  it('should clear queue', async () => {
    const broker = new MessageBroker(mockLogger as any);

    await broker.send(makeMsg({ to: 'agent-1' }));
    broker.clearQueue('agent-1');

    expect(broker.getQueueSize('agent-1')).toBe(0);
  });
});
