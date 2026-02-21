#!/bin/bash
# Manual verification script for tool invocation logging

set -e

echo "==================================="
echo "Tool Invocation Logging - Manual Test"
echo "==================================="
echo ""

cd "$(dirname "$0")"

# Build the project
echo "Building project..."
npm run build
echo ""

# Create test plugin directory
TEST_PLUGIN_DIR="$HOME/.openclaw-lite/skills/test-logging-plugin"
mkdir -p "$TEST_PLUGIN_DIR"
cp test-logging-plugin/skill.json "$TEST_PLUGIN_DIR/"

echo "Test plugin installed at: $TEST_PLUGIN_DIR"
echo ""

# Run agent in batch mode with test query
echo "==================================="
echo "Running agent with test_echo tool..."
echo "==================================="
echo ""

echo "Expected output:"
echo "  [INFO] Invoking tool: test_echo"
echo "  [INFO] Tool parameters: {\"message\": \"Hello OpenClaw\"}"
echo "  [INFO] Tool test_echo completed successfully in XXXms"
echo "  [DEBUG] Tool result: \"Hello OpenClaw\""
echo ""
echo "Actual output:"
echo "-----------------------------------"

# Run in batch mode
echo "Use the test_echo tool to echo 'Hello OpenClaw'" | node dist/cli.js start --batch

echo "-----------------------------------"
echo ""
echo "✅ Manual test complete!"
echo ""
echo "To see DEBUG logs, run:"
echo "  OPENCLAW_LOGGING_LEVEL=debug node dist/cli.js start --batch"
echo ""
echo "To clean up:"
echo "  rm -rf ~/.openclaw-lite/skills/test-logging-plugin"
