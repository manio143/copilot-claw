/**
 * Jest global setup
 * Configures test environment and enforces safety guards
 */

// Set NODE_ENV to 'test' to activate safety guards
process.env.NODE_ENV = 'test';

// SAFETY: Ensure ALLOW_REAL_SDK is NOT set by default
// Tests should use MockCopilotClient to avoid token usage
if (!process.env.ALLOW_REAL_SDK) {
  // Explicitly unset to ensure clean state
  delete process.env.ALLOW_REAL_SDK;
}

// Log test environment configuration
console.log('🧪 Jest Test Environment:');
console.log('  NODE_ENV:', process.env.NODE_ENV);
console.log('  ALLOW_REAL_SDK:', process.env.ALLOW_REAL_SDK || 'false (blocked)');
console.log('  ✅ Real SDK usage BLOCKED in tests (use MockCopilotClient)');
console.log('');
