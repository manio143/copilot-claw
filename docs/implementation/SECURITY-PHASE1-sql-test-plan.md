# Security Phase 1 – SQL Injection Fixes Test Plan

## Context Summary
Memory search and dedup queries build SQL with string interpolation (LIKE, IN, list_contains), which allows SQL injection via query terms, roles, or tags. Phase 1 replaces interpolated SQL with parameterized placeholders for LIKE, IN, and list_contains, plus SaveMemoryTool’s dedup query.

## Test Plan

### Functional Core Tests
**File:** `tests/unit/memory/search/MemorySearch.test.ts`
1. **Parameterize keyword LIKE clauses**
   - Input: query containing SQL payload
   - Expected: SQL contains `LOWER(content) LIKE ?`, params include `%word%`, SQL does not include raw query.
   - Validates: LIKE query parameterization.
2. **Parameterize role filters**
   - Input: roles `['user','assistant']`
   - Expected: SQL contains `role IN (?,?)`, params include roles.
   - Validates: IN clause parameterization.

**File:** `tests/unit/memory/tools/SaveMemoryTool.test.ts`
1. **Parameterize duplicate detection**
   - Input: content containing SQL payload
   - Expected: SQL contains `LOWER(content) LIKE ?`, does not include raw content, params include `agent-memory`.
   - Validates: dedup query parameterization.

### Edge Cases
- Query words shorter than 3 characters are excluded; params reflect filtered terms.
- Roles list size > 1 uses placeholder expansion.
- Tag list_contains uses placeholders (covered by search path tests and code review).

## Fixtures
No new fixtures required.
