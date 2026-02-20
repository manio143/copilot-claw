# Test Plan: PBI-0.10 Enhanced Configuration System

## Overview

**Feature:** ConfigLoader with template expansion and environment variable support  
**Files to Create:**
- `src/core/config/ConfigLoader.ts`
- `tests/unit/core/config/ConfigLoader.test.ts`
- `tests/integration/core/config/ConfigLoader.integration.test.ts`

---

## Functional Core Tests

**File:** `tests/unit/core/config/ConfigLoader.test.ts`

### 1. Template Expansion

#### Test: Should expand {CONFIG_DIR} template variable
- **Input:** `{ "path": "{CONFIG_DIR}/custom.json" }`
- **Expected:** `path` value contains actual config directory from IPlatformPaths
- **Validates:** Template variable expansion for CONFIG_DIR

#### Test: Should expand {DATA_DIR} template variable
- **Input:** `{ "path": "{DATA_DIR}/storage" }`
- **Expected:** `path` value contains actual data directory
- **Validates:** Template variable expansion for DATA_DIR

#### Test: Should expand {SKILLS_DIR} template variable
- **Input:** `{ "plugins": { "searchPaths": ["{SKILLS_DIR}"] } }`
- **Expected:** `searchPaths[0]` contains actual skills directory
- **Validates:** Template variable expansion for SKILLS_DIR

#### Test: Should expand {TRACES_DIR} template variable
- **Input:** `{ "tracing": { "outputDir": "{TRACES_DIR}" } }`
- **Expected:** `outputDir` contains actual traces directory
- **Validates:** Template variable expansion for TRACES_DIR

#### Test: Should expand {HOME} template variable
- **Input:** `{ "path": "{HOME}/.config/custom" }`
- **Expected:** `path` value contains user home directory
- **Validates:** Template variable expansion for HOME

#### Test: Should expand multiple template variables in same value
- **Input:** `{ "path": "{CONFIG_DIR}/data/{HOME}" }`
- **Expected:** Both variables expanded correctly
- **Validates:** Multiple template expansion in single string

#### Test: Should expand templates in nested objects
- **Input:** `{ "a": { "b": { "c": "{CONFIG_DIR}" } } }`
- **Expected:** Deeply nested template expanded
- **Validates:** Recursive template expansion

#### Test: Should expand templates in arrays
- **Input:** `{ "paths": ["{CONFIG_DIR}", "{DATA_DIR}"] }`
- **Expected:** All array elements expanded
- **Validates:** Template expansion in arrays

#### Test: Should leave non-template strings unchanged
- **Input:** `{ "name": "openclaw-lite" }`
- **Expected:** String remains unchanged
- **Validates:** Non-template values preserved

---

### 2. Environment Variable Expansion

#### Test: Should expand ${ENV_VAR} syntax
- **Setup:** `process.env.TEST_VAR = 'test-value'`
- **Input:** `{ "value": "${TEST_VAR}" }`
- **Expected:** `value` equals `'test-value'`
- **Validates:** Basic env var expansion

#### Test: Should handle missing environment variable with empty string
- **Input:** `{ "value": "${NONEXISTENT_VAR}" }`
- **Expected:** `value` equals `''` (empty string)
- **Validates:** Graceful handling of missing env vars

#### Test: Should expand multiple env vars in same value
- **Setup:** `process.env.VAR1 = 'foo'`, `process.env.VAR2 = 'bar'`
- **Input:** `{ "value": "${VAR1}-${VAR2}" }`
- **Expected:** `value` equals `'foo-bar'`
- **Validates:** Multiple env var expansion

#### Test: Should expand env vars in nested objects
- **Setup:** `process.env.NESTED_VAR = 'nested-value'`
- **Input:** `{ "a": { "b": "${NESTED_VAR}" } }`
- **Expected:** Nested value expanded correctly
- **Validates:** Env var expansion in nested structures

---

### 3. Environment Variable Overrides

#### Test: Should override agent.model.defaultModel from OPENCLAW_AGENT_MODEL_DEFAULT_MODEL
- **Setup:** `process.env.OPENCLAW_AGENT_MODEL_DEFAULT_MODEL = 'claude-opus-4'`
- **Input:** Config with `agent.model.defaultModel = 'gpt-5'`
- **Expected:** `agent.model.defaultModel` equals `'claude-opus-4'`
- **Validates:** Env var override for nested config path

#### Test: Should override agent.model.temperature from OPENCLAW_AGENT_MODEL_TEMPERATURE
- **Setup:** `process.env.OPENCLAW_AGENT_MODEL_TEMPERATURE = '0.9'`
- **Input:** Config with `agent.model.temperature = 0.7`
- **Expected:** `agent.model.temperature` equals `0.9` (parsed as number)
- **Validates:** Type conversion for number overrides

#### Test: Should override agent.model.maxTokens from OPENCLAW_AGENT_MODEL_MAX_TOKENS
- **Setup:** `process.env.OPENCLAW_AGENT_MODEL_MAX_TOKENS = '8192'`
- **Input:** Config with `agent.model.maxTokens = 4096`
- **Expected:** `agent.model.maxTokens` equals `8192`
- **Validates:** Env var override with underscore → camelCase conversion

#### Test: Should override logging.level from OPENCLAW_LOGGING_LEVEL
- **Setup:** `process.env.OPENCLAW_LOGGING_LEVEL = 'debug'`
- **Input:** Config with `logging.level = 'info'`
- **Expected:** `logging.level` equals `'debug'`
- **Validates:** String enum override

#### Test: Should override tracing.enabled from OPENCLAW_TRACING_ENABLED
- **Setup:** `process.env.OPENCLAW_TRACING_ENABLED = 'false'`
- **Input:** Config with `tracing.enabled = true`
- **Expected:** `tracing.enabled` equals `false` (parsed as boolean)
- **Validates:** Boolean type conversion

#### Test: Should handle OPENCLAW_ prefix env vars case-insensitively
- **Setup:** `process.env.OPENCLAW_LOGGING_LEVEL = 'warn'`
- **Expected:** Override applied correctly
- **Validates:** Env var prefix handling

#### Test: Should ignore non-OPENCLAW_ env vars for overrides
- **Setup:** `process.env.LOGGING_LEVEL = 'error'` (no prefix)
- **Expected:** Override NOT applied
- **Validates:** Prefix requirement for overrides

---

### 4. Configuration Loading

#### Test: Should load config from valid JSON file
- **Input:** Valid config.json file path
- **Expected:** Result.ok with parsed AppConfig
- **Validates:** Successful file loading

#### Test: Should return default config when file doesn't exist
- **Input:** Non-existent file path
- **Expected:** Result.ok with default AppConfig (not Result.fail)
- **Validates:** Fallback to defaults on missing file

#### Test: Should fail when JSON is malformed
- **Input:** File with invalid JSON syntax
- **Expected:** Result.fail with ConfigurationError (code: 'INVALID_JSON')
- **Validates:** Error handling for malformed JSON

#### Test: Should fail when config doesn't match schema
- **Input:** JSON with invalid config structure (e.g., `logging.level = 'invalid'`)
- **Expected:** Result.fail with ConfigurationError (code: 'VALIDATION_FAILED')
- **Validates:** Zod schema validation

#### Test: Should provide helpful error message on validation failure
- **Input:** Invalid config
- **Expected:** Error message includes field name and reason
- **Validates:** User-friendly error messages

#### Test: Should merge partial config with defaults
- **Input:** Config with only `{ "logging": { "level": "debug" } }`
- **Expected:** Result includes all default values for other fields
- **Validates:** Partial config merging

---

### 5. Configuration Saving

#### Test: Should save config to file
- **Input:** AppConfig object and file path
- **Expected:** Result.ok, file contains formatted JSON
- **Validates:** Config file writing

#### Test: Should create parent directories if they don't exist
- **Input:** File path in non-existent directory
- **Expected:** Result.ok, directories created automatically
- **Validates:** Recursive directory creation

#### Test: Should format JSON with indentation
- **Input:** AppConfig object
- **Expected:** Saved file is human-readable (2-space indent)
- **Validates:** JSON formatting

#### Test: Should fail gracefully on write permission error
- **Input:** Read-only directory path
- **Expected:** Result.fail with ConfigurationError (code: 'WRITE_FAILED')
- **Validates:** Error handling for filesystem errors

---

### 6. Precedence Rules

#### Test: Should apply precedence: defaults < file < env vars
- **Setup:** 
  - Default: `logging.level = 'info'`
  - File: `logging.level = 'warn'`
  - Env: `OPENCLAW_LOGGING_LEVEL = 'debug'`
- **Expected:** Final value is `'debug'`
- **Validates:** Correct precedence order

#### Test: Should expand templates before env var overrides
- **Input:** File contains `path: "{CONFIG_DIR}"`, env has override
- **Expected:** Template expanded first, then env override applied
- **Validates:** Expansion order

---

## Integration Tests

**File:** `tests/integration/core/config/ConfigLoader.integration.test.ts`

### Test 1: Load config from actual file with all features
- **Setup:**
  - Create temp config file with templates and env vars
  - Set environment variables
- **Expected behavior:**
  - File loaded successfully
  - Templates expanded correctly
  - Env vars expanded
  - Env overrides applied
  - Result validates against schema
- **Validates:** Full end-to-end config loading

### Test 2: Bootstrap integration
- **Setup:**
  - Create config file
  - Call bootstrap() with ConfigLoader
- **Expected behavior:**
  - Config loaded and registered in DI container
  - Services use loaded config values
- **Validates:** Integration with bootstrap process

### Test 3: Cross-platform path handling
- **Setup:**
  - Mock PlatformPaths for different platforms
  - Test Windows vs Linux paths
- **Expected behavior:**
  - Templates expand to correct platform-specific paths
  - Forward/backslash handling correct
- **Validates:** Cross-platform compatibility

---

## Test Fixtures Required

### Fixture 1: Valid config files
- **Location:** `tests/fixtures/configs/valid/`
- **Files:**
  - `minimal.config.json` - Only required fields
  - `full.config.json` - All fields populated
  - `with-templates.config.json` - Contains template variables
  - `with-env-vars.config.json` - Contains ${ENV_VAR} syntax

### Fixture 2: Invalid config files
- **Location:** `tests/fixtures/configs/invalid/`
- **Files:**
  - `malformed.json` - Invalid JSON syntax
  - `invalid-schema.json` - Doesn't match AppConfig schema
  - `wrong-types.json` - Correct structure but wrong types

### Fixture 3: Mock Platform Paths
- **Location:** `tests/helpers/MockPlatformPaths.ts`
- **Purpose:** Provide predictable paths for testing

---

## Edge Cases to Cover

- [ ] Empty config file (`{}`)
- [ ] Config with extra unknown fields (should be ignored)
- [ ] Template variable in non-string field (should leave unchanged)
- [ ] Circular references in config (should not hang)
- [ ] Very large config file (performance test)
- [ ] Concurrent config loads (thread safety)
- [ ] Config file with BOM (byte order mark)
- [ ] Unicode characters in config values
- [ ] Template variable with invalid name `{INVALID_VAR}`
- [ ] Env var override with invalid value for type

---

## Coverage Goals

- **Functional Core:** 100% coverage for pure functions
- **Integration:** All major paths tested
- **Edge Cases:** All error conditions covered

---

## Quality Gates

- [ ] All tests pass
- [ ] Coverage > 90% for ConfigLoader
- [ ] No TypeScript errors
- [ ] No ESLint warnings
- [ ] Manual validation: load actual config file
- [ ] Cross-platform tested (if possible)

---

## Next Steps After Tests Pass

1. Update `bootstrap.ts` to use ConfigLoader
2. Document config precedence in `docs/specs/CONFIGURATION_ARCHITECTURE.md`
3. Create handoff summary
4. Commit with message: `feat(config): implement ConfigLoader with template expansion`
