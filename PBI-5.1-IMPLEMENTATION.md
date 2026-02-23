# PBI-5.1: Instruction File Loading for SystemPromptBuilder

## Implementation Summary

### Changes Made

1. **AppConfig.ts** - Added configuration fields:
   - `workspacePath: z.string().optional()` - Path to workspace directory
   - `instructionFiles: z.array(z.string()).default(['SOUL.md', 'AGENTS.md', 'USER.md', 'TOOLS.md'])` - List of instruction files to load

2. **SystemPromptBuilder.ts** - Added instruction file loading:
   - Added optional `workspacePath` and `instructionFiles` constructor parameters
   - Implemented `loadInstructionFiles()` private method:
     - Reads files from workspace path
     - Skips missing files silently (debug log only)
     - Skips empty files gracefully
     - Returns formatted sections: `## {filename}\n\n{content}`
   - Updated `buildSystemPrompt()` to insert instruction content between base prompt and plugin instructions
   - Added tracing: `instruction_files.loaded` count, `instruction_file.{filename}.size` for each file

3. **registerAgent.ts** - Updated composition:
   - Passes `config.agent.workspacePath` (defaults to `process.cwd()`)
   - Passes `config.agent.instructionFiles` to SystemPromptBuilder constructor

4. **SystemPromptBuilder.test.ts** - Added comprehensive tests:
   - Loads instruction files and includes content
   - Silently skips missing files
   - Handles empty files gracefully
   - Backward compatible (no workspacePath = no instruction loading)
   - Custom file lists work
   - Correct insertion order (base → instructions → plugins)
   - Tracing attributes for file sizes

### Architecture Compliance

- ✅ Dependency Inversion: SystemPromptBuilder depends on ILogger and ITracer interfaces
- ✅ No Result type needed (file access errors are expected and handled silently)
- ✅ Uses ILogger for debug logging
- ✅ Uses ITracer for span attributes (loaded count, file sizes)
- ✅ Follows existing code style

### Quality Gates

- ✅ `npm run build` - Passed
- ✅ `npm run type-check` - Passed
- ✅ `npm test` - Passed (1967 tests, including 8 new tests for instruction loading)
- ✅ `npm run lint` - 79 errors (matches pre-existing baseline)

### Behavior

- Files are read fresh every time `buildSystemPrompt()` is called (not cached)
- `SmartCompactionSession` already calls `buildSystemPrompt()` on compaction, so instruction refresh is automatic
- Missing files are silently skipped with debug log
- Empty files are silently skipped with debug log
- No file watching (as specified in requirements)

### Usage Example

```json
{
  "agent": {
    "workspacePath": "/path/to/workspace",
    "instructionFiles": ["SOUL.md", "AGENTS.md", "USER.md", "TOOLS.md"]
  }
}
```

If `workspacePath` is not configured, it defaults to `process.cwd()`.
