# PBI-6.4 Test Plan

## Functional Core Tests
**File:** `tests/unit/cli/commands/WebCommand.test.ts`

1. **Command metadata**
   - Validate `name` is `web` and description mentions web chat.
2. **Option configuration**
   - Verify `--model`, `--temperature`, `--max-tokens`, `--port`, and `--open` options are registered with defaults.
3. **Model validation**
   - Accept available model; reject invalid model with specific error message.
4. **Temperature validation**
   - Accept valid numeric value; reject out-of-range and non-numeric inputs.
5. **Max tokens validation**
   - Accept positive integer; reject zero/negative and non-numeric values.
6. **Port validation**
   - Accept valid port (1–65535); reject zero/negative, >65535, and non-numeric values.
7. **Server start invocation**
   - WebServer `start()` is called once and `--open` triggers browser open helper.

## Integration Tests
No new integration tests planned; WebServer/WebSocketHandler already covered in PBI-6.2 tests.

## Test Fixtures Required
- None.

## Edge Cases
- Invalid port values (NaN, negative, 0, >65535)
- Invalid model names
- Missing optional flags (default config paths)

## Automated Validation
- `npm run build`
- `npm test`
- `npm run type-check`
- `npm run lint`
