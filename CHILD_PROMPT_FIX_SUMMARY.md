# Child Agent System Prompt Fix - Summary

## Problem
Child agents had minimal system prompts (47 characters) without tool definitions. They couldn't call `sessions_send` because they didn't know it existed.

## Solution Implemented

### 1. Updated SubAgentManager.ts
**File:** `src/agent/sub-agents/SubAgentManager.ts`

**Changes:**
- Added import for `ISystemPromptBuilder`
- Injected `ISystemPromptBuilder` into constructor as 6th parameter
- Modified `buildSubAgentSystemPrompt()` method:
  - Changed from sync to async
  - Now calls `systemPromptBuilder.buildSystemPrompt()` to get base prompt with tools
  - Appends completion protocol after base prompt
  - Result: Child agents get ~3500+ character prompt with tool definitions

**Before:**
```typescript
private buildSubAgentSystemPrompt(parentSessionId?: string): string {
    let prompt = 'You are a sub-agent working on a specific task.';
    // ... minimal prompt
}
```

**After:**
```typescript
private async buildSubAgentSystemPrompt(parentSessionId?: string): Promise<string> {
    // Get base system prompt with tool definitions from SystemPromptBuilder
    let prompt = await this.systemPromptBuilder.buildSystemPrompt();
    
    // Append completion protocol if there's a parent session
    if (parentSessionId) {
        prompt += '\n\n---\n\n';
        prompt += '# Sub-Agent Context\n\n';
        // ... completion protocol
    }
    return prompt;
}
```

### 2. Updated DI Registration
**File:** `src/composition/registerSubAgents.ts`

**Changes:**
- Added import for `ISystemPromptBuilder`
- Resolved `ISystemPromptBuilder` from container
- Passed `systemPromptBuilder` to SubAgentManager constructor

**Before:**
```typescript
const subAgentManager = new SubAgentManager(
    copilotClient,
    tracer,
    eventBus,
    modelSelector,
    smartCompactionSession
);
```

**After:**
```typescript
const systemPromptBuilder = Container.resolve<ISystemPromptBuilder>(Tokens.ISystemPromptBuilder);
const subAgentManager = new SubAgentManager(
    copilotClient,
    tracer,
    eventBus,
    modelSelector,
    smartCompactionSession,
    systemPromptBuilder
);
```

### 3. Updated Tests
**File:** `tests/unit/sub-agents/SubAgentManager.test.ts`

**Changes:**
- Added `MockSystemPromptBuilder` class
- Updated all test instantiations to include mock systemPromptBuilder
- All 35 tests pass ✅

## Results

### Before Fix
- System prompt: 47 characters
- Content: "You are a sub-agent..." (minimal)
- Tools available: ❌ NONE
- Can call `sessions_send`: ❌ NO

### After Fix
- System prompt: ~3500+ characters
- Content: Full OpenClaw Lite base prompt + tool definitions + completion protocol
- Tools available: ✅ ALL (sessions_send, sessions_status, etc.)
- Can call `sessions_send`: ✅ YES

## Verification

Run verification script:
```bash
./verify_child_prompt_fix.sh
```

All checks pass:
- ✅ SubAgentManager imports ISystemPromptBuilder
- ✅ Constructor accepts systemPromptBuilder parameter
- ✅ Uses systemPromptBuilder.buildSystemPrompt()
- ✅ Completion protocol still appended
- ✅ DI registration updated
- ✅ All 35 unit tests pass

## Build Status
- TypeScript compilation: ✅ PASS
- Unit tests: ✅ 35/35 PASS
- No breaking changes

## Next Steps (for parent agent)
The fix is complete and verified. Child agents will now:
1. Receive full system prompt with tool definitions
2. Know about `sessions_send` and how to use it
3. Be able to notify parent agents when tasks complete
4. Have access to all registered tools

To test in production, spawn a child agent and verify:
```typescript
const result = await sessions_spawn({
    task: 'Test task',
    label: 'test-child'
});
// Child should now be able to call sessions_send when done
```
