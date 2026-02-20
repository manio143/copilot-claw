# ES Module/CommonJS Incompatibility - Research & Solution

**Date:** 2026-02-20  
**Issue:** OpenClaw Lite CLI fails at runtime due to ES module import in CommonJS context

## Problem Summary

The GitHub Copilot SDK (`@github/copilot-sdk` v0.1.25) is distributed as an ES module (`"type": "module"` in its package.json), but OpenClaw Lite compiles to CommonJS (default TypeScript behavior). When the CLI attempts to load `CopilotClient.ts` at runtime, Node.js tries to `require()` the ES module, which fails:

```
Error: Cannot import ES module from CommonJS context
```

**Impact:**
- ❌ CLI blocked (all commands fail during bootstrap)
- ✅ Tests pass (using mocked SDK via `tests/__mocks__/@github/copilot-sdk.ts`)
- ✅ Architecture proven sound

## Research Findings

### 1. Node.js ES Module Support (2026)

**Source:** [Node.js ESM Documentation](https://nodejs.org/api/esm.html)

**Key Points:**
- Node.js fully supports both CommonJS and ES modules
- ES modules are enabled by:
  - Setting `"type": "module"` in package.json
  - Using `.mjs` file extension
  - Using `--input-type=module` flag
- **Dynamic `import()` works from both CommonJS and ES modules**
- Dynamic import is the recommended interop mechanism

**Quote from Node.js docs:**
> "Dynamic import() provides an asynchronous way to import modules. It is supported in both CommonJS and ES modules, and can be used to load both CommonJS and ES modules."

### 2. TypeScript ES Module Support

**Source:** [TypeScript Handbook - Modules](https://www.typescriptlang.org/docs/handbook/modules/introduction.html)

**Key Points:**
- TypeScript can compile to either CommonJS or ES modules
- Controlled by `"module"` in tsconfig.json
- ES module output requires `.js` extensions in relative imports (even for `.ts` sources)
- Decorators (`experimentalDecorators`, `emitDecoratorMetadata`) work with both module systems

### 3. Jest ES Module Support

**Source:** [Jest ESM Documentation](https://jestjs.io/docs/ecmascript-modules)

**Status:** Experimental (as of Jest 29/30)

**Key Points:**
- Requires `--experimental-vm-modules` Node flag
- Requires either disabling transforms or configuring transformer for ESM output
- Module mocking uses different APIs (`jest.unstable_mockModule`)
- More complex setup, additional configuration needed

**Risk Assessment:**
- Converting to ES modules would require updating all test mocks
- Jest ESM support is still experimental and may have edge cases
- Higher risk for test failures during conversion

### 4. tsyringe Compatibility

**Source:** [tsyringe GitHub](https://github.com/microsoft/tsyringe)

**Key Points:**
- Requires `experimentalDecorators` and `emitDecoratorMetadata`
- Works with both CommonJS and ES modules
- No special configuration needed for module system
- Needs `reflect-metadata` polyfill (already present in project)

**Verdict:** ✅ tsyringe is compatible with both CommonJS and ES modules

### 5. Copilot SDK Details

**Package:** `@github/copilot-sdk@0.1.25`

**Confirmed:**
```json
{
  "type": "module"
}
```

**Exports:**
- `CopilotClient` class
- `CopilotSession` class
- TypeScript declarations included

## Solution Options Evaluated

### Option A: Convert Entire Project to ES Modules

**Implementation:**
1. Set `"type": "module"` in package.json
2. Update tsconfig.json: `"module": "ES2022"`
3. Add `.js` extensions to all relative imports
4. Update Jest config for ESM mode
5. Update test mocks to use `jest.unstable_mockModule`

**Pros:**
- ✅ Future-proof (ES modules are the standard)
- ✅ No workarounds needed
- ✅ Clean imports throughout

**Cons:**
- ❌ Jest ESM support is experimental
- ❌ Requires adding `.js` to ~100+ import statements
- ❌ May break existing tooling (coverage, debugging)
- ❌ Larger scope = higher risk
- ❌ All tests need updating for new mock API
- ❌ Estimated 6-8 hours of work

**Risk Level:** 🔴 High

---

### Option B: Dynamic Import for Copilot SDK (RECOMMENDED)

**Implementation:**
1. Convert static import to dynamic import in `CopilotClient.ts`
2. Make SDK loading async (bootstrap is already async)
3. Update DI registration to handle async SDK loading
4. Tests unchanged (continue using mocks)

**Pros:**
- ✅ Minimal changes (only touch CopilotClient and bootstrap)
- ✅ Rest of project stays CommonJS
- ✅ Tests unchanged (already mock SDK)
- ✅ Recommended by Node.js docs for this use case
- ✅ Lower risk, smaller scope
- ✅ Estimated 2-3 hours of work

**Cons:**
- ⚠️ Dynamic imports are async (already handled by async bootstrap)
- ⚠️ Workaround rather than "proper" ES module solution
- ⚠️ Future dependencies may also require dynamic imports

**Risk Level:** 🟢 Low

---

### Option C: Use Bundler (ESBuild/Webpack)

**Implementation:**
1. Add bundler to build pipeline
2. Configure to handle mixed module formats
3. Bundle to single output file

**Pros:**
- ✅ Can handle mixed module formats
- ✅ Single output bundle

**Cons:**
- ❌ Adds significant build complexity
- ❌ May complicate debugging (source maps)
- ❌ Larger scope change
- ❌ Impacts developer experience
- ❌ Estimated 8-10 hours of work

**Risk Level:** 🔴 High

## Decision: Option B (Dynamic Import)

**Rationale:**

1. **Pragmatic:** Solves the immediate problem with minimal changes
2. **Safe:** Tests continue working unchanged (they already mock the SDK)
3. **Node.js Recommended:** Dynamic import is the official interop mechanism
4. **Already Async:** Bootstrap is already async, so no architecture changes needed
5. **Low Risk:** Only touches 2 files (CopilotClient.ts, registerAgent.ts)
6. **Fast:** Can be implemented and tested in 2-3 hours

**Future Considerations:**

- If more ES-only dependencies are added, consider full ES module conversion
- Monitor Jest's ESM support maturity
- Re-evaluate in 6-12 months as tooling improves

## Implementation Plan

### Phase 1: Modify CopilotClient (1 hour)

**File:** `src/agent/infrastructure/CopilotClient.ts`

1. Remove static import: `import { CopilotClient as SDKClient, ... }`
2. Add dynamic import in constructor or separate init method
3. Make SDK loading lazy (load on first use)

### Phase 2: Update DI Registration (30 mins)

**File:** `src/composition/registerAgent.ts`

1. Update registration to handle async SDK loading
2. Ensure singleton instance is properly managed

### Phase 3: Testing (1 hour)

1. Run all tests (should pass unchanged - 853/853)
2. Test CLI commands:
   - `openclaw-lite --help`
   - `openclaw-lite config show`
   - `openclaw-lite plugins list`
   - `openclaw-lite start` (verify REPL starts)

### Phase 4: Verification (30 mins)

1. Clean build: `rm -rf dist/ node_modules/ && npm install && npm run build`
2. Run quality gates: `npm test && npm run type-check && npm run lint`
3. Manual CLI testing with real Copilot SDK (not mocked)

### Phase 5: Documentation (30 mins)

1. Update KNOWN_ISSUES.md (mark Issue #1 resolved)
2. Add comments explaining dynamic import approach
3. Document in this file

## References

- [Node.js ESM Documentation](https://nodejs.org/api/esm.html)
- [TypeScript Handbook - Modules](https://www.typescriptlang.org/docs/handbook/modules/introduction.html)
- [Jest ESM Support](https://jestjs.io/docs/ecmascript-modules)
- [tsyringe GitHub](https://github.com/microsoft/tsyringe)
- [Dynamic Import MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/import)

## Estimated Total Time: 3 hours

**Breakdown:**
- Research: ✅ Complete (2 hours)
- Implementation: 1.5 hours
- Testing: 1 hour
- Verification: 0.5 hours

---

**Researcher:** Subagent (ES-Module-Fix)  
**Date:** 2026-02-20
