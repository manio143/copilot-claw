# Test Plan: PBI-0.5 Tasks 4-5 and PBI-0.6

**Date:** 2026-02-20  
**Engineer:** Subagent  
**Tasks:** Plugin Application Layer & Orchestrator

---

## Overview

This test plan covers:
- **Task-0.5.4**: PluginValidator (functional core with pure validation)
- **Task-0.5.5**: LoadPluginCommand and Handler (application layer)
- **Task-0.6.1**: PluginOrchestrator with ListPluginsQuery/Handler
- **Task-0.6.2**: DI container registration
- **Task-0.6.3**: Public API exports

**Testing Strategy:** Functional Core, Imperative Shell (FCIS)
- **Pure logic** (validation) → Unit tests with 100% coverage
- **I/O operations** (repository, event bus) → Integration tests with mocks

---

## Task-0.5.4: PluginValidator Tests

### File: `tests/unit/plugins/PluginValidator.test.ts`

### Functional Core Tests (Pure Logic)

#### 1. **Valid Manifest - All Required Fields Present**
- **Input:** `{ name: 'weather', version: '1.0.0', type: 'skill' }`
- **Expected:** `{ valid: true, issues: [] }`
- **Validates:** Basic valid manifest passes

#### 2. **Missing Required Field: name**
- **Input:** `{ version: '1.0.0' }`
- **Expected:** `{ valid: false, issues: [{ field: 'name', message: '...' }] }`
- **Validates:** Name is required

#### 3. **Missing Required Field: version**
- **Input:** `{ name: 'weather' }`
- **Expected:** `{ valid: false, issues: [{ field: 'version', message: '...' }] }`
- **Validates:** Version is required

#### 4. **Invalid Version Format - Not Semver**
- **Input:** `{ name: 'weather', version: 'v1' }`
- **Expected:** `{ valid: false, issues: [{ field: 'version', message: '...' }] }`
- **Validates:** Version must be valid semver

#### 5. **Invalid Version Format - Letters**
- **Input:** `{ name: 'weather', version: 'abc' }`
- **Expected:** `{ valid: false, issues: [{ field: 'version', message: '...' }] }`
- **Validates:** Version must be numeric

#### 6. **Invalid Type Value**
- **Input:** `{ name: 'weather', version: '1.0.0', type: 'invalid' }`
- **Expected:** `{ valid: false, issues: [{ field: 'type', message: '...' }] }`
- **Validates:** Type must be one of: skill, tool, mcp, hybrid

#### 7. **Valid Manifest with Optional Fields**
- **Input:** `{ name: 'weather', version: '1.0.0', description: 'Test', author: 'John' }`
- **Expected:** `{ valid: true, issues: [] }`
- **Validates:** Optional fields are accepted

#### 8. **Valid Manifest with Tools**
- **Input:** `{ name: 'weather', version: '1.0.0', tools: [{ type: 'native', name: 'get_weather' }] }`
- **Expected:** `{ valid: true, issues: [] }`
- **Validates:** Valid tool definitions pass

#### 9. **Invalid Tool - Missing type**
- **Input:** `{ name: 'weather', version: '1.0.0', tools: [{ name: 'get_weather' }] }`
- **Expected:** `{ valid: false, issues: [{ field: 'tools[0].type', message: '...' }] }`
- **Validates:** Tool type is required

#### 10. **Invalid Tool - Invalid type**
- **Input:** `{ name: 'weather', version: '1.0.0', tools: [{ type: 'invalid', name: 'get_weather' }] }`
- **Expected:** `{ valid: false, issues: [{ field: 'tools[0].type', message: '...' }] }`
- **Validates:** Tool type must be 'native' or 'script'

#### 11. **Invalid Tool - Missing name**
- **Input:** `{ name: 'weather', version: '1.0.0', tools: [{ type: 'native' }] }`
- **Expected:** `{ valid: false, issues: [{ field: 'tools[0].name', message: '...' }] }`
- **Validates:** Tool name is required

#### 12. **Multiple Validation Issues**
- **Input:** `{ version: 'invalid' }`
- **Expected:** `{ valid: false, issues: [{ field: 'name', ... }, { field: 'version', ... }] }`
- **Validates:** All issues are collected

#### 13. **Manifest is not an object**
- **Input:** `null`
- **Expected:** `{ valid: false, issues: [{ field: 'root', message: '...' }] }`
- **Validates:** Manifest must be an object

#### 14. **Manifest is an array**
- **Input:** `[]`
- **Expected:** `{ valid: false, issues: [{ field: 'root', message: '...' }] }`
- **Validates:** Manifest must be an object, not array

#### 15. **Name is not a string**
- **Input:** `{ name: 123, version: '1.0.0' }`
- **Expected:** `{ valid: false, issues: [{ field: 'name', message: '...' }] }`
- **Validates:** Name must be a string

### Coverage Goal: 100%

All validation paths must be tested with specific assertions.

---

## Task-0.5.5: LoadPluginHandler Tests

### File: `tests/unit/plugins/LoadPluginHandler.test.ts`

### Integration Tests (Mocked Dependencies)

**Mocked Dependencies:**
- `IPluginRepository` (mock implementation)
- `IEventBus` (jest spy)
- `ILogger` (jest spy)
- `ITracer` (jest spy)

#### 1. **Successful Plugin Load**
- **Setup:**
  - Mock repository returns valid plugin
- **Action:** `handler.handle({ pluginPath: '/test/plugin' })`
- **Expected:**
  - Result is success
  - Plugin data matches expected
  - Repository.save() was called
  - EventBus.publish() was called with PluginLoadedEvent
  - Event payload contains correct plugin data
- **Validates:** Happy path with event publishing

#### 2. **Repository Load Failure - Plugin Not Found**
- **Setup:**
  - Mock repository returns failure (MANIFEST_NOT_FOUND)
- **Action:** `handler.handle({ pluginPath: '/nonexistent' })`
- **Expected:**
  - Result is failure
  - Error message matches repository error
  - EventBus.publish() was NOT called
  - Repository.save() was NOT called
- **Validates:** Error handling when plugin not found

#### 3. **Repository Load Failure - Invalid Manifest**
- **Setup:**
  - Mock repository returns failure (INVALID_MANIFEST)
- **Action:** `handler.handle({ pluginPath: '/invalid' })`
- **Expected:**
  - Result is failure
  - Error message contains validation details
  - EventBus.publish() was NOT called
- **Validates:** Error handling for invalid manifests

#### 4. **Repository Save Failure**
- **Setup:**
  - Mock repository.loadByPath() succeeds
  - Mock repository.save() fails
- **Action:** `handler.handle({ pluginPath: '/test' })`
- **Expected:**
  - Result is failure
  - Error message relates to save failure
  - EventBus.publish() was NOT called
- **Validates:** Error handling when save fails

#### 5. **Event Bus Publish Verification**
- **Setup:**
  - Mock repository returns valid plugin
  - Spy on eventBus.publish()
- **Action:** `handler.handle({ pluginPath: '/test' })`
- **Expected:**
  - eventBus.publish() called exactly once
  - Event has eventName: 'plugin.loaded'
  - Event payload.pluginId matches
  - Event payload.name matches
  - Event payload.version matches
  - Event.occurredAt is a Date
- **Validates:** ✅ Specific event verification (GOOD TEST EXAMPLE)

#### 6. **Tracing Span Attributes**
- **Setup:**
  - Mock tracer to capture span attributes
- **Action:** `handler.handle({ pluginPath: '/test' })`
- **Expected:**
  - Span attribute 'plugin.path' set
  - Span attribute 'plugin.name' set (on success)
  - Span attribute 'plugin.version' set (on success)
  - Span attribute 'plugin.loaded' = true (on success)
- **Validates:** Observability via tracing

#### 7. **Logging on Success**
- **Setup:**
  - Mock logger to capture calls
- **Action:** `handler.handle({ pluginPath: '/test' })`
- **Expected:**
  - logger.info() called with "Plugin loaded successfully"
  - Log context includes plugin name and version
- **Validates:** Proper logging

#### 8. **Logging on Failure**
- **Setup:**
  - Mock repository to fail
- **Action:** `handler.handle({ pluginPath: '/test' })`
- **Expected:**
  - logger.error() called
  - Error message logged
- **Validates:** Error logging

---

## Task-0.6.1: PluginOrchestrator Tests

### File: `tests/unit/plugins/ListPluginsHandler.test.ts`

#### 1. **ListPluginsHandler - Empty Repository**
- **Setup:** Mock repository.getAll() returns empty array
- **Expected:** Result.ok([])
- **Validates:** List empty plugins succeeds

#### 2. **ListPluginsHandler - Multiple Plugins**
- **Setup:** Mock repository.getAll() returns 3 plugins
- **Expected:** Result.ok([plugin1, plugin2, plugin3])
- **Validates:** List returns all plugins

#### 3. **ListPluginsHandler - Repository Failure**
- **Setup:** Mock repository.getAll() throws error
- **Expected:** Result.fail(error)
- **Validates:** Error propagation

### File: `tests/integration/plugins/PluginOrchestrator.test.ts`

#### 1. **Orchestrator: Load Plugin End-to-End**
- **Setup:**
  - Use real LoadPluginHandler with mocked repository
- **Action:** `orchestrator.loadPlugin('/test')`
- **Expected:**
  - Result is success
  - Plugin data correct
- **Validates:** Orchestrator delegates to handler correctly

#### 2. **Orchestrator: List Plugins**
- **Setup:**
  - Load 2 plugins via orchestrator
- **Action:** `orchestrator.listPlugins()`
- **Expected:**
  - Result.ok([plugin1, plugin2])
  - All 2 plugins returned
- **Validates:** List after loading

#### 3. **Orchestrator: Find Plugin by ID - Found**
- **Setup:**
  - Load 1 plugin via orchestrator
- **Action:** `orchestrator.findPlugin(pluginId)`
- **Expected:**
  - Result.ok(Option.some(plugin))
  - Plugin data matches
- **Validates:** Find succeeds for loaded plugin

#### 4. **Orchestrator: Find Plugin by ID - Not Found**
- **Setup:**
  - Empty repository
- **Action:** `orchestrator.findPlugin(unknownId)`
- **Expected:**
  - Result.ok(Option.none())
- **Validates:** Find returns none for missing plugin

#### 5. **Orchestrator: Full Workflow**
- **Actions:**
  1. loadPlugin('/plugin1')
  2. loadPlugin('/plugin2')
  3. listPlugins()
  4. findPlugin(plugin1.id)
- **Expected:**
  - All operations succeed
  - List returns both plugins
  - Find returns correct plugin
- **Validates:** Complete workflow integration

---

## Task-0.6.2: DI Container Registration Tests

### File: `tests/integration/composition/registerPlugins.test.ts`

#### 1. **Register IPluginRepository**
- **Setup:** Call registerPlugins(container, config)
- **Action:** Resolve IPluginRepository from container
- **Expected:**
  - Instance is FileSystemPluginRepository
  - Not null
- **Validates:** Repository registered correctly

#### 2. **Register LoadPluginHandler**
- **Setup:** Call registerPlugins(container, config)
- **Action:** Resolve LoadPluginHandler from container
- **Expected:**
  - Instance is LoadPluginHandler
  - Dependencies injected (repository, logger, tracer, eventBus)
- **Validates:** Handler registered with dependencies

#### 3. **Register ListPluginsHandler**
- **Setup:** Call registerPlugins(container, config)
- **Action:** Resolve ListPluginsHandler from container
- **Expected:**
  - Instance is ListPluginsHandler
- **Validates:** Query handler registered

#### 4. **Register PluginOrchestrator**
- **Setup:** Call registerPlugins(container, config)
- **Action:** Resolve PluginOrchestrator from container
- **Expected:**
  - Instance is PluginOrchestrator
  - Has all handlers injected
- **Validates:** Orchestrator registered

#### 5. **End-to-End: Load Plugin via Container**
- **Setup:**
  - Register all plugins services
  - Resolve orchestrator
  - Create test fixture plugin
- **Action:** `orchestrator.loadPlugin(testPluginPath)`
- **Expected:**
  - Result is success
  - Plugin loaded and in repository
- **Validates:** Full integration with real components

#### 6. **Configuration: Search Paths**
- **Setup:**
  - Config with searchPaths: ['/path1', '/path2']
- **Action:** Resolve repository, check search paths
- **Expected:**
  - Repository has correct search paths from config
- **Validates:** Configuration passed correctly

---

## Test Fixtures Required

### 1. **Valid Plugin Fixture**
**Location:** `tests/fixtures/plugins/valid-plugin/`
**Contents:**
```
skill.json:
{
  "name": "test-plugin",
  "version": "1.0.0",
  "type": "skill",
  "description": "Test plugin for unit tests"
}
```

### 2. **Plugin with Tools Fixture**
**Location:** `tests/fixtures/plugins/plugin-with-tools/`
**Contents:**
```
skill.json:
{
  "name": "weather",
  "version": "1.2.0",
  "type": "skill",
  "tools": [
    {
      "type": "native",
      "name": "get_weather",
      "module": "./weather.ts",
      "export": "getWeatherTool"
    }
  ]
}
```

### 3. **Invalid Manifest Fixture**
**Location:** `tests/fixtures/plugins/invalid-manifest/`
**Contents:**
```
skill.json:
{
  "version": "1.0.0"
}
(missing name field)
```

### 4. **Malformed JSON Fixture**
**Location:** `tests/fixtures/plugins/malformed-json/`
**Contents:**
```
skill.json:
{ invalid json
```

---

## Edge Cases to Cover

- [x] Empty input (null, undefined)
- [x] Invalid types (array instead of object, number instead of string)
- [x] Missing required fields (name, version)
- [x] Invalid version format (not semver)
- [x] Invalid enum values (type, tool.type)
- [x] Multiple validation errors at once
- [x] Repository I/O failures
- [x] Event bus publish verification
- [x] Tracing attributes
- [x] Logging on success and failure

---

## Assertion Quality Checklist

✅ **Every test has specific assertions:**
- No `expect(result).toBeDefined()`
- No `expect(result).toBeTruthy()`

✅ **Tests validate concrete requirements:**
- Event payload fields match expected values
- Error messages contain specific text
- Result data has expected structure

✅ **Mock verification is explicit:**
- `expect(mockFn).toHaveBeenCalledTimes(1)` (exact count)
- `expect(mockFn).toHaveBeenCalledWith(expectedArgs)` (exact args)

✅ **Tests are focused:**
- One logical assertion per test
- Clear test names describing what is validated

---

## Summary

**Total Tests:** ~35 tests across 5 test files

**Coverage Targets:**
- PluginValidator: 100%
- LoadPluginHandler: >90%
- ListPluginsHandler: >90%
- PluginOrchestrator: >85%
- DI registration: Integration test coverage

**Time Estimate:**
- Test plan creation: 60 min ✅
- Implementation: 8-9 hours
- Validation: 60 min
- Documentation: 45 min

**Next:** Begin implementation with Task-0.5.4 (PluginValidator).
