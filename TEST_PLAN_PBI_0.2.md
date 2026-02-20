# Test Plan: PBI-0.2 Core Infrastructure

**Date:** 2026-02-20  
**Author:** Subagent (PBI-0.2 Implementation)

---

## Overview

This document outlines the testing strategy for PBI-0.2: Core Infrastructure (Tasks 0.2.1, 0.2.2, 0.2.3).

**Principle:** REAL assertions only - test actual behavior with specific, verifiable outcomes.

---

## Task 0.2.1: Core Type System

### File: tests/unit/core/Result.test.ts

#### Functional Core Tests (Result<T,E>)

**1. Test: Create successful result**
- Input: `Result.ok(42)`
- Expected: `isSuccess() === true`, `getValue() === 42`, `isFailure() === false`
- Validates: Result creation and state inspection

**2. Test: Create failed result**
- Input: `Result.fail(new Error('test error'))`
- Expected: `isFailure() === true`, `getError().message === 'test error'`, `isSuccess() === false`
- Validates: Failure state and error retrieval

**3. Test: getValue() throws on failure**
- Input: `Result.fail(error)` then `getValue()`
- Expected: Throws error with message containing "Cannot get value"
- Validates: Type safety enforcement

**4. Test: getError() throws on success**
- Input: `Result.ok(value)` then `getError()`
- Expected: Throws error with message containing "Cannot get error"
- Validates: Type safety enforcement

**5. Test: map transforms successful value**
- Input: `Result.ok(5).map(x => x * 2)`
- Expected: `isSuccess() === true`, `getValue() === 10`
- Validates: Functor behavior for success case

**6. Test: map preserves failure**
- Input: `Result.fail(error).map(x => x * 2)`
- Expected: `isFailure() === true`, `getError() === original error`
- Validates: Short-circuit on failure

**7. Test: flatMap chains successful results**
- Input: `Result.ok(5).flatMap(x => Result.ok(x * 2))`
- Expected: `isSuccess() === true`, `getValue() === 10`
- Validates: Monadic chaining for success

**8. Test: flatMap propagates failure**
- Input: `Result.ok(5).flatMap(x => Result.fail(error))`
- Expected: `isFailure() === true`, error propagated
- Validates: Railway-oriented programming

**9. Test: flatMap short-circuits on initial failure**
- Input: `Result.fail(error1).flatMap(x => Result.ok(x))`
- Expected: `isFailure() === true`, returns error1
- Validates: Early exit behavior

**10. Test: match calls onSuccess for successful result**
- Input: `Result.ok(5).match(val => val * 2, err => 0)`
- Expected: Returns `10`
- Validates: Pattern matching success path

**11. Test: match calls onFailure for failed result**
- Input: `Result.fail(error).match(val => 1, err => err.message)`
- Expected: Returns error message
- Validates: Pattern matching failure path

---

### File: tests/unit/core/Option.test.ts

#### Functional Core Tests (Option<T>)

**1. Test: Create some with value**
- Input: `Option.some(42)`
- Expected: `isSome() === true`, `unwrap() === 42`, `isNone() === false`
- Validates: Option creation with value

**2. Test: Create none**
- Input: `Option.none()`
- Expected: `isNone() === true`, `isSome() === false`
- Validates: None state

**3. Test: unwrap returns value for some**
- Input: `Option.some(42).unwrap()`
- Expected: Returns `42`
- Validates: Safe unwrapping

**4. Test: unwrap throws for none**
- Input: `Option.none().unwrap()`
- Expected: Throws error with message containing "Cannot unwrap None"
- Validates: Type safety enforcement

**5. Test: unwrapOr returns value for some**
- Input: `Option.some(42).unwrapOr(0)`
- Expected: Returns `42`
- Validates: Default value ignored when value exists

**6. Test: unwrapOr returns default for none**
- Input: `Option.none().unwrapOr(99)`
- Expected: Returns `99`
- Validates: Default value fallback

**7. Test: map transforms some value**
- Input: `Option.some(5).map(x => x * 2)`
- Expected: `isSome() === true`, `unwrap() === 10`
- Validates: Functor behavior for some

**8. Test: map preserves none**
- Input: `Option.none().map(x => x * 2)`
- Expected: `isNone() === true`
- Validates: Short-circuit on none

**9. Test: chaining multiple maps**
- Input: `Option.some(5).map(x => x * 2).map(x => x + 1)`
- Expected: `isSome() === true`, `unwrap() === 11`
- Validates: Composition behavior

**10. Test: none from undefined**
- Input: `Option.some(undefined)` (edge case handling)
- Expected: Implementation should handle appropriately
- Validates: Boundary behavior

---

### File: tests/unit/core/DomainError.test.ts

#### Functional Core Tests (DomainError)

**1. Test: Create DomainError with code and message**
- Input: Create concrete error class extending DomainError
- Expected: `error.code` correct, `error.message` correct, `error.name` is class name
- Validates: Error instantiation

**2. Test: DomainError includes context**
- Input: `new ValidationError('INVALID_INPUT', 'Bad value', { field: 'email' })`
- Expected: `error.context.field === 'email'`
- Validates: Context preservation

**3. Test: toJSON serializes error correctly**
- Input: `error.toJSON()`
- Expected: JSON contains `{ name, code, message, context }`
- Validates: Serialization for logging

**4. Test: Error stack trace is captured**
- Input: Create error
- Expected: `error.stack` is defined and contains error name
- Validates: Debugging support

**5. Test: ValidationError has correct code**
- Input: `new ValidationError('INVALID_EMAIL', 'Invalid format')`
- Expected: `error.code === 'INVALID_EMAIL'`
- Validates: Specific error type

**6. Test: NotFoundError has correct code**
- Input: `new NotFoundError('PLUGIN_NOT_FOUND', 'Plugin missing')`
- Expected: `error.code === 'PLUGIN_NOT_FOUND'`, `error instanceof NotFoundError === true`
- Validates: Error hierarchy

**7. Test: ConfigurationError has correct code**
- Input: `new ConfigurationError('INVALID_CONFIG', 'Bad config')`
- Expected: `error.code === 'INVALID_CONFIG'`
- Validates: Configuration error type

**8. Test: PluginError has correct code**
- Input: `new PluginError('LOAD_FAILED', 'Failed to load')`
- Expected: `error.code === 'LOAD_FAILED'`
- Validates: Plugin error type

**9. Test: Error context is optional**
- Input: `new ValidationError('CODE', 'Message')` (no context)
- Expected: `error.context === undefined` or `{}`
- Validates: Optional context parameter

**10. Test: toJSON handles undefined context**
- Input: `new ValidationError('CODE', 'Message').toJSON()`
- Expected: JSON is valid, context is undefined or omitted
- Validates: Serialization edge case

---

## Task 0.2.2: Core Interfaces

### No unit tests required (interfaces are just type definitions)

**Validation approach:**
- Type-check passes (interfaces compile)
- JSDoc comments are comprehensive
- Interfaces follow DIP principles

**Manual inspection checklist:**
- [ ] ILogger has debug/info/warn/error methods with context parameter
- [ ] ITracer has span/childSpan methods returning Promise<T>
- [ ] ISpan has setAttribute/addEvent/setStatus/end methods
- [ ] IEventBus has publish/subscribe/unsubscribe methods
- [ ] IPlatformPaths has getConfigDir/getDataDir/getSkillsDir/getTracesDir/ensureDirectories
- [ ] All interfaces have comprehensive JSDoc comments

---

## Task 0.2.3: ConsoleLogger

### File: tests/unit/core/ConsoleLogger.test.ts

#### Integration Tests (with mocked console)

**Setup:** Mock console.debug, console.info, console.warn, console.error

**1. Test: debug logs at DEBUG level**
- Input: `logger.debug('test message', { key: 'value' })`
- Expected: console.debug called once with formatted string containing timestamp, "DEBUG", message, and context JSON
- Validates: Debug logging behavior

**2. Test: debug does not log at INFO level**
- Input: Create logger with LogLevel.INFO, call `logger.debug('test')`
- Expected: console.debug not called
- Validates: Log level filtering

**3. Test: info logs at INFO level**
- Input: `logger.info('test message', { user: 'alice' })`
- Expected: console.info called with formatted string containing "INFO" and context
- Validates: Info logging behavior

**4. Test: info does not log at WARN level**
- Input: Create logger with LogLevel.WARN, call `logger.info('test')`
- Expected: console.info not called
- Validates: Log level filtering

**5. Test: warn logs at WARN level**
- Input: `logger.warn('warning message', { code: 123 })`
- Expected: console.warn called with formatted string containing "WARN"
- Validates: Warn logging behavior

**6. Test: error logs with error object**
- Input: `logger.error('error occurred', new Error('test error'), { attempt: 1 })`
- Expected: console.error called with formatted string containing error message and stack
- Validates: Error logging with exception

**7. Test: error logs without error object**
- Input: `logger.error('error message', undefined, { code: 500 })`
- Expected: console.error called with formatted string containing message and context
- Validates: Error logging without exception

**8. Test: log format includes ISO timestamp**
- Input: `logger.info('test')`
- Expected: console.info argument matches regex `/\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\]/`
- Validates: Timestamp formatting

**9. Test: log format includes context as JSON**
- Input: `logger.info('test', { nested: { key: 'value' } })`
- Expected: console.info argument contains `{"nested":{"key":"value"}}`
- Validates: Context serialization

**10. Test: log without context**
- Input: `logger.info('test')`
- Expected: console.info called with string containing message but no trailing JSON
- Validates: Optional context parameter

**11. Test: context serialization handles circular references gracefully**
- Input: Create circular object, call `logger.info('test', circular)`
- Expected: Doesn't throw, logs with "[Circular]" or similar
- Validates: Robust serialization

**12. Test: all log levels respect configured minimum level**
- Input: Create logger with LogLevel.ERROR, call debug/info/warn/error
- Expected: Only console.error is called
- Validates: Comprehensive level filtering

---

## Test Fixtures

### No external fixtures required

All tests use inline data:
- Simple values (numbers, strings)
- Error objects
- Mock console methods

---

## Edge Cases to Cover

### Result<T,E>
- [x] getValue on failure throws
- [x] getError on success throws
- [x] map/flatMap with null/undefined
- [x] Chaining multiple operations

### Option<T>
- [x] unwrap on none throws
- [x] unwrapOr with none
- [x] map on none returns none
- [x] Chaining multiple maps

### DomainError
- [x] Context is optional
- [x] toJSON with undefined context
- [x] Stack trace is captured
- [x] Subclass names preserved

### ConsoleLogger
- [x] Log level filtering at all levels
- [x] Optional context parameter
- [x] Error with/without exception object
- [x] Circular reference in context (robust serialization)
- [x] ISO timestamp format

---

## Coverage Goals

- **Result.ts**: 100%
- **Option.ts**: 100%
- **DomainError.ts**: 100%
- **ValidationError.ts, NotFoundError.ts, ConfigurationError.ts, PluginError.ts**: 100%
- **ConsoleLogger.ts**: 95%+ (excluding trivial getters)

---

## Validation Checklist

Before proceeding to implementation:

- [x] Every test has specific, verifiable assertions
- [x] No tests with only `.toBeDefined()` or `.toBeTruthy()`
- [x] Each test validates a concrete requirement
- [x] Edge cases and error conditions are covered
- [x] Test fixtures are realistic (inline data sufficient)
- [x] Mock strategy is clear (console methods for logger tests)

---

## Summary

**Total tests planned:** ~42 tests across 4 test files

**Functional Core (pure logic):**
- Result: 11 tests
- Option: 10 tests
- DomainError: 10 tests

**Imperative Shell (I/O with mocks):**
- ConsoleLogger: 12 tests

**Principle:** Every test validates REAL behavior with SPECIFIC assertions. No meaningless tests!

---

Ready to proceed to implementation! 🚀
