# Test Plan: PBI-0.9 CLI System

## Overview
Implementing a complete CLI system with command routing following vertical slice architecture. The CLI will provide commands for starting agent sessions, managing plugins, and handling configuration.

---

## Test Strategy

### Functional Core Tests
**What's tested:** Pure logic, validation, command parsing, and routing decisions

**Coverage goal:** >90%

### Integration Tests  
**What's tested:** Command execution with mocked dependencies (orchestrators, config loaders), argument parsing with commander

**Coverage goal:** >80%

---

## 1. Unit Tests: BaseCommand

**File:** `tests/unit/cli/commands/BaseCommand.test.ts`

### Test Cases

1. **Test: BaseCommand defines abstract interface**
   - Input: Instantiate concrete command extending BaseCommand
   - Expected: Command has name, description, and execute method
   - Validates: Abstract command structure

2. **Test: Command validation logic**
   - Input: Valid and invalid command arguments
   - Expected: Returns validation errors for invalid args
   - Validates: Input validation before execution

---

## 2. Unit Tests: StartCommand

**File:** `tests/unit/cli/commands/StartCommand.test.ts`

### Test Cases

1. **Test: StartCommand has correct metadata**
   - Input: Create StartCommand instance
   - Expected: name='start', description contains 'agent session'
   - Validates: Command registration metadata

2. **Test: StartCommand parses model option**
   - Input: args=['--model', 'claude-sonnet-4']
   - Expected: Parsed options include model='claude-sonnet-4'
   - Validates: CLI argument parsing

3. **Test: StartCommand uses default model when not specified**
   - Input: args=[]
   - Expected: Uses config default model (from AppConfig)
   - Validates: Default value handling

4. **Test: StartCommand validates model name**
   - Input: args=['--model', 'invalid-model']
   - Expected: Returns error about unsupported model
   - Validates: Model validation against availableModels

---

## 3. Unit Tests: PluginsCommand

**File:** `tests/unit/cli/commands/PluginsCommand.test.ts`

### Test Cases

1. **Test: PluginsCommand list subcommand**
   - Input: args=['list']
   - Expected: Calls ListPluginsHandler
   - Validates: Subcommand routing

2. **Test: PluginsCommand load subcommand with path**
   - Input: args=['load', '/path/to/plugin']
   - Expected: Calls LoadPluginHandler with correct path
   - Validates: Argument passing to handlers

3. **Test: PluginsCommand load without path shows error**
   - Input: args=['load']
   - Expected: Returns error about missing path argument
   - Validates: Required argument validation

4. **Test: PluginsCommand invalid subcommand**
   - Input: args=['invalid']
   - Expected: Returns error listing available subcommands
   - Validates: Subcommand validation

---

## 4. Unit Tests: ConfigCommand

**File:** `tests/unit/cli/commands/ConfigCommand.test.ts`

### Test Cases

1. **Test: ConfigCommand show subcommand**
   - Input: args=['show']
   - Expected: Outputs current configuration as JSON
   - Validates: Config display functionality

2. **Test: ConfigCommand show with --path option**
   - Input: args=['show', '--path', 'agent.model.defaultModel']
   - Expected: Outputs specific config value only
   - Validates: Path-based config querying

3. **Test: ConfigCommand init subcommand**
   - Input: args=['init']
   - Expected: Creates default config.json in config directory
   - Validates: Config initialization

4. **Test: ConfigCommand init when config exists**
   - Input: args=['init'] when config.json already exists
   - Expected: Prompts for confirmation or uses --force flag
   - Validates: Preventing accidental overwrites

5. **Test: ConfigCommand init with --force flag**
   - Input: args=['init', '--force']
   - Expected: Overwrites existing config without prompt
   - Validates: Force flag behavior

---

## 5. Unit Tests: CommandRouter

**File:** `tests/unit/cli/CommandRouter.test.ts`

### Test Cases

1. **Test: CommandRouter registers commands**
   - Input: router.register(startCommand), router.register(pluginsCommand)
   - Expected: Commands are stored in registry with names as keys
   - Validates: Command registration

2. **Test: CommandRouter routes to correct command**
   - Input: router.route(['start', '--model', 'gpt-5'])
   - Expected: StartCommand.execute is called with correct args
   - Validates: Command routing logic

3. **Test: CommandRouter routes subcommands**
   - Input: router.route(['plugins', 'list'])
   - Expected: PluginsCommand handles 'list' subcommand
   - Validates: Nested command routing

4. **Test: CommandRouter handles unknown command**
   - Input: router.route(['unknown-command'])
   - Expected: Returns error listing available commands
   - Validates: Error handling for invalid commands

5. **Test: CommandRouter handles no arguments**
   - Input: router.route([])
   - Expected: Shows help/usage information
   - Validates: Default behavior

6. **Test: CommandRouter handles --help flag**
   - Input: router.route(['--help'])
   - Expected: Shows global help information
   - Validates: Help flag support

7. **Test: CommandRouter handles --version flag**
   - Input: router.route(['--version'])
   - Expected: Shows version from package.json
   - Validates: Version flag support

---

## 6. Integration Tests: CLI with Commander

**File:** `tests/integration/cli/CLIIntegration.test.ts`

### Mocked Dependencies
- AgentOrchestrator (start command)
- PluginOrchestrator (plugins command)
- ConfigLoader (config command)
- Logger, Tracer, EventBus

### Test Cases

1. **Test: Full start command flow**
   - Setup: Mock AgentOrchestrator.startSession
   - Input: CLI args ['start', '--model', 'gpt-5']
   - Expected: AgentOrchestrator called with correct config
   - Validates: End-to-end start command

2. **Test: Full plugins list flow**
   - Setup: Mock PluginOrchestrator with test plugins
   - Input: CLI args ['plugins', 'list']
   - Expected: Outputs list of plugins to console
   - Validates: End-to-end plugins list

3. **Test: Full plugins load flow**
   - Setup: Mock PluginOrchestrator.loadPlugin
   - Input: CLI args ['plugins', 'load', '/test/plugin']
   - Expected: Plugin loaded, success message shown
   - Validates: End-to-end plugins load

4. **Test: Full config show flow**
   - Setup: Mock ConfigLoader with test config
   - Input: CLI args ['config', 'show']
   - Expected: Config JSON printed to console
   - Validates: End-to-end config show

5. **Test: Full config init flow**
   - Setup: Mock file system operations
   - Input: CLI args ['config', 'init']
   - Expected: Default config written to file
   - Validates: End-to-end config init

6. **Test: Error handling in commands**
   - Setup: Mock AgentOrchestrator to throw error
   - Input: CLI args ['start']
   - Expected: Error message shown, exit code 1
   - Validates: Error propagation

7. **Test: Logging integration**
   - Setup: Mock logger
   - Input: Any CLI command
   - Expected: Logger called with appropriate messages
   - Validates: Logging integration

---

## 7. Integration Tests: DI Container Registration

**File:** `tests/integration/cli/CLIRegistration.test.ts`

### Test Cases

1. **Test: CLI commands registered in container**
   - Setup: Call bootstrap()
   - Input: Resolve StartCommand from container
   - Expected: StartCommand instance with dependencies injected
   - Validates: DI registration

2. **Test: CommandRouter available in container**
   - Setup: Call bootstrap()
   - Input: Resolve CommandRouter from container
   - Expected: CommandRouter with all commands registered
   - Validates: Router registration

---

## Test Fixtures Required

### Fixtures Location
`tests/fixtures/cli/`

### Fixtures Needed

1. **test-config.json**
   ```json
   {
     "agent": {
       "model": {
         "defaultModel": "test-model",
         "temperature": 0.5,
         "maxTokens": 2048,
         "availableModels": ["test-model", "another-model"]
       }
     },
     "logging": {
       "level": "info"
     }
   }
   ```

2. **minimal-config.json**
   ```json
   {}
   ```

3. **invalid-config.json**
   ```json
   {
     "agent": {
       "model": {
         "temperature": 1.5
       }
     }
   }
   ```

---

## Edge Cases to Cover

- [x] Empty command line arguments (show help)
- [x] Unknown command (error with suggestions)
- [x] Missing required arguments (validation error)
- [x] Invalid option values (type/range validation)
- [x] Config file doesn't exist (use defaults)
- [x] Config file is malformed (parse error)
- [x] Config file is valid but semantically wrong (validation error)
- [x] Overwriting existing config (confirmation)
- [x] Permissions issues (file write failures)
- [x] Interrupted operations (cleanup)
- [x] --help at command and subcommand level
- [x] --version flag

---

## CLI Framework Choice

**Recommendation: Commander.js**

**Reasons:**
1. Lightweight and popular (used by many CLI tools)
2. Excellent TypeScript support
3. Built-in help generation
4. Subcommand support
5. Option parsing with types
6. Better documentation than yargs

**Installation:**
```bash
npm install commander
npm install --save-dev @types/commander
```

---

## Assertion Standards

### ❌ Bad (Meaningless Assertions)
```typescript
expect(command).toBeDefined();
expect(result).toBeTruthy();
```

### ✅ Good (Specific Validation)
```typescript
expect(command.name).toBe('start');
expect(command.description).toContain('interactive agent session');
expect(result.isSuccess()).toBe(true);
expect(result.getValue()).toMatchObject({
  sessionId: expect.any(String),
  model: 'gpt-5'
});
```

---

## Coverage Thresholds

- **Unit tests (functional core):** >90%
- **Integration tests:** >80%
- **Overall:** >85%

---

## Manual Testing Checklist

After automated tests pass, manually verify:

- [ ] `openclaw-lite --help` shows usage info
- [ ] `openclaw-lite --version` shows correct version
- [ ] `openclaw-lite start` initiates agent session
- [ ] `openclaw-lite start --model claude-sonnet-4` uses specified model
- [ ] `openclaw-lite plugins list` shows plugins
- [ ] `openclaw-lite plugins load <path>` loads plugin
- [ ] `openclaw-lite config show` displays config
- [ ] `openclaw-lite config init` creates config file
- [ ] Error messages are helpful and actionable
- [ ] Colors/formatting work in terminal (if implemented)
- [ ] Ctrl+C gracefully exits

---

## Implementation Notes

### Architecture Pattern
- Follow vertical slice: commands/ with each command file
- Use FCIS: Pure command logic in functional core, I/O via orchestrators
- Inject dependencies (orchestrators, config loader) via constructor

### Error Handling
- Return Result<T, E> from command execution
- CLI translates Result to exit codes (0=success, 1=error)
- Log errors before exiting

### Output Formatting
- Use console.log for standard output
- Use console.error for errors
- Consider chalk for colors (optional Phase 1 enhancement)

---

## Success Criteria

✅ All unit tests pass with >90% coverage
✅ All integration tests pass with >80% coverage
✅ Manual testing checklist complete
✅ Commands registered in DI container
✅ CLI binary works: `./dist/cli.js --help`
✅ Error messages are clear and helpful
✅ Documentation complete (handoff doc)

---

**Estimated Implementation Time:** 8-10 hours
- Test fixtures setup: 30 min
- Unit tests: 3 hours
- Implementation: 3-4 hours
- Integration tests: 2 hours
- Manual validation: 1 hour
- Documentation: 30 min
