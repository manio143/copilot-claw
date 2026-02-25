# Test Plan: Phase 0 Shell Chaining Bypass Fix

## Functional Core Tests

**File:** `tests/unit/tools/builtin/CommandSafetyGuard.test.ts`

1. **Blocks shell metacharacters when shell mode disabled**
   - Input: `rawCommand: "echo hello && rm -rf /"`, `allowShell: false`
   - Expected: `action === 'block'`, reason mentions shell metacharacters
   - Validates: Shell chaining is rejected when shell mode is off

2. **Allows safe piped commands when shell mode enabled**
   - Input: `rawCommand: "echo hello | wc -c"`, `allowShell: true`
   - Expected: `action === 'allow'`
   - Validates: Safe segment evaluation across pipes

3. **Requires approval when any segment needs approval**
   - Input: `rawCommand: "echo hello | sudo ls"`, `allowShell: true`
   - Expected: `action === 'approve'`
   - Validates: Approval propagation across shell segments

4. **Blocks when any segment is blocked**
   - Input: `rawCommand: "echo hello; dd if=/dev/zero of=/dev/sda"`, `allowShell: true`
   - Expected: `action === 'block'`
   - Validates: Block propagation across shell segments

5. **Blocks command substitution in shell mode**
   - Input: `rawCommand: "echo \"$(rm -rf /)\""`, `allowShell: true`
   - Expected: `action === 'block'`, reason mentions command substitution
   - Validates: Prevent hidden command execution via substitution

## Integration Tests

**File:** `tests/unit/tools/builtin/ExecTool.test.ts`

1. **Blocks shell metacharacters by default**
   - Input: `command: "echo hello && echo blocked"` with `shell` omitted
   - Expected: `blocked === true`, `exitCode === 126`
   - Validates: ExecTool rejects shell chaining without explicit shell mode

2. **Executes shell pipelines when shell mode enabled**
   - Input: `command: "cat data.txt | grep foo | wc -l"`, `shell: true`
   - Expected: `stdout === "2"`, `exitCode === 0`
   - Validates: Shell features still available when explicitly enabled

3. **Executes redirections/globs with shell mode enabled**
   - Inputs: `"echo redirected > out.txt && cat out.txt"`, `"ls *.txt | sort"` with `shell: true`
   - Expected: Correct stdout outputs
   - Validates: Explicit shell mode preserves expected behavior

**File:** `tests/unit/tools/builtin/ExecToolWithSafety.test.ts`

1. **Blocks shell metacharacters with safety guard**
   - Input: `command: "echo hello && echo nope"` (no shell)
   - Expected: `blocked === true`, `exitCode === 126`
   - Validates: Guard prevents shell chaining bypass

2. **Blocks command substitution in shell mode**
   - Input: `command: "echo \"$(whoami)\""`, `shell: true`
   - Expected: `blocked === true`
   - Validates: Guard blocks hidden commands even with shell enabled

## Test Fixtures Required

- Temporary files created in `ExecTool` tests via `fs.mkdtempSync`
- Workspace files created in test directories for pipeline/glob cases

## Edge Cases to Cover

- Shell metacharacters without `shell: true`
- Multi-segment pipelines with mixed allow/approve/block decisions
- Command substitution attempts in shell mode
