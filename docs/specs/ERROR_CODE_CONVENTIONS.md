# Error Code Conventions

## Overview

Error codes in OpenClaw Lite follow a **pattern-based naming convention** to enable consistent error handling and user-friendly formatting without requiring exact code matching.

## Decision: Pattern-Based Error Codes

**Chosen Approach:** Pattern Matching (Option B)

Error codes use suffixes and prefixes to indicate their category. The `ErrorFormatter` matches codes by pattern rather than requiring exact matches.

### Why Pattern-Based?

1. **Flexibility:** Allows specific error codes like `USER_NOT_FOUND`, `PLUGIN_NOT_FOUND` without duplicating formatter logic
2. **Scalability:** New error types automatically get correct formatting if they follow conventions
3. **Consistency:** Codebase already uses this pattern (e.g., `PLUGIN_NOT_FOUND`, `SESSION_NOT_FOUND`)
4. **Developer Experience:** More intuitive - developers can create descriptive codes that self-document

## Naming Conventions

### 1. Not Found Errors
**Pattern:** `*_NOT_FOUND`

**Examples:**
- `USER_NOT_FOUND` - Specific user lookup failed
- `PLUGIN_NOT_FOUND` - Plugin doesn't exist
- `SESSION_NOT_FOUND` - Agent session not found
- `CONFIG_NOT_FOUND` - Configuration file missing

**Formatted As:**
- **Title:** "Resource Not Found"
- **Severity:** ERROR
- **Suggestions:** Check resource identifier, verify creation, check for typos

### 2. Validation Errors
**Pattern:** `INVALID_*` or `*_VALIDATION_ERROR`

**Examples:**
- `INVALID_EMAIL` - Email format invalid
- `INVALID_INPUT` - General input validation failure
- `INVALID_MANIFEST` - Plugin manifest schema invalid
- `CONFIG_VALIDATION_ERROR` - Configuration failed schema validation

**Formatted As:**
- **Title:** "Invalid Input"
- **Severity:** ERROR
- **Suggestions:** Check value format, review expected type, verify input requirements

### 3. Configuration Errors
**Pattern:** `CONFIG_*` or `*_CONFIG_ERROR`

**Examples:**
- `CONFIG_ERROR` - General configuration issue
- `CONFIG_MISSING_FIELD` - Required config field absent
- `CONFIG_PARSE_ERROR` - Unable to parse config file
- `INVALID_CONFIG` - Configuration validation failed

**Formatted As:**
- **Title:** "Configuration Error"
- **Severity:** ERROR
- **Suggestions:** Check syntax, verify required fields, review documentation

### 4. Plugin Errors
**Pattern:** `PLUGIN_*` or `*_PLUGIN_ERROR`

**Examples:**
- `PLUGIN_LOAD_ERROR` - Failed to load plugin
- `PLUGIN_EXECUTION_ERROR` - Plugin runtime failure
- `PLUGIN_NOT_FOUND` - Plugin doesn't exist
- `PLUGIN_DEPENDENCY_ERROR` - Missing plugin dependencies

**Formatted As:**
- **Title:** "Plugin Error"
- **Severity:** ERROR
- **Suggestions:** Check installation, verify manifest, review dependencies

### 5. Tool Execution Errors
**Pattern:** `TOOL_*` or `*_TOOL_ERROR`

**Examples:**
- `TOOL_EXECUTION_ERROR` - Tool failed to execute
- `TOOL_TIMEOUT` - Tool execution timed out
- `TOOL_PERMISSION_DENIED` - Insufficient permissions for tool

**Formatted As:**
- **Title:** "Tool Execution Failed"
- **Severity:** ERROR
- **Suggestions:** Check parameters, verify permissions, review configuration

### 6. Session Errors
**Pattern:** `SESSION_*`

**Examples:**
- `SESSION_ERROR` - General session failure
- `SESSION_NOT_FOUND` - Session doesn't exist
- `SESSION_EXPIRED` - Session timed out
- `SESSION_CREATION_ERROR` - Failed to create session

**Formatted As:**
- **Title:** "Session Error"
- **Severity:** ERROR
- **Suggestions:** Try restarting session, check model service, verify credentials

## Formatter Implementation

The `ErrorFormatter` uses pattern matching logic:

```typescript
private formatDomainError(error: DomainError): FormattedError {
  const { code, message, context } = error;

  // Pattern-based matching (order matters - most specific first)
  if (code.endsWith('_NOT_FOUND')) {
    return this.formatNotFoundError(code, message, context);
  }

  if (code.startsWith('INVALID_') || code.endsWith('_VALIDATION_ERROR')) {
    return this.formatValidationError(code, message, context);
  }

  if (code.startsWith('CONFIG_') || code.endsWith('_CONFIG_ERROR')) {
    return this.formatConfigError(code, message, context);
  }

  if (code.startsWith('PLUGIN_') || code.endsWith('_PLUGIN_ERROR')) {
    return this.formatPluginError(code, message, context);
  }

  if (code.startsWith('TOOL_') || code.endsWith('_TOOL_ERROR')) {
    return this.formatToolError(code, message, context);
  }

  if (code.startsWith('SESSION_')) {
    return this.formatSessionError(code, message, context);
  }

  // Fallback for unknown patterns
  return this.formatGenericError(code, message, context);
}
```

## Creating New Error Codes

When creating new error codes:

1. **Choose the appropriate category** based on error type
2. **Use the category pattern** (prefix or suffix)
3. **Be specific** - `USER_NOT_FOUND` is better than `NOT_FOUND`
4. **Use SCREAMING_SNAKE_CASE** - all uppercase with underscores
5. **Keep it concise** - 2-4 words maximum

### Good Examples ✅
- `API_KEY_MISSING` - Clear, specific, follows pattern
- `PAYMENT_VALIDATION_ERROR` - Indicates category and type
- `DATABASE_NOT_FOUND` - Specific resource type

### Bad Examples ❌
- `ERROR` - Too generic, no category
- `user_not_found` - Wrong case (should be uppercase)
- `SOMETHING_WENT_WRONG` - Not actionable, no pattern
- `E001` - Numeric codes harder to understand

## Testing Error Codes

Tests should use realistic error codes that follow conventions:

```typescript
// ✅ GOOD - Uses realistic pattern-based codes
it('should format NotFoundError', () => {
  const error = new NotFoundError('USER_NOT_FOUND', 'User not found', { id: 'user-123' });
  const formatted = formatter.format(error);
  expect(formatted.title).toBe('Resource Not Found');
});

// ❌ BAD - Uses exact match codes that don't exist in practice
it('should format NotFoundError', () => {
  const error = new NotFoundError('NOT_FOUND', 'Not found', {});
  // ...
});
```

## Severity Mapping

Error codes also influence severity inference:

- **CRITICAL:** Codes containing `FATAL`, `CRASH`, `PANIC`
- **WARNING:** Codes containing `DEPRECATED`, `TIMEOUT`, `RATE_LIMIT`
- **ERROR:** Most other codes (default)
- **INFO:** Codes containing `INFO`, `DEBUG`

## Migration Guide

If you have existing code using exact match codes:

1. **Update error instantiation:**
   ```typescript
   // Before
   throw new NotFoundError('NOT_FOUND', 'Resource not found');
   
   // After
   throw new NotFoundError('USER_NOT_FOUND', 'User not found', { userId });
   ```

2. **Update tests to use pattern-based codes:**
   ```typescript
   // Before
   expect(error.code).toBe('NOT_FOUND');
   
   // After
   expect(error.code).toBe('USER_NOT_FOUND');
   // or check pattern
   expect(error.code).toMatch(/_NOT_FOUND$/);
   ```

3. **No changes needed to ErrorFormatter** - it handles both old and new patterns

## References

- `src/core/errors/ErrorFormatter.ts` - Formatter implementation
- `src/core/errors/DomainError.ts` - Base error class
- `tests/unit/core/errors/ErrorFormatter.test.ts` - Example usage

---

**Last Updated:** 2026-02-20  
**Status:** Active  
**Version:** 1.0
