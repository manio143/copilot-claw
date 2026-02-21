# ADR 003: Zod for Runtime Validation

## Status

**Accepted** (2026-02-19)

## Context

Plugin manifests and configuration files come from external sources (user-created JSON files). We need to:
- **Validate structure** at runtime
- **Provide clear error messages** when validation fails
- **Maintain type safety** between runtime and compile time
- **Avoid duplication** between TypeScript types and validation logic

## Decision

We will use **Zod** for runtime validation of external data (plugin manifests, configuration).

## Rationale

### Why Runtime Validation?

TypeScript types only exist at compile time:
```typescript
interface PluginManifest {
  name: string;
  version: string;
}

// TypeScript can't check this at runtime!
const manifest = JSON.parse(fs.readFileSync('skill.json'));
// manifest is 'any' - no type safety!
```

We need runtime validation to:
1. **Reject invalid data** before it enters our domain
2. **Provide helpful errors** ("version is required" not "undefined error")
3. **Bridge compile-time and runtime** types safely

### Why Zod?

| Feature | Zod | Joi | Yup | Class-validator |
|---------|-----|-----|-----|-----------------|
| **TypeScript inference** | ✅ | ❌ | ❌ | ⚠️ |
| **Zero dependencies** | ✅ | ❌ | ❌ | ❌ |
| **Composable schemas** | ✅ | ✅ | ✅ | ⚠️ |
| **Clear error messages** | ✅ | ✅ | ✅ | ✅ |
| **Bundle size** | Small (8KB) | Large (145KB) | Medium (40KB) | Large |
| **Active maintenance** | ✅ | ✅ | ✅ | ✅ |

**Key advantages:**
1. **Type inference:** Schema = TypeScript type
   ```typescript
   const schema = z.object({
     name: z.string(),
     version: z.string()
   });
   type Manifest = z.infer<typeof schema>; // Inferred!
   ```

2. **Composable:** Build complex schemas from simple ones
   ```typescript
   const toolSchema = z.object({ ... });
   const manifestSchema = z.object({
     tools: z.array(toolSchema).optional()
   });
   ```

3. **Small bundle:** Only 8KB, no runtime overhead
4. **Excellent errors:** Clear messages for validation failures

### Implementation

```typescript
// Define schema
export const PluginManifestSchema = z.object({
  name: z.string().min(1, "Plugin name is required"),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "Invalid semver version"),
  type: z.enum(['skill', 'tool', 'mcp', 'hybrid']).optional(),
  tools: z.array(ToolDefinitionSchema).optional(),
  // ...
});

// Infer TypeScript type
export type PluginManifestSchemaType = z.infer<typeof PluginManifestSchema>;

// Validate at runtime
export class PluginManifestValidator {
  validate(data: unknown): Result<PluginManifestSchemaType, ValidationError> {
    try {
      const validated = PluginManifestSchema.parse(data);
      return Result.ok(validated);
    } catch (error) {
      if (error instanceof z.ZodError) {
        const messages = error.errors.map(e => 
          `${e.path.join('.')}: ${e.message}`
        ).join('; ');
        
        return Result.fail(
          new ValidationError('INVALID_MANIFEST', messages)
        );
      }
      throw error;
    }
  }
}
```

## Alternatives Considered

### 1. Manual Validation
```typescript
function validateManifest(data: any): PluginManifest {
  if (!data.name) throw new Error('name required');
  if (!data.version) throw new Error('version required');
  // ... 50 more checks ...
}
```

**Pros:**
- No dependencies
- Full control

**Cons:**
- ❌ Verbose and error-prone
- ❌ Easy to miss edge cases
- ❌ No TypeScript type inference
- ❌ Poor error messages

**Rejected:** Too much boilerplate, easy to get wrong.

### 2. Joi
```typescript
import Joi from 'joi';

const schema = Joi.object({
  name: Joi.string().required(),
  version: Joi.string().required()
});
```

**Pros:**
- Battle-tested
- Rich validation options

**Cons:**
- ❌ No TypeScript type inference
- ❌ Large bundle size (145KB)
- ❌ Requires separate TypeScript type

**Rejected:** Lack of type inference means duplication.

### 3. Class-validator
```typescript
import { IsString, IsOptional } from 'class-validator';

class PluginManifest {
  @IsString()
  name: string;
  
  @IsString()
  version: string;
}
```

**Pros:**
- Decorators feel idiomatic
- Good error messages

**Cons:**
- ❌ Requires classes (not plain objects)
- ❌ Large bundle size
- ❌ Decorator overhead

**Rejected:** Forces OOP style, heavier weight.

### 4. AJV (JSON Schema)
```typescript
import Ajv from 'ajv';

const schema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    version: { type: 'string' }
  },
  required: ['name', 'version']
};
```

**Pros:**
- JSON Schema standard
- Very fast validation

**Cons:**
- ❌ No TypeScript type inference
- ❌ JSON Schema is verbose
- ❌ Requires separate TypeScript types

**Rejected:** Good for APIs, but no type inference hurts DX.

## Consequences

### Positive

- ✅ **Type safety:** Single source of truth for types and validation
- ✅ **Clear errors:** User-friendly validation messages
- ✅ **Composable:** Build complex schemas incrementally
- ✅ **Small footprint:** Only 8KB, minimal overhead
- ✅ **Excellent DX:** `z.infer<typeof schema>` is magic

### Negative

- ❌ **Another dependency:** Adds to bundle size (though small)
- ❌ **Learning curve:** Developers must learn Zod API
- ❌ **Runtime cost:** Validation takes time (acceptable for external data)

### Neutral

- ⚠️ **Validation-only:** Zod validates, doesn't transform (use separate parsers)
- ⚠️ **Error formatting:** Must wrap Zod errors in domain errors

## Usage Guidelines

### When to Use Zod

✅ **Use for:**
- Plugin manifests (skill.json)
- Configuration files (config.json)
- External API responses
- User input validation

❌ **Don't use for:**
- Internal domain objects (use TypeScript types)
- Performance-critical paths (pre-validate once)
- Simple type checks (use TypeScript guards)

### Schema Organization

```typescript
// ✅ Good: Compose schemas
const ToolSchema = z.object({ name: z.string(), ... });
const ManifestSchema = z.object({
  tools: z.array(ToolSchema).optional()
});

// ❌ Bad: Inline everything
const ManifestSchema = z.object({
  tools: z.array(z.object({ 
    name: z.string(), ...
  })).optional()
});
```

### Error Handling

```typescript
// ✅ Good: Wrap in domain error
try {
  const validated = schema.parse(data);
  return Result.ok(validated);
} catch (error) {
  if (error instanceof z.ZodError) {
    return Result.fail(
      new ValidationError('INVALID_DATA', formatZodError(error))
    );
  }
  throw error;
}

// ❌ Bad: Leak Zod errors
const validated = schema.parse(data); // Throws ZodError
```

### Type Inference

```typescript
// ✅ Good: Infer types from schema
const Schema = z.object({ name: z.string() });
type Data = z.infer<typeof Schema>;

// ❌ Bad: Duplicate types
interface Data {
  name: string;
}
const Schema = z.object({ name: z.string() });
```

## Performance

- **Validation cost:** ~0.1-1ms for typical manifest (acceptable)
- **Bundle impact:** +8KB (gzipped)
- **Runtime overhead:** Negligible after validation

**Optimization:** Cache validation results for repeated checks.

## References

- [Zod Documentation](https://zod.dev/)
- [Zod GitHub](https://github.com/colinhacks/zod)
- [TypeScript Type Inference](https://www.typescriptlang.org/docs/handbook/type-inference.html)
- [PluginManifestSchema.ts](../../src/plugins/domain/PluginManifestSchema.ts) (our implementation)

## Related ADRs

- [ADR 001: Vertical Slice Architecture](./001-vertical-slice-architecture.md)
- [ADR 004: TSyringe for DI](./004-tsyringe-di.md)
