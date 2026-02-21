# Manual Test Plan - OpenClaw Lite v1.0.0-rc1

**Purpose:** Comprehensive manual testing checklist for OpenClaw Lite after Phase 1 completion

**Tester:** Human operator with assistant support  
**Date:** 2026-02-21  
**Prerequisites:** All P0/P1 issues resolved, 1200+ tests passing

---

## Table of Contents

1. [Pre-Test Setup](#pre-test-setup)
2. [Test Environment](#test-environment)
3. [Test Scenarios](#test-scenarios)
   - [TS-01: Build & Installation](#ts-01-build--installation)
   - [TS-02: GitHub Authentication](#ts-02-github-authentication)
   - [TS-03: Basic Agent Session](#ts-03-basic-agent-session)
   - [TS-04: Plugin System](#ts-04-plugin-system)
   - [TS-05: Tool Execution](#ts-05-tool-execution)
   - [TS-06: MCP Integration](#ts-06-mcp-integration)
   - [TS-07: Hot-Reload](#ts-07-hot-reload)
   - [TS-08: Error Handling](#ts-08-error-handling)
   - [TS-09: Tracing & Monitoring](#ts-09-tracing--monitoring)
   - [TS-10: Configuration](#ts-10-configuration)
   - [TS-11: Shutdown & Cleanup](#ts-11-shutdown--cleanup)
4. [Regression Tests](#regression-tests)
5. [Performance Tests](#performance-tests)
6. [Sign-Off](#sign-off)

---

## Pre-Test Setup

### 1. Build the Application

```bash
cd /home/node/.openclaw/workspace/openclaw-lite

# Clean previous builds
rm -rf dist/

# Install dependencies
npm install

# Run full test suite (baseline)
npm test

# Build production artifacts
npm run build

# Verify build succeeded
ls -lh dist/
```

**Expected Output:**
- ✅ All tests passing (1200+ tests)
- ✅ `dist/` directory created
- ✅ `dist/cli.js` exists (entry point)
- ✅ `dist/index.js` exists (library entry)

**Status:** [ ] Pass  [ ] Fail

---

### 2. Create Test Environment

```bash
# Create test workspace
mkdir -p /tmp/openclaw-test
cd /tmp/openclaw-test

# Create config directory
mkdir -p ~/.openclaw-lite/config
mkdir -p ~/.openclaw-lite/plugins
mkdir -p ~/.openclaw-lite/data
```

**Status:** [ ] Pass  [ ] Fail

---

### 3. Verify Prerequisites

- [ ] Node.js v18+ installed (`node --version`)
- [ ] npm v9+ installed (`npm --version`)
- [ ] GitHub account available for authentication
- [ ] Internet connectivity (for GitHub auth + Copilot API)
- [ ] ~1GB free disk space
- [ ] 2GB+ free memory

**Status:** [ ] Pass  [ ] Fail

---

## Test Environment

**System Information:**
- OS: Linux (OpenClaw sandbox)
- Node.js Version: _____
- OpenClaw Lite Version: 1.0.0-rc1
- Test Date: 2026-02-21
- Tester: _____

---

## Test Scenarios

### TS-01: Build & Installation

**Objective:** Verify the application builds correctly and CLI is accessible

#### Test Steps:

1. **Build from source**
   ```bash
   cd /home/node/.openclaw/workspace/openclaw-lite
   npm run build
   ```
   - [ ] Build completes without errors
   - [ ] No TypeScript errors
   - [ ] `dist/` directory populated

2. **Verify CLI executable**
   ```bash
   ./node_modules/.bin/openclaw-lite --help
   ```
   - [ ] Help text displays
   - [ ] Shows available commands: `start`, `plugins`, `config`
   - [ ] Version displayed correctly

3. **Test CLI commands are recognized**
   ```bash
   ./node_modules/.bin/openclaw-lite start --help
   ./node_modules/.bin/openclaw-lite plugins --help
   ./node_modules/.bin/openclaw-lite config --help
   ```
   - [ ] Each command shows specific help text
   - [ ] Options documented
   - [ ] No errors

**Expected Result:** CLI builds successfully and all commands are available

**Actual Result:** _______________

**Status:** [ ] Pass  [ ] Fail  [ ] Blocked

**Notes:** _______________

---

### TS-02: GitHub Authentication

**Objective:** Verify GitHub Copilot SDK authentication flow works correctly

#### Test Steps:

1. **Start agent without existing auth**
   ```bash
   # Clear any existing GitHub auth tokens
   rm -rf ~/.github-copilot-cli/ 2>/dev/null
   
   # Start agent (will trigger device code flow)
   ./node_modules/.bin/openclaw-lite start
   ```
   
2. **Verify device code prompt appears**
   - [ ] Message displayed: "To authenticate, visit: https://github.com/login/device"
   - [ ] Device code shown (format: XXXX-XXXX)
   - [ ] Instructions clear

3. **Complete authentication**
   - [ ] Visit the URL in browser
   - [ ] Enter device code
   - [ ] Approve access for GitHub Copilot
   - [ ] CLI shows "Authentication successful" (or similar)

4. **Verify session starts after auth**
   - [ ] REPL prompt appears (`> `)
   - [ ] No additional auth prompts
   - [ ] Ready to accept input

5. **Test persistent authentication**
   - Exit session (`exit`)
   - Restart: `./node_modules/.bin/openclaw-lite start`
   - [ ] No device code prompt (uses cached token)
   - [ ] Session starts immediately

**Expected Result:** Authentication completes successfully, tokens persist across sessions

**Actual Result:** _______________

**Status:** [ ] Pass  [ ] Fail  [ ] Blocked

**Notes:** _______________

---

### TS-03: Basic Agent Session

**Objective:** Verify basic agent interaction, message handling, and REPL functionality

#### Test Steps:

1. **Start interactive session**
   ```bash
   ./node_modules/.bin/openclaw-lite start
   ```
   - [ ] Session starts successfully
   - [ ] Model displayed (default or specified)
   - [ ] Temperature/max tokens shown
   - [ ] Prompt appears (`> `)

2. **Send simple message**
   ```
   > Hello! What is 2 + 2?
   ```
   - [ ] Agent responds
   - [ ] Response is coherent
   - [ ] No errors logged

3. **Test conversation continuity**
   ```
   > What did I just ask you?
   ```
   - [ ] Agent remembers previous message
   - [ ] Context maintained

4. **Test history command**
   ```
   > history
   ```
   - [ ] Shows conversation history
   - [ ] Displays message count
   - [ ] Shows user/assistant roles

5. **Test model parameter override**
   - Exit session
   - Start with custom model:
     ```bash
     ./node_modules/.bin/openclaw-lite start --model gpt-5 --temperature 0.9
     ```
   - [ ] Custom model displayed in startup message
   - [ ] Temperature shown as 0.9

6. **Test empty input handling**
   ```
   > 
   (press Enter on empty line)
   ```
   - [ ] Prompt returns without error
   - [ ] No crash

7. **Test exit command**
   ```
   > exit
   ```
   - [ ] Session ends gracefully
   - [ ] Message: "Ending session..." or similar
   - [ ] CLI exits cleanly (no hanging)

8. **Test Ctrl+C handling**
   - Start session
   - Press Ctrl+C
   - [ ] Interrupt message shown
   - [ ] Session ends gracefully
   - [ ] No zombie processes (`ps aux | grep openclaw`)

**Expected Result:** Agent session is interactive, maintains context, handles commands properly

**Actual Result:** _______________

**Status:** [ ] Pass  [ ] Fail  [ ] Blocked

**Notes:** _______________

---

### TS-04: Plugin System

**Objective:** Verify plugin discovery, loading, validation, and management

#### Test Steps:

1. **List plugins (initially empty)**
   ```bash
   ./node_modules/.bin/openclaw-lite plugins list
   ```
   - [ ] Command executes without error
   - [ ] Shows "No plugins found" or empty list

2. **Create test plugin**
   ```bash
   mkdir -p ~/.openclaw-lite/plugins/test-plugin
   cat > ~/.openclaw-lite/plugins/test-plugin/manifest.json << 'EOF'
   {
     "id": "test-plugin",
     "name": "Test Plugin",
     "version": "1.0.0",
     "description": "A test plugin",
     "type": "simple",
     "tools": [
       {
         "name": "test_echo",
         "description": "Echo a message",
         "type": "command",
         "command": ["echo", "{{message}}"],
         "parameters": {
           "type": "object",
           "properties": {
             "message": {
               "type": "string",
               "description": "Message to echo"
             }
           },
           "required": ["message"]
         }
       }
     ]
   }
   EOF
   ```
   - [ ] Plugin manifest created

3. **List plugins (should show test plugin)**
   ```bash
   ./node_modules/.bin/openclaw-lite plugins list
   ```
   - [ ] Shows "test-plugin"
   - [ ] Displays name, version, description
   - [ ] Status: loaded/available

4. **Load plugin explicitly**
   ```bash
   ./node_modules/.bin/openclaw-lite plugins load test-plugin
   ```
   - [ ] Plugin loads successfully
   - [ ] Tools registered message shown

5. **Verify plugin validation**
   - Create invalid plugin (bad JSON):
     ```bash
     mkdir -p ~/.openclaw-lite/plugins/bad-plugin
     echo "{ invalid json }" > ~/.openclaw-lite/plugins/bad-plugin/manifest.json
     ```
   - List plugins:
     ```bash
     ./node_modules/.bin/openclaw-lite plugins list
     ```
   - [ ] Invalid plugin not loaded
   - [ ] Error logged (validation failed)
   - [ ] Application doesn't crash

6. **Test plugin with missing required fields**
   ```bash
   mkdir -p ~/.openclaw-lite/plugins/incomplete-plugin
   cat > ~/.openclaw-lite/plugins/incomplete-plugin/manifest.json << 'EOF'
   {
     "id": "incomplete",
     "version": "1.0.0"
   }
   EOF
   ```
   - List plugins
   - [ ] Validation error: missing required fields
   - [ ] Plugin not loaded

7. **Test plugin discovery paths**
   ```bash
   ./node_modules/.bin/openclaw-lite plugins discover
   ```
   - [ ] Shows configured plugin directories
   - [ ] Shows discovered plugins count

**Expected Result:** Plugin system validates manifests, loads valid plugins, rejects invalid ones

**Actual Result:** _______________

**Status:** [ ] Pass  [ ] Fail  [ ] Blocked

**Notes:** _______________

---

### TS-05: Tool Execution

**Objective:** Verify tools can be invoked from the agent and execute correctly

#### Test Steps:

1. **Load test plugin with tool**
   (Use test-plugin from TS-04)

2. **Start agent session and invoke tool**
   ```bash
   ./node_modules/.bin/openclaw-lite start
   ```
   ```
   > Please use the test_echo tool to echo "Hello from OpenClaw!"
   ```
   - [ ] Agent recognizes tool is available
   - [ ] Tool is invoked
   - [ ] Correct output returned: "Hello from OpenClaw!"
   - [ ] Tool call displayed in response

3. **Test tool parameter validation**
   ```
   > Use test_echo without any parameters
   ```
   - [ ] Agent handles missing required parameter
   - [ ] Error message clear
   - [ ] Session doesn't crash

4. **Create command-type tool**
   ```bash
   mkdir -p ~/.openclaw-lite/plugins/system-tools
   cat > ~/.openclaw-lite/plugins/system-tools/manifest.json << 'EOF'
   {
     "id": "system-tools",
     "name": "System Tools",
     "version": "1.0.0",
     "description": "Basic system tools",
     "type": "simple",
     "tools": [
       {
         "name": "get_date",
         "description": "Get current date",
         "type": "command",
         "command": ["date", "+%Y-%m-%d"],
         "parameters": {
           "type": "object",
           "properties": {}
         }
       }
     ]
   }
   EOF
   ```
   
5. **Test command tool execution**
   - Restart agent (to load new plugin)
   - ```
     > What is today's date? Use the get_date tool.
     ```
   - [ ] Tool executes
   - [ ] Returns current date (2026-02-21)
   - [ ] Agent incorporates result in response

6. **Test multiple tool calls in sequence**
   ```
   > First echo "Step 1", then get the date, then echo "Step 2"
   ```
   - [ ] Agent executes multiple tools
   - [ ] Correct order maintained
   - [ ] All results returned

**Expected Result:** Tools execute correctly, parameters validated, results returned to agent

**Actual Result:** _______________

**Status:** [ ] Pass  [ ] Fail  [ ] Blocked

**Notes:** _______________

---

### TS-06: MCP Integration

**Objective:** Verify MCP server integration works (if MCP servers configured)

**Note:** This test requires an MCP server. Skip if no MCP servers available.

#### Test Steps:

1. **Check MCP configuration**
   ```bash
   cat ~/.openclaw-lite/config/config.json
   ```
   - [ ] MCP servers configured
   - [ ] Server paths valid

2. **Create simple MCP plugin manifest**
   ```bash
   mkdir -p ~/.openclaw-lite/plugins/mcp-example
   cat > ~/.openclaw-lite/plugins/mcp-example/manifest.json << 'EOF'
   {
     "id": "mcp-example",
     "name": "MCP Example",
     "version": "1.0.0",
     "description": "Example MCP server integration",
     "type": "mcp",
     "mcpServers": [
       {
         "name": "example-server",
         "command": ["node", "/path/to/mcp-server.js"],
         "transport": "stdio"
       }
     ]
   }
   EOF
   ```
   - [ ] Manifest created

3. **Start agent and verify MCP connection**
   ```bash
   ./node_modules/.bin/openclaw-lite start
   ```
   - [ ] MCP server starts
   - [ ] Connection established (check logs)
   - [ ] Tools from MCP server available

4. **Test MCP tool invocation**
   ```
   > List available tools from the MCP server
   ```
   - [ ] MCP tools listed
   - [ ] Tools can be invoked

5. **Test MCP server crash handling**
   - Kill MCP server process externally: `pkill -9 -f mcp-server`
   - Send message to agent
   - [ ] Agent detects disconnection
   - [ ] Automatic reconnection attempted
   - [ ] Error handled gracefully

**Expected Result:** MCP servers integrate seamlessly, handle failures gracefully

**Actual Result:** _______________

**Status:** [ ] Pass  [ ] Fail  [ ] Blocked  [ ] Skipped (no MCP server)

**Notes:** _______________

---

### TS-07: Hot-Reload

**Objective:** Verify plugin hot-reload works during active sessions

#### Test Steps:

1. **Enable hot-reload in config**
   ```bash
   cat > ~/.openclaw-lite/config/config.json << 'EOF'
   {
     "plugins": {
       "autoLoad": true,
       "watchForChanges": true
     },
     "agent": {
       "model": {
         "defaultModel": "gpt-5",
         "availableModels": ["gpt-5"],
         "temperature": 0.7,
         "maxTokens": 4096
       }
     }
   }
   EOF
   ```

2. **Start agent session**
   ```bash
   ./node_modules/.bin/openclaw-lite start
   ```

3. **Modify plugin while session active**
   - In another terminal:
     ```bash
     # Add a new tool to test-plugin
     cat > ~/.openclaw-lite/plugins/test-plugin/manifest.json << 'EOF'
     {
       "id": "test-plugin",
       "name": "Test Plugin",
       "version": "1.0.1",
       "description": "Updated test plugin",
       "type": "simple",
       "tools": [
         {
           "name": "test_echo",
           "description": "Echo a message",
           "type": "command",
           "command": ["echo", "{{message}}"],
           "parameters": {
             "type": "object",
             "properties": {
               "message": { "type": "string", "description": "Message to echo" }
             },
             "required": ["message"]
           }
         },
         {
           "name": "test_reverse",
           "description": "Reverse a string",
           "type": "command",
           "command": ["echo", "{{text}}", "|", "rev"],
           "parameters": {
             "type": "object",
             "properties": {
               "text": { "type": "string", "description": "Text to reverse" }
             },
             "required": ["text"]
           }
         }
       ]
     }
     EOF
     ```
   
4. **Verify hot-reload in running session**
   - In agent session:
     ```
     > Use the test_reverse tool to reverse "Hello"
     ```
   - [ ] New tool available without restart
   - [ ] Tool executes correctly
   - [ ] Returns "olleH"

5. **Test plugin deletion**
   - Delete plugin:
     ```bash
     rm -rf ~/.openclaw-lite/plugins/test-plugin
     ```
   - In agent session:
     ```
     > Try to use test_echo
     ```
   - [ ] Tool no longer available
   - [ ] Error message indicates tool removed
   - [ ] Session doesn't crash

6. **Test rapid changes (debouncing)**
   - Create and modify plugin 5 times quickly:
     ```bash
     for i in {1..5}; do
       cat > ~/.openclaw-lite/plugins/test-plugin/manifest.json << EOF
     {
       "id": "test-plugin",
       "version": "1.0.$i",
       "name": "Test Plugin v$i",
       "description": "Test",
       "type": "simple",
       "tools": []
     }
     EOF
       sleep 0.2
     done
     ```
   - Check agent logs
   - [ ] Only 1-2 reload events triggered (debounced)
   - [ ] Final version loaded correctly

**Expected Result:** Hot-reload works seamlessly, handles edge cases, debounces rapid changes

**Actual Result:** _______________

**Status:** [ ] Pass  [ ] Fail  [ ] Blocked

**Notes:** _______________

---

### TS-08: Error Handling

**Objective:** Verify error handling is robust and doesn't crash the application

#### Test Steps:

1. **Test invalid tool invocation**
   - Start agent
   - ```
     > Invoke a tool that doesn't exist: "nonexistent_tool"
     ```
   - [ ] Error message displayed
   - [ ] Agent suggests alternatives or asks for clarification
   - [ ] Session continues normally

2. **Test tool execution failure**
   - Create failing tool:
     ```bash
     mkdir -p ~/.openclaw-lite/plugins/failing-tool
     cat > ~/.openclaw-lite/plugins/failing-tool/manifest.json << 'EOF'
     {
       "id": "failing-tool",
       "name": "Failing Tool",
       "version": "1.0.0",
       "description": "Tool that always fails",
       "type": "simple",
       "tools": [
         {
           "name": "fail_always",
           "description": "Always fails",
           "type": "command",
           "command": ["false"],
           "parameters": { "type": "object", "properties": {} }
         }
       ]
     }
     EOF
     ```
   - Restart agent
   - ```
     > Use the fail_always tool
     ```
   - [ ] Tool execution fails
   - [ ] Error captured and returned to agent
   - [ ] Agent handles gracefully
   - [ ] Session continues

3. **Test network failure simulation**
   - Start agent
   - Disconnect network (if possible) or kill Copilot API connection
   - Send message
   - [ ] Timeout error caught
   - [ ] Retry attempted (if configured)
   - [ ] Clear error message to user
   - [ ] Session can recover when network restored

4. **Test malformed configuration**
   - Create bad config:
     ```bash
     echo "{ bad json }" > ~/.openclaw-lite/config/config.json
     ```
   - Try to start agent:
     ```bash
     ./node_modules/.bin/openclaw-lite start
     ```
   - [ ] Clear error message: "Invalid configuration"
   - [ ] Suggests fix or uses defaults
   - [ ] Application doesn't crash

5. **Test file system errors**
   - Remove read permissions on plugin directory:
     ```bash
     chmod 000 ~/.openclaw-lite/plugins/test-plugin
     ```
   - Start agent
   - [ ] Plugin load fails gracefully
   - [ ] Error logged
   - [ ] Other plugins still load

**Expected Result:** All errors handled gracefully, no crashes, clear error messages

**Actual Result:** _______________

**Status:** [ ] Pass  [ ] Fail  [ ] Blocked

**Notes:** _______________

---

### TS-09: Tracing & Monitoring

**Objective:** Verify tracing system works and sampling reduces overhead

#### Test Steps:

1. **Check default tracing config**
   ```bash
   cat ~/.openclaw-lite/config/config.json
   ```
   - [ ] Tracing section present
   - [ ] Sampling rate configured (should be 0.1 for production)

2. **Enable console tracing**
   ```bash
   cat > ~/.openclaw-lite/config/config.json << 'EOF'
   {
     "tracing": {
       "enabled": true,
       "provider": "console",
       "samplingRate": 1.0
     },
     "logging": {
       "level": "debug"
     },
     "agent": {
       "model": {
         "defaultModel": "gpt-5",
         "availableModels": ["gpt-5"],
         "temperature": 0.7,
         "maxTokens": 4096
       }
     }
   }
   EOF
   ```

3. **Start agent with tracing enabled**
   ```bash
   ./node_modules/.bin/openclaw-lite start
   ```
   - [ ] Trace output visible in console/logs
   - [ ] Spans created for operations
   - [ ] Parent-child relationships visible

4. **Send message and verify traces**
   ```
   > Hello, test tracing
   ```
   - [ ] Trace spans logged for:
     - Message received
     - Copilot SDK call
     - Response processing
   - [ ] Trace IDs present
   - [ ] Timing information included

5. **Test sampling configuration**
   - Update config to 10% sampling:
     ```json
     "samplingRate": 0.1
     ```
   - Restart agent
   - Send 10 messages
   - [ ] Approximately 1 trace logged (sampled)
   - [ ] Performance improved (lower overhead)

6. **Verify OpenTelemetry export (if configured)**
   - Configure Jaeger/OTLP endpoint
   - Send messages
   - Check Jaeger UI
   - [ ] Traces exported correctly
   - [ ] Spans visualized in UI

**Expected Result:** Tracing works, sampling reduces overhead, traces are complete

**Actual Result:** _______________

**Status:** [ ] Pass  [ ] Fail  [ ] Blocked

**Notes:** _______________

---

### TS-10: Configuration

**Objective:** Verify configuration system works and validates inputs

#### Test Steps:

1. **Show current config**
   ```bash
   ./node_modules/.bin/openclaw-lite config show
   ```
   - [ ] Configuration displayed
   - [ ] All sections present (agent, plugins, logging, tracing)
   - [ ] Values are correct

2. **Test config validation**
   ```bash
   cat > ~/.openclaw-lite/config/config.json << 'EOF'
   {
     "agent": {
       "model": {
         "defaultModel": "invalid-model",
         "availableModels": ["gpt-5"],
         "temperature": 1.5,
         "maxTokens": -100
       }
     }
   }
   EOF
   ```
   - Start agent:
     ```bash
     ./node_modules/.bin/openclaw-lite start
     ```
   - [ ] Validation errors shown
   - [ ] Temperature must be 0.0-1.0
   - [ ] Max tokens must be positive
   - [ ] Model must be in available models

3. **Test config paths**
   ```bash
   ./node_modules/.bin/openclaw-lite config paths
   ```
   - [ ] Shows config directory
   - [ ] Shows plugins directory
   - [ ] Shows data directory
   - [ ] Paths are correct for platform

4. **Test environment variable overrides**
   ```bash
   OPENCLAW_MODEL=gpt-5 ./node_modules/.bin/openclaw-lite start
   ```
   - [ ] Model override applied
   - [ ] Environment variable takes precedence over config file

**Expected Result:** Configuration loads correctly, validates inputs, supports overrides

**Actual Result:** _______________

**Status:** [ ] Pass  [ ] Fail  [ ] Blocked

**Notes:** _______________

---

### TS-11: Shutdown & Cleanup

**Objective:** Verify graceful shutdown, resource cleanup, no memory leaks

#### Test Steps:

1. **Test normal shutdown**
   - Start agent
   - Load several plugins
   - Send a few messages
   - Exit normally: `exit`
   - [ ] Session ends cleanly
   - [ ] Cleanup message shown
   - [ ] No error logs

2. **Verify no zombie processes**
   ```bash
   ps aux | grep openclaw
   ps aux | grep node | grep openclaw
   ```
   - [ ] No openclaw processes running after exit
   - [ ] No orphaned child processes (MCP servers, tools)

3. **Test SIGTERM handling**
   - Start agent in background:
     ```bash
     ./node_modules/.bin/openclaw-lite start &
     PID=$!
     ```
   - Send SIGTERM:
     ```bash
     kill -TERM $PID
     ```
   - [ ] Process exits gracefully (within 5 seconds)
   - [ ] Cleanup handlers run
   - [ ] No "killed" message (clean exit)

4. **Test SIGINT (Ctrl+C) handling**
   - Start agent
   - Press Ctrl+C
   - [ ] Interrupt message shown
   - [ ] Session ends gracefully
   - [ ] No stack trace or errors

5. **Test cleanup of temporary resources**
   - Start agent
   - Execute tools that create temp files
   - Exit
   - Check temp directory:
     ```bash
     ls /tmp | grep openclaw
     ```
   - [ ] Temporary files cleaned up
   - [ ] No leftover resources

6. **Test memory leak detection**
   - Start agent
   - Send 100 messages in a loop (script this)
   - Monitor memory usage:
     ```bash
     ps aux | grep openclaw | awk '{print $6}'
     ```
   - [ ] Memory usage stable (not growing unbounded)
   - [ ] Heap size reasonable (< 500MB for 100 messages)

7. **Test file handle cleanup**
   - Start agent with multiple plugins
   - Check open file descriptors:
     ```bash
     lsof -p $(pgrep -f openclaw-lite) | wc -l
     ```
   - Exit agent
   - [ ] File descriptors released
   - [ ] No file handle leaks

**Expected Result:** Shutdown is graceful, all resources cleaned up, no leaks

**Actual Result:** _______________

**Status:** [ ] Pass  [ ] Fail  [ ] Blocked

**Notes:** _______________

---

## Regression Tests

**Purpose:** Verify that Phase 1 changes didn't break existing functionality

### RT-01: Automated Test Suite

```bash
cd /home/node/.openclaw/workspace/openclaw-lite
npm test
```

- [ ] All 1200+ tests passing
- [ ] No new test failures
- [ ] No flaky tests (run 3 times)

**Status:** [ ] Pass  [ ] Fail

---

### RT-02: Type Safety

```bash
npm run type-check
```

- [ ] Zero TypeScript errors
- [ ] No `any` types in production code

**Status:** [ ] Pass  [ ] Fail

---

### RT-03: Linting

```bash
npm run lint
```

- [ ] Zero lint errors in production code
- [ ] Test-only warnings acceptable

**Status:** [ ] Pass  [ ] Fail

---

### RT-04: Build Artifacts

```bash
npm run build
ls -lh dist/
```

- [ ] Build succeeds
- [ ] All expected files present
- [ ] Reasonable bundle size (< 10MB)

**Status:** [ ] Pass  [ ] Fail

---

## Performance Tests

### PT-01: Startup Time

```bash
time ./node_modules/.bin/openclaw-lite start --help
```

**Expected:** < 2 seconds

**Actual:** _____ seconds

**Status:** [ ] Pass  [ ] Fail

---

### PT-02: Tool Execution Latency

- Start agent
- Invoke simple tool (echo)
- Measure time from invocation to result

**Expected:** < 500ms for simple commands

**Actual:** _____ ms

**Status:** [ ] Pass  [ ] Fail

---

### PT-03: Plugin Loading Time

```bash
# Load 10 plugins
time ./node_modules/.bin/openclaw-lite plugins list
```

**Expected:** < 1 second for 10 plugins

**Actual:** _____ seconds

**Status:** [ ] Pass  [ ] Fail

---

### PT-04: Tracing Overhead

- Run with tracing enabled (100% sampling)
- Send 10 messages
- Measure latency

- Run with tracing disabled
- Send 10 messages
- Measure latency

**Expected:** < 10% overhead with tracing

**Overhead:** _____ %

**Status:** [ ] Pass  [ ] Fail

---

## Sign-Off

### Test Summary

- **Total Test Scenarios:** 11 (TS-01 to TS-11)
- **Passed:** _____
- **Failed:** _____
- **Blocked:** _____
- **Skipped:** _____

### Regression Test Summary

- **RT-01 (Unit Tests):** [ ] Pass  [ ] Fail
- **RT-02 (Type Check):** [ ] Pass  [ ] Fail
- **RT-03 (Lint):** [ ] Pass  [ ] Fail
- **RT-04 (Build):** [ ] Pass  [ ] Fail

### Performance Test Summary

- **PT-01 (Startup):** [ ] Pass  [ ] Fail
- **PT-02 (Tool Latency):** [ ] Pass  [ ] Fail
- **PT-03 (Plugin Load):** [ ] Pass  [ ] Fail
- **PT-04 (Tracing Overhead):** [ ] Pass  [ ] Fail

### Critical Issues Found

1. _____________________
2. _____________________
3. _____________________

### Non-Critical Issues Found

1. _____________________
2. _____________________
3. _____________________

### Production Readiness Assessment

**Overall Grade:** _____ (A+, A, A-, B+, B, etc.)

**Production Readiness Score:** _____ / 10

**Recommendation:**
- [ ] **APPROVE FOR PRODUCTION** - All critical tests passed
- [ ] **APPROVE WITH CONDITIONS** - Minor issues to address
- [ ] **DO NOT DEPLOY** - Critical issues found

**Conditions (if any):** _____________________

### Sign-Off

**Tester:** _____________________  
**Date:** _____________________  
**Signature:** _____________________

---

## Appendix: Known Limitations

_(Document any known issues or limitations discovered during testing)_

1. _____________________
2. _____________________
3. _____________________

---

## Appendix: Test Environment Details

```bash
# System information
uname -a

# Node.js version
node --version

# npm version
npm --version

# OpenClaw Lite version
./node_modules/.bin/openclaw-lite --version

# Disk space
df -h

# Memory
free -h
```

---

**End of Manual Test Plan**
