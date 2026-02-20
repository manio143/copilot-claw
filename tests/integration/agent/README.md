# Agent Integration Tests

End-to-end tests for agent session integration with all Phase 1 components.

## Test Environment

- Uses real components (not mocks) where possible
- Temporary file system for plugins
- In-memory event bus
- File-based tracing

## Test Isolation

Each test creates:
- Isolated temp directory
- Fresh DI container
- Clean bootstrap
- Separate trace directory

## Cleanup

All tests clean up:
- Temp directories
- Container state
- Event subscriptions
- Open connections
