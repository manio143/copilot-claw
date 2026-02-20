# Test Plan: PBI-0.5 Plugin System Foundation

## Overview
Implementing the plugin domain model, repository interface, and filesystem-based repository with comprehensive testing.

---

## Functional Core Tests (Unit Tests)

### Task 0.5.1: Domain Model

#### File: `tests/unit/plugins/PluginId.test.ts`

1. **Test: Create plugin ID from string**
   - Input: 'weather-plugin'
   - Expected: PluginId with value 'weather-plugin'
   - Validates: PluginId value object creation

2. **Test: Plugin IDs are equal when values match**
   - Input: Two PluginIds with same value
   - Expected: equals() returns true
   - Validates: Value object equality

3. **Test: Plugin IDs are not equal when values differ**
   - Input: Two PluginIds with different values
   - Expected: equals() returns false
   - Validates: Value object inequality

4. **Test: Generate UUID-based plugin ID**
   - Input: None
   - Expected: PluginId with valid UUID format
   - Validates: UUID generation

---

#### File: `tests/unit/plugins/PluginVersion.test.ts`

1. **Test: Parse valid semver version**
   - Input: '1.2.3'
   - Expected: PluginVersion with major=1, minor=2, patch=3
   - Validates: Semver parsing

2. **Test: Reject invalid version format**
   - Input: 'invalid-version'
   - Expected: Result.fail with validation error
   - Validates: Version validation

3. **Test: Compare versions (greater than)**
   - Input: v1='2.0.0', v2='1.5.0'
   - Expected: v1.isGreaterThan(v2) === true
   - Validates: Version comparison

4. **Test: Compare versions (less than)**
   - Input: v1='1.0.0', v2='2.0.0'
   - Expected: v1.isLessThan(v2) === true
   - Validates: Version comparison

5. **Test: Compare versions (equal)**
   - Input: v1='1.0.0', v2='1.0.0'
   - Expected: v1.equals(v2) === true
   - Validates: Version equality

6. **Test: Version string output**
   - Input: PluginVersion(1, 2, 3)
   - Expected: toString() === '1.2.3'
   - Validates: String representation

---

#### File: `tests/unit/plugins/PluginManifest.test.ts`

1. **Test: Parse valid skill.json manifest**
   - Input: Valid JSON object with all required fields
   - Expected: PluginManifest with parsed data
   - Validates: Manifest parsing

2. **Test: Reject manifest missing required name**
   - Input: JSON without 'name' field
   - Expected: Result.fail with validation error
   - Validates: Required field validation

3. **Test: Reject manifest missing required version**
   - Input: JSON without 'version' field
   - Expected: Result.fail with validation error
   - Validates: Required field validation

4. **Test: Parse manifest with optional fields**
   - Input: Manifest with tools, dependencies, config
   - Expected: All fields correctly parsed
   - Validates: Optional field parsing

5. **Test: Default type to 'skill' when not specified**
   - Input: Manifest without 'type' field
   - Expected: type === 'skill'
   - Validates: Default values

6. **Test: Validate tool definitions**
   - Input: Manifest with valid tool definitions
   - Expected: Tools array correctly parsed
   - Validates: Tool definition parsing

7. **Test: Reject invalid tool type**
   - Input: Tool with type='invalid'
   - Expected: Result.fail with validation error
   - Validates: Tool type validation

---

#### File: `tests/unit/plugins/Plugin.test.ts`

1. **Test: Create plugin entity**
   - Input: id, manifest, path
   - Expected: Plugin with all properties set
   - Validates: Entity creation

2. **Test: Get plugin name from manifest**
   - Input: Plugin with manifest.name='weather'
   - Expected: plugin.name === 'weather'
   - Validates: Derived properties

3. **Test: Get plugin version from manifest**
   - Input: Plugin with manifest.version='1.0.0'
   - Expected: plugin.version === '1.0.0'
   - Validates: Derived properties

4. **Test: Check plugin type**
   - Input: Plugin with manifest.type='skill'
   - Expected: plugin.isType('skill') === true
   - Validates: Type checking

5. **Test: Plugin with tools**
   - Input: Plugin with tools array
   - Expected: plugin.tools.length === expected count
   - Validates: Tool association

6. **Test: Plugin loadedAt timestamp**
   - Input: Create plugin
   - Expected: loadedAt is Date close to now
   - Validates: Timestamp tracking

---

#### File: `tests/unit/plugins/PluginLoadedEvent.test.ts`

1. **Test: Create PluginLoadedEvent**
   - Input: pluginId, name, version
   - Expected: Event with correct payload
   - Validates: Event creation

2. **Test: Event has unique ID**
   - Input: Create two events
   - Expected: Different eventIds
   - Validates: Event identification

3. **Test: Event has timestamp**
   - Input: Create event
   - Expected: occurredAt is Date close to now
   - Validates: Event timestamp

4. **Test: Event name is correct**
   - Input: Create event
   - Expected: eventName === 'plugin.loaded'
   - Validates: Event naming

---

## Integration Tests (Imperative Shell)

### Task 0.5.3: FileSystemPluginRepository

#### File: `tests/integration/plugins/FileSystemPluginRepository.test.ts`

**Test Fixtures Setup:**
- Use temp directories (os.tmpdir() + unique folder)
- Create fixtures programmatically in beforeEach
- Clean up in afterEach

---

1. **Test: Discover all plugins in search paths**
   - Setup: Create temp dir with 3 valid plugins
   - Execute: repo.discoverAll([tempDir])
   - Expected:
     - result.isSuccess() === true
     - plugins.length === 3
     - plugins[0].name === 'plugin-a'
     - plugins[1].name === 'plugin-b'
     - plugins[2].name === 'plugin-c'
   - Validates: Basic discovery

2. **Test: Discover plugins in multiple directories**
   - Setup: Create two temp dirs, each with 2 plugins
   - Execute: repo.discoverAll([tempDir1, tempDir2])
   - Expected:
     - result.isSuccess() === true
     - plugins.length === 4
     - Plugins from both directories present
   - Validates: Multi-path discovery

3. **Test: Skip directories without skill.json**
   - Setup: Create temp dir with valid plugin + directory without skill.json
   - Execute: repo.discoverAll([tempDir])
   - Expected:
     - result.isSuccess() === true
     - plugins.length === 1 (only valid plugin)
   - Validates: Graceful skip of invalid directories

4. **Test: Handle non-existent search path**
   - Setup: None (use non-existent path)
   - Execute: repo.discoverAll(['/nonexistent/path'])
   - Expected:
     - result.isSuccess() === true
     - plugins.length === 0
   - Validates: Graceful handling of missing directories

5. **Test: Load plugin by path**
   - Setup: Create temp plugin with valid skill.json
   - Execute: repo.loadByPath(pluginPath)
   - Expected:
     - result.isSuccess() === true
     - plugin.name === 'test-plugin'
     - plugin.version === '1.0.0'
     - plugin.path === pluginPath
   - Validates: Single plugin loading

6. **Test: Load plugin with tools definition**
   - Setup: Create plugin with tools in skill.json
   - Execute: repo.loadByPath(pluginPath)
   - Expected:
     - result.isSuccess() === true
     - plugin.manifest.tools.length === 2
     - plugin.manifest.tools[0].name === 'get_weather'
   - Validates: Tool definition parsing

7. **Test: Fail to load plugin with missing skill.json**
   - Setup: Create directory without skill.json
   - Execute: repo.loadByPath(dirPath)
   - Expected:
     - result.isFailure() === true
     - error.message contains 'skill.json'
   - Validates: Error on missing manifest

8. **Test: Fail to load plugin with invalid JSON**
   - Setup: Create plugin with malformed skill.json
   - Execute: repo.loadByPath(pluginPath)
   - Expected:
     - result.isFailure() === true
     - error.message contains 'JSON' or 'parse'
   - Validates: JSON parsing errors

9. **Test: Fail to load plugin with missing required fields**
   - Setup: Create plugin with skill.json missing 'name'
   - Execute: repo.loadByPath(pluginPath)
   - Expected:
     - result.isFailure() === true
     - error.message contains 'name'
   - Validates: Manifest validation

10. **Test: In-memory cache behavior**
    - Setup: Create temp plugin
    - Execute:
      1. repo.loadByPath(pluginPath)
      2. repo.save(plugin)
      3. repo.findById(plugin.id)
    - Expected:
      - findById returns same plugin instance
    - Validates: Caching mechanism

11. **Test: getAll returns all saved plugins**
    - Setup: Load 3 plugins and save them
    - Execute: repo.getAll()
    - Expected:
      - result.isSuccess() === true
      - plugins.length === 3
    - Validates: Repository state management

12. **Test: findById returns Option.none for unknown plugin**
    - Setup: None
    - Execute: repo.findById(PluginId.create('nonexistent'))
    - Expected:
      - result.isSuccess() === true
      - option.isNone() === true
    - Validates: Missing plugin handling

---

## Test Fixtures Required

### Valid Plugin Fixture

**Structure:**
```
valid-plugin/
├── skill.json
└── SKILL.md
```

**skill.json:**
```json
{
  "name": "valid-plugin",
  "version": "1.0.0",
  "type": "skill",
  "description": "A valid test plugin",
  "skill": {
    "instructions": "SKILL.md"
  },
  "tools": [
    {
      "type": "script",
      "name": "test_tool",
      "command": ["echo", "test"],
      "input": "stdin",
      "output": "text"
    }
  ]
}
```

**SKILL.md:**
```markdown
# Valid Plugin
Test plugin for integration tests.
```

---

### Invalid JSON Fixture

**Structure:**
```
invalid-json/
└── skill.json
```

**skill.json:**
```
{
  "name": "invalid-json",
  "version": "1.0.0"
  // Missing closing brace
```

---

### Missing Required Fields Fixture

**Structure:**
```
missing-fields/
└── skill.json
```

**skill.json:**
```json
{
  "description": "Missing name and version"
}
```

---

## Edge Cases to Cover

- [x] Empty search paths array
- [x] Non-existent search paths
- [x] Directories without skill.json
- [x] Malformed JSON in skill.json
- [x] Missing required fields (name, version)
- [x] Invalid version format
- [x] Invalid tool definitions
- [x] Multiple plugins with same name (last wins)
- [x] Empty plugins directory
- [x] File permission errors (optional, platform-specific)

---

## Mock Strategy

**Unit Tests (Functional Core):**
- No mocks needed - pure functions/value objects
- Test with real instances

**Integration Tests (Imperative Shell):**
- Mock ILogger (spy on log calls)
- Mock ITracer (spy on tracing calls)
- Real filesystem operations (temp directories)
- Mock IPlatformPaths (return test paths)

---

## Validation Checklist

- [x] Every test has specific, verifiable assertions
- [x] No tests with only `.toBeDefined()` or `.toBeTruthy()`
- [x] Each test validates a concrete requirement
- [x] Edge cases and error conditions covered
- [x] Test fixtures are realistic and complete
- [x] Mock strategy clear (filesystem is real, logging/tracing mocked)
- [x] Integration tests use temp directories (cleaned up)
- [x] Tests are isolated (no shared state between tests)

---

## Expected Test Count

- **Unit Tests:**
  - PluginId: 4 tests
  - PluginVersion: 6 tests
  - PluginManifest: 7 tests
  - Plugin: 6 tests
  - PluginLoadedEvent: 4 tests
  - **Total: 27 unit tests**

- **Integration Tests:**
  - FileSystemPluginRepository: 12 tests
  - **Total: 12 integration tests**

**Grand Total: 39 tests**

---

## Success Criteria

- ✅ All 39 tests pass
- ✅ No skipped tests
- ✅ Coverage > 90% for domain model
- ✅ Integration tests use real filesystem
- ✅ Tests execute quickly (< 10 seconds total)
- ✅ No console warnings or errors
- ✅ Type checking passes
- ✅ Linting passes
