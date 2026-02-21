# Quick Test Checklist - OpenClaw Lite v1.0.0-rc1

**Date:** 2026-02-21  
**Tester:** _____  
**Time Started:** _____

---

## Pre-Flight ✈️

- [ ] P1 agent completed successfully
- [ ] `npm test` → All tests passing (1200+)
- [ ] `npm run build` → Clean build
- [ ] `dist/cli.js` exists

---

## Critical Path Tests (30 min) 🔥

### 1. Authentication (5 min)
```bash
./node_modules/.bin/openclaw-lite start
```
- [ ] Device code prompt appears
- [ ] Auth flow completes
- [ ] Session starts
- [ ] Re-auth works (cached token)

### 2. Basic Agent (5 min)
```
> Hello! What is 2 + 2?
> What did I just ask you?
> history
> exit
```
- [ ] Agent responds coherently
- [ ] Context maintained
- [ ] History shows messages
- [ ] Exit clean

### 3. Plugin System (5 min)
```bash
# Create test plugin
mkdir -p ~/.openclaw-lite/plugins/test-plugin
cat > ~/.openclaw-lite/plugins/test-plugin/manifest.json << 'EOF'
{
  "id": "test-plugin",
  "name": "Test Plugin",
  "version": "1.0.0",
  "description": "Test",
  "type": "simple",
  "tools": [{
    "name": "test_echo",
    "description": "Echo",
    "type": "command",
    "command": ["echo", "{{message}}"],
    "parameters": {
      "type": "object",
      "properties": {
        "message": {"type": "string", "description": "Message"}
      },
      "required": ["message"]
    }
  }]
}
EOF

./node_modules/.bin/openclaw-lite plugins list
```
- [ ] Plugin discovered
- [ ] Manifest valid
- [ ] Tools registered

### 4. Tool Execution (5 min)
```bash
./node_modules/.bin/openclaw-lite start
```
```
> Use test_echo to echo "Hello OpenClaw!"
```
- [ ] Tool invoked
- [ ] Correct output
- [ ] Result returned to agent

### 5. Hot-Reload (5 min)
- Start agent (keep running)
- In another terminal:
  ```bash
  # Modify plugin
  cat > ~/.openclaw-lite/plugins/test-plugin/manifest.json << 'EOF'
  {
    "id": "test-plugin",
    "version": "1.0.1",
    "name": "Test Plugin Updated",
    "description": "Test",
    "type": "simple",
    "tools": [{
      "name": "test_echo",
      "description": "Echo",
      "type": "command",
      "command": ["echo", "UPDATED:", "{{message}}"],
      "parameters": {
        "type": "object",
        "properties": {
          "message": {"type": "string", "description": "Message"}
        },
        "required": ["message"]
      }
    }]
  }
  EOF
  ```
- Back in agent:
  ```
  > Use test_echo to echo "test"
  ```
- [ ] Hot-reload triggered
- [ ] Updated tool works
- [ ] Output shows "UPDATED: test"

### 6. Shutdown (5 min)
- Start agent
- Press Ctrl+C
- [ ] Graceful shutdown
- [ ] No errors
- [ ] No zombie processes: `ps aux | grep openclaw`

---

## Quick Smoke Tests (10 min) 💨

### Error Handling
```
> Invoke nonexistent_tool
```
- [ ] Error message (not crash)

### Invalid Config
```bash
echo "bad json" > ~/.openclaw-lite/config/config.json
./node_modules/.bin/openclaw-lite start
```
- [ ] Clear error message (not crash)

### Memory Check
```bash
ps aux | grep openclaw  # Note RSS before
# Send 20 messages
ps aux | grep openclaw  # Note RSS after
```
- [ ] RSS growth < 50MB

---

## Pass/Fail 🎯

**Critical Path (6 tests):**
- Passed: _____ / 6
- Failed: _____

**Smoke Tests (3 tests):**
- Passed: _____ / 3
- Failed: _____

**Overall:**
- [ ] **✅ PASS** - All critical tests passed, ready for production
- [ ] **⚠️ CONDITIONAL** - Minor issues, acceptable for production with notes
- [ ] **❌ FAIL** - Critical issues, DO NOT DEPLOY

---

## Issues Found 🐛

1. _____________________________
2. _____________________________
3. _____________________________

---

## Sign-Off ✍️

**Tester:** _____________________  
**Date:** _____________________  
**Time Completed:** _____________________  
**Duration:** _____ minutes

**Production Readiness:** _____ / 10

**Approved for deployment:** [ ] Yes  [ ] No  [ ] Conditional

---

**Notes:** _________________________________________________________

_____________________________________________________________________

_____________________________________________________________________
