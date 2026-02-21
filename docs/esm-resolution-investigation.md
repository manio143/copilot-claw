# ESM moduleResolution Investigation

**Date:** 2026-02-21  
**Status:** ❌ `bundler` resolution doesn't solve the problem

---

## What We Tested

Investigated whether using `moduleResolution: "bundler"` in `tsconfig.json` could eliminate the need for explicit `.js` extensions in imports.

## Approach

```json
{
  "compilerOptions": {
    "module": "ES2022",
    "moduleResolution": "bundler"  // Instead of "node"
  }
}
```

This allows writing imports like:
```typescript
import { foo } from './bar';  // No .js extension
import { baz } from './utils';  // No /index.js
```

## Results

### ✅ TypeScript Compilation
- **SUCCESS:** TypeScript compiles without errors
- The `bundler` resolution mode is lenient at compile time
- No type errors when omitting `.js` extensions

### ❌ Node.js Runtime
- **FAILURE:** Node.js ESM loader cannot resolve modules
- Error: `ERR_UNSUPPORTED_DIR_IMPORT`

```
Error [ERR_UNSUPPORTED_DIR_IMPORT]: Directory import 
'/path/to/dist/composition' is not supported resolving ES modules
```

## Why It Doesn't Work

The issue is **two-phase resolution**:

1. **TypeScript (compile time)**
   - With `moduleResolution: "bundler"`, TypeScript is happy
   - It understands `import './composition'` means "find the module"
   - Compiles successfully and outputs: `import './composition.js'`

2. **Node.js (runtime)**
   - Node.js ESM loader is strict
   - `import './composition.js'` looks for a FILE named `composition.js`
   - But `composition.js` doesn't exist - it's a directory with `index.js`
   - Node.js requires explicit: `import './composition/index.js'`

## The Problem

TypeScript's `bundler` mode doesn't **rewrite** imports - it just relaxes type checking. The compiled output still has the ambiguous paths that Node.js can't resolve.

## What Would Work

### Option 1: Use a bundler (esbuild, rollup, webpack)
These tools actually rewrite imports during build:
```
Source: import './composition'
Output: import './composition/index.js'
```

**Pros:** Clean source code  
**Cons:** Adds build complexity, requires bundler config

### Option 2: Explicit .js extensions (current approach)
Write imports with explicit extensions in source:
```typescript
import { foo } from './composition/index.js';
```

**Pros:** Simple, no build tools needed, works everywhere  
**Cons:** More verbose source code

### Option 3: package.json exports
Define module entry points in package.json:
```json
{
  "exports": {
    "./composition": "./dist/composition/index.js"
  }
}
```

**Pros:** Clean imports  
**Cons:** Requires export map for every module, complex to maintain

## Decision

**Use Option 2 (explicit .js extensions)** because:
1. ✅ Zero additional build tools required
2. ✅ Works reliably in all environments
3. ✅ Clear and unambiguous
4. ✅ Recommended by Node.js ESM documentation
5. ❌ Verbosity is a minor inconvenience vs reliability

## Conclusion

The `moduleResolution: "bundler"` approach is **not suitable** for pure Node.js ESM projects without a bundler. It's designed for projects that use build tools (Vite, Next.js, etc.) which handle the import rewriting.

For our case (direct Node.js execution), **explicit .js extensions are required**.

---

## References
- [Node.js ESM Modules](https://nodejs.org/api/esm.html)
- [TypeScript Module Resolution](https://www.typescriptlang.org/docs/handbook/module-resolution.html)
- [ERR_UNSUPPORTED_DIR_IMPORT](https://nodejs.org/api/errors.html#err_unsupported_dir_import)
