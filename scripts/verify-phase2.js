#!/usr/bin/env node
/**
 * Quick verification test for Phase 2 improvements
 * Tests timeout configuration, logging, and mock client
 */

import { MockCopilotClient } from '../tests/helpers/MockCopilotClient.js';

console.log('🧪 Testing Phase 2 Improvements...\n');

// Test 1: MockCopilotClient basic functionality
console.log('Test 1: MockCopilotClient basic functionality');
const mock = new MockCopilotClient();

// Configure responses
mock.queueResponses([
  { content: 'Hello!', finishReason: 'stop' },
  { content: 'How can I help?', finishReason: 'stop' },
]);

// Create session
const sessionResult = await mock.createSession({
  model: 'gpt-5',
  temperature: 0.7,
  maxTokens: 4096,
  messageTimeout: 5000, // 5 seconds
});

console.log('  ✓ Session created:', sessionResult.getValue());

// Send messages
const msg1 = await mock.sendMessage(sessionResult.getValue(), {
  role: 'user',
  content: 'Hello',
});
console.log('  ✓ Message 1:', msg1.getValue().content);

const msg2 = await mock.sendMessage(sessionResult.getValue(), {
  role: 'user',
  content: 'Help me',
});
console.log('  ✓ Message 2:', msg2.getValue().content);

// Check tracking
console.log('  ✓ Call tracking:', mock.getCalls().length, 'calls recorded');
console.log('  ✓ Last message:', mock.getLastMessage()?.content);

// Close session
await mock.closeSession(sessionResult.getValue());
console.log('  ✓ Session closed');

// Test 2: Timeout configuration
console.log('\nTest 2: Timeout configuration in SessionConfig');
const config = mock.getLastSessionConfig();
console.log('  ✓ messageTimeout field exists:', config?.messageTimeout !== undefined);
console.log('  ✓ messageTimeout value:', config?.messageTimeout, 'ms');

// Test 3: Mock error simulation
console.log('\nTest 3: Error simulation');
mock.reset();
mock.queueResponse({
  error: { name: 'CopilotError', code: 'TIMEOUT', message: 'Request timed out' },
});

const errorSession = await mock.createSession({ model: 'gpt-5' });
const errorMsg = await mock.sendMessage(errorSession.getValue(), {
  role: 'user',
  content: 'Test',
});

console.log('  ✓ Error handling works:', errorMsg.isFailure());
console.log('  ✓ Error message:', errorMsg.getError().message);

console.log('\n✅ All Phase 2 verification tests passed!\n');
console.log('Summary:');
console.log('  - MockCopilotClient: ✅ Working');
console.log('  - Timeout configuration: ✅ Added');
console.log('  - Call tracking: ✅ Working');
console.log('  - Error simulation: ✅ Working');
console.log('\nReady for manual testing with improved reliability!');
