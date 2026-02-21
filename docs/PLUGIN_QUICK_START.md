# OpenClaw Lite Plugin System - Quick Start Guide

## Overview

OpenClaw Lite now has a **fully functional plugin system** that supports:
- ✅ Automatic plugin discovery on startup
- ✅ Script-based tools (command-line execution)
- ✅ Native tools (TypeScript/JavaScript modules)
- ✅ Batch mode for automation and testing

## Installation

```bash
npm install
npm run build
```

## Plugin Structure

Plugins are discovered automatically from:
- `~/.openclaw-lite/skills/` (default)
- `~/workspace/skills/` (secondary)
- Custom paths via config

### Basic Plugin Layout

```
my-plugin/
├── skill.json          # Plugin manifest (required)
└── SKILL.md            # Instructions (optional)
```

### Example Plugin Manifest

```json
{
  "name": "weather-plugin",
  "version": "1.0.0",
  "description": "Get weather information",
  "author": "Your Name",
  "tools": [
    {
      "type": "script",
      "name": "get_weather",
      "description": "Get current weather for a location",
      "command": ["curl", "-s"],
      "input": "args",
      "output": "json",
      "parameters": {
        "type": "object",
        "properties": {
          "location": {
            "type": "string",
            "description": "City name"
          }
        },
        "required": ["location"]
      }
    }
  ]
}
```

## Tool Types

### Script Tools

Execute command-line programs:

```json
{
  "type": "script",
  "name": "echo",
  "command": ["echo"],
  "input": "args",        // "args" or "stdin"
  "output": "text",       // "text" or "json"
  "parameters": { ... }
}
```

**Input Modes:**
- `args`: Parameters passed as `--key value` arguments
- `stdin`: Parameters sent as JSON via stdin

**Output Formats:**
- `text`: Raw text output (trimmed)
- `json`: Parsed JSON object

### Native Tools

Load TypeScript/JavaScript modules:

```json
{
  "type": "native",
  "name": "calculator",
  "module": "./tools/calculator.js",
  "export": "calculate",   // default: "default"
  "parameters": { ... }
}
```

**Module Requirements:**
- Must export a function matching tool spec
- Function receives parameters object
- Can return value directly or as Promise
- Errors should be thrown (caught automatically)

**Example Module:**

```typescript
// tools/calculator.ts
export async function calculate(params: { expression: string }) {
  return eval(params.expression); // Don't actually use eval!
}
```

## Usage

### List Plugins

```bash
# List all discovered and loaded plugins
node dist/cli.js plugins list
```

**Output:**
```
📦 Loaded Plugins (2):

1. weather-plugin (v1.0.0)
   ID: weather-plugin
   Tools: 1
     - get_weather: Get current weather for a location

2. calculator-plugin (v1.0.0)
   ID: calculator-plugin
   Tools: 2
     - add: Add two numbers
     - multiply: Multiply two numbers
```

### Interactive Mode

```bash
# Start interactive session with plugins loaded
node dist/cli.js start

# Or with specific model
node dist/cli.js start --model claude-sonnet-4.5
```

In interactive mode, the agent can invoke plugin tools automatically.

### Batch Mode (Automation)

```bash
# Process messages from stdin
echo "What's the weather in Paris?" | node dist/cli.js start --batch

# Or from file
node dist/cli.js start --non-interactive < inputs.txt
```

**Use Cases:**
- Automated testing
- CI/CD pipelines
- Performance benchmarks
- Script-based workflows

## Configuration

Edit `config/default.config.json`:

```json
{
  "plugins": {
    "searchPaths": [
      "{SKILLS_DIR}",
      "{HOME}/.openclaw-lite/custom-plugins"
    ],
    "autoDiscover": true,
    "hotReload": {
      "enabled": false,
      "debounceMs": 500,
      "watchPatterns": ["skill.json", "SKILL.md", "*.ts", "*.js"]
    }
  }
}
```

**Options:**
- `searchPaths`: Directories to scan for plugins
- `autoDiscover`: Auto-load plugins on startup (default: true)
- `hotReload.enabled`: Watch for changes and reload (default: false)

## Creating a Plugin

### 1. Create Plugin Directory

```bash
mkdir -p ~/.openclaw-lite/skills/my-plugin
cd ~/.openclaw-lite/skills/my-plugin
```

### 2. Create Manifest

```bash
cat > skill.json << 'EOF'
{
  "name": "my-plugin",
  "version": "1.0.0",
  "description": "My awesome plugin",
  "tools": [
    {
      "type": "script",
      "name": "hello",
      "description": "Say hello",
      "command": ["echo", "Hello from my plugin!"],
      "output": "text",
      "parameters": {
        "type": "object",
        "properties": {}
      }
    }
  ]
}
EOF
```

### 3. Test Plugin

```bash
# Plugin will be auto-discovered on next CLI invocation
node dist/cli.js plugins list

# You should see:
# 1. my-plugin (v1.0.0)
#    Tools: 1
#      - hello: Say hello
```

### 4. Use Plugin (Optional: Add SKILL.md)

```bash
cat > SKILL.md << 'EOF'
# My Plugin

This plugin demonstrates the OpenClaw Lite plugin system.

## Usage

Invoke the `hello` tool to see a greeting.
EOF
```

## Testing

### Unit Tests

```bash
npm test
```

### Integration Tests

```bash
npm test tests/integration/plugin-system.test.ts
```

### Manual Testing

```bash
# Create test plugin
mkdir -p ~/.openclaw-lite/skills/test
echo '{"name":"test","version":"1.0.0","tools":[{"type":"script","name":"date","command":["date"],output":"text","parameters":{"type":"object","properties":{}}}]}' > ~/.openclaw-lite/skills/test/skill.json

# Verify discovery
node dist/cli.js plugins list

# Test batch mode
echo "What time is it?" | node dist/cli.js start --batch
```

## Troubleshooting

### Plugin Not Discovered

**Check:**
1. Is `skill.json` valid JSON?
2. Is plugin in a configured search path?
3. Check logs for validation errors

```bash
# Enable debug logging
OPENCLAW_LOGGING_LEVEL=debug node dist/cli.js plugins list
```

### Tool Not Registered

**Check:**
1. Tool type is "script" or "native"
2. Script tools have `command` array
3. Native tools have `module` path
4. Parameters schema is valid JSON Schema

### Batch Mode Not Working

**Check:**
1. Using `--batch` or `--non-interactive` flag
2. Stdin is not empty (pipe content or use `< file.txt`)
3. Session starts without errors

## Examples

See `tests/integration/plugin-system.test.ts` for working examples of:
- Creating test plugins
- Validating manifests
- Testing tool discovery

## Architecture

```
┌─────────────────────────────────────┐
│   CLI (start, plugins list, etc)   │
└──────────────┬──────────────────────┘
               │
┌──────────────▼──────────────────────┐
│      PluginOrchestrator             │
│  - discoverAndLoadAll()             │
│  - loadPlugin()                     │
│  - listPlugins()                    │
└──────────────┬──────────────────────┘
               │
┌──────────────▼──────────────────────┐
│    PluginToolFactory                │
│  - createTools()                    │
│    ├─ ScriptTool                    │
│    └─ NativeTool                    │
└──────────────┬──────────────────────┘
               │
┌──────────────▼──────────────────────┐
│        ToolRegistry                 │
│  - register()                       │
│  - get()                            │
│  - list()                           │
└─────────────────────────────────────┘
```

## Logging and Observability

OpenClaw Lite provides comprehensive logging for tool execution to help with debugging and monitoring.

### Log Levels

Tool execution is logged at two levels:

**INFO level** - High-level execution events:
```log
[INFO] Invoking tool: get_weather
[INFO] Tool get_weather completed successfully in 234ms
```

**DEBUG level** - Detailed parameters and results:
```log
[DEBUG] Tool parameters: {"location": "London", "units": "metric"}
[DEBUG] Tool result: {"temperature": 15, "condition": "cloudy"}
```

### Example Log Output

When a tool is invoked, you'll see:

```log
[INFO] Agent session started
[INFO] Message received
[INFO] Invoking tool: get_weather
[DEBUG] Tool parameters: {"location":"London","units":"metric"}
[INFO] Tool get_weather completed successfully in 142ms
[DEBUG] Tool result: {"temperature":15,"condition":"cloudy","humidity":75}
[INFO] Agent response sent
```

### Enabling Debug Logging

To see detailed parameter and result logs:

```bash
# Environment variable
export OPENCLAW_LOGGING_LEVEL=debug
node dist/cli.js start

# Or in config
{
  "logging": {
    "level": "debug",
    "file": "~/.openclaw-lite/logs/openclaw.log"
  }
}
```

### Error Logging

Failed tool executions are logged with full context:

```log
[ERROR] Tool get_weather execution failed after 5234ms
  toolName: get_weather
  durationMs: 5234
  errorMessage: "Connection timeout"
```

### Log Files

- Default location: `~/.openclaw-lite/logs/openclaw.log`
- Rotation: Automatic when file exceeds 10MB
- Retention: Last 5 log files kept

## Contributing

When creating plugins:
1. Follow the manifest schema strictly
2. Test tools independently before integration
3. Provide clear descriptions for LLM understanding
4. Document parameters thoroughly
5. Handle errors gracefully

## Support

For issues or questions:
- Check logs: `~/.openclaw-lite/logs/openclaw.log`
- Enable debug mode: `OPENCLAW_LOGGING_LEVEL=debug`
- Review test report: `docs/testing/COMPREHENSIVE_TEST_REPORT.md`
- Create GitHub issue with logs and manifest

---

**Plugin System Status:** ✅ Fully Functional (v1.0.0)  
**Last Updated:** 2026-02-21  
**Contributors:** OpenClaw Team
