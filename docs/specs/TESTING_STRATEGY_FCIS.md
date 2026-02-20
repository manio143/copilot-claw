# Testing Strategy: Functional Core, Imperative Shell

**Testing AI Agents with Non-Deterministic LLMs**

**Date:** 2026-02-20

---

## The Challenge

Traditional testing assumes **determinism:**
```typescript
// Traditional test
expect(add(2, 3)).toBe(5);  // ✅ Always true
```

**AI agents are non-deterministic:**
```typescript
// AI agent test (naive approach)
const response = await agent.chat("What is 2+3?");
expect(response).toBe("The answer is 5");  // ❌ Fragile!
// Actual: "2 plus 3 equals 5"
// Actual: "That would be 5!"
// Actual: "Five (5)"
```

**Problem:** LLM outputs vary even with the same input.

---

## Solution: Functional Core, Imperative Shell (FCIS)

**Pattern by Gary Bernhardt:**

```
┌─────────────────────────────────────────┐
│     Imperative Shell (I/O)              │
│  - LLM calls                            │
│  - File system                          │
│  - Database                             │
│  - Network                              │
│  (Non-deterministic, hard to test)      │
└──────────────┬──────────────────────────┘
               │ Data in/out
┌──────────────▼──────────────────────────┐
│     Functional Core (Pure Logic)        │
│  - Decision making                      │
│  - Data transformation                  │
│  - Business rules                       │
│  - Validation                           │
│  (Deterministic, easy to test)          │
└─────────────────────────────────────────┘
```

**Key insight:** 
- **Core:** Extract all decision logic into pure functions (deterministic)
- **Shell:** Keep I/O and LLM calls thin (minimal logic)
- **Test core exhaustively, shell minimally**

---

## Architecture for Testability

### 1. Separate Decision Logic from LLM Calls

**❌ Bad (mixed logic and I/O):**

```typescript
export class SubAgentManager {
    async spawnSubAgent(task: string): Promise<SubAgent> {
        // Decision logic mixed with LLM call
        const model = task.length > 100 ? 'claude-opus-4' : 'gpt-5';
        const complexity = this.analyzeComplexity(task);
        
        // LLM call
        const session = await this.client.createSession({ model });
        const response = await session.sendAndWait({ prompt: task });
        
        // More logic
        if (response.includes('error')) {
            // Retry with different model
        }
        
        return new SubAgent(session, response);
    }
}
```

**✅ Good (separated):**

```typescript
// ========================================
// FUNCTIONAL CORE (Pure, Deterministic)
// ========================================

export interface TaskAnalysis {
    complexity: 'simple' | 'medium' | 'complex';
    estimatedTokens: number;
    requiresReasoning: boolean;
    suggestedModel: string;
}

export class TaskAnalyzer {
    /**
     * Pure function: analyze task characteristics
     * No I/O, no side effects, deterministic
     */
    analyze(task: string): TaskAnalysis {
        const wordCount = task.split(/\s+/).length;
        const hasComplexKeywords = this.hasComplexKeywords(task);
        
        let complexity: TaskAnalysis['complexity'];
        if (wordCount > 200 || hasComplexKeywords) {
            complexity = 'complex';
        } else if (wordCount > 50) {
            complexity = 'medium';
        } else {
            complexity = 'simple';
        }
        
        const estimatedTokens = Math.ceil(wordCount * 1.3);
        const requiresReasoning = hasComplexKeywords;
        
        const suggestedModel = this.selectModel(complexity, requiresReasoning);
        
        return {
            complexity,
            estimatedTokens,
            requiresReasoning,
            suggestedModel,
        };
    }
    
    private hasComplexKeywords(task: string): boolean {
        const keywords = ['design', 'architect', 'analyze', 'debug', 'optimize'];
        return keywords.some(kw => task.toLowerCase().includes(kw));
    }
    
    private selectModel(
        complexity: string,
        requiresReasoning: boolean
    ): string {
        if (complexity === 'complex' || requiresReasoning) {
            return 'claude-opus-4';
        } else if (complexity === 'medium') {
            return 'gpt-5';
        } else {
            return 'claude-sonnet-4.5';
        }
    }
}

export class ResponseValidator {
    /**
     * Pure function: validate LLM response
     * Returns structured result with reasons
     */
    validate(response: string): ValidationResult {
        const issues: string[] = [];
        
        if (response.trim().length === 0) {
            issues.push('empty_response');
        }
        
        if (response.includes('[ERROR]')) {
            issues.push('error_marker');
        }
        
        if (response.length < 10) {
            issues.push('too_short');
        }
        
        if (response.length > 10000) {
            issues.push('too_long');
        }
        
        return {
            isValid: issues.length === 0,
            issues,
        };
    }
    
    shouldRetry(validation: ValidationResult): boolean {
        return validation.issues.includes('error_marker') ||
               validation.issues.includes('empty_response');
    }
}

// ========================================
// IMPERATIVE SHELL (I/O, Non-Deterministic)
// ========================================

export class SubAgentExecutor {
    constructor(
        private readonly client: CopilotClient,
        private readonly analyzer: TaskAnalyzer,        // Inject pure logic
        private readonly validator: ResponseValidator   // Inject pure logic
    ) {}
    
    /**
     * Imperative shell: orchestrates I/O
     * Delegates all logic to functional core
     */
    async execute(task: string): Promise<Result<SubAgentResult, Error>> {
        // Use pure function for decision
        const analysis = this.analyzer.analyze(task);
        
        // I/O: Create session
        const session = await this.client.createSession({
            model: analysis.suggestedModel,
        });
        
        // I/O: Call LLM
        const response = await session.sendAndWait({ prompt: task });
        
        // Use pure function for validation
        const validation = this.validator.validate(response.content);
        
        if (!validation.isValid && this.validator.shouldRetry(validation)) {
            // I/O: Retry with different model
            return this.retryWithFallbackModel(task, analysis);
        }
        
        return Result.ok({
            content: response.content,
            model: analysis.suggestedModel,
            analysis,
        });
    }
}
```

**What we achieved:**
- ✅ **TaskAnalyzer** is pure: easy to test, deterministic
- ✅ **ResponseValidator** is pure: easy to test, deterministic
- ✅ **SubAgentExecutor** is thin: just orchestrates I/O

---

## Testing Strategy by Layer

### Layer 1: Functional Core (Pure Logic) - Unit Tests

**Test exhaustively with traditional assertions:**

```typescript
// tests/unit/sub-agents/TaskAnalyzer.test.ts

describe('TaskAnalyzer', () => {
    const analyzer = new TaskAnalyzer();
    
    describe('analyze', () => {
        it('should classify simple task correctly', () => {
            const task = 'Search for TypeScript docs';
            
            const result = analyzer.analyze(task);
            
            expect(result.complexity).toBe('simple');
            expect(result.suggestedModel).toBe('claude-sonnet-4.5');
            expect(result.requiresReasoning).toBe(false);
        });
        
        it('should classify complex task correctly', () => {
            const task = 'Design a scalable microservices architecture';
            
            const result = analyzer.analyze(task);
            
            expect(result.complexity).toBe('complex');
            expect(result.suggestedModel).toBe('claude-opus-4');
            expect(result.requiresReasoning).toBe(true);
        });
        
        it('should estimate tokens based on word count', () => {
            const task = 'word '.repeat(100);  // 100 words
            
            const result = analyzer.analyze(task);
            
            expect(result.estimatedTokens).toBeGreaterThan(100);
            expect(result.estimatedTokens).toBeLessThan(150);
        });
    });
});

describe('ResponseValidator', () => {
    const validator = new ResponseValidator();
    
    describe('validate', () => {
        it('should accept valid response', () => {
            const response = 'This is a valid response with good content.';
            
            const result = validator.validate(response);
            
            expect(result.isValid).toBe(true);
            expect(result.issues).toHaveLength(0);
        });
        
        it('should reject empty response', () => {
            const response = '   ';
            
            const result = validator.validate(response);
            
            expect(result.isValid).toBe(false);
            expect(result.issues).toContain('empty_response');
        });
        
        it('should reject response with error marker', () => {
            const response = 'Some content [ERROR] failed';
            
            const result = validator.validate(response);
            
            expect(result.isValid).toBe(false);
            expect(result.issues).toContain('error_marker');
        });
    });
    
    describe('shouldRetry', () => {
        it('should retry on error marker', () => {
            const validation = { isValid: false, issues: ['error_marker'] };
            
            expect(validator.shouldRetry(validation)).toBe(true);
        });
        
        it('should not retry on too_long', () => {
            const validation = { isValid: false, issues: ['too_long'] };
            
            expect(validator.shouldRetry(validation)).toBe(false);
        });
    });
});
```

**Coverage goal:** 100% of functional core

---

### Layer 2: Imperative Shell - Integration Tests with Mocks

**Use mocks for LLM, test orchestration logic:**

```typescript
// tests/integration/sub-agents/SubAgentExecutor.test.ts

class MockCopilotClient {
    private responses = new Map<string, string>();
    
    setMockResponse(model: string, response: string) {
        this.responses.set(model, response);
    }
    
    async createSession(config: any) {
        return {
            sendAndWait: async ({ prompt }: any) => {
                const response = this.responses.get(config.model);
                if (!response) {
                    throw new Error('No mock response configured');
                }
                return { content: response };
            },
        };
    }
}

describe('SubAgentExecutor (Integration)', () => {
    let executor: SubAgentExecutor;
    let mockClient: MockCopilotClient;
    
    beforeEach(() => {
        mockClient = new MockCopilotClient();
        executor = new SubAgentExecutor(
            mockClient as any,
            new TaskAnalyzer(),
            new ResponseValidator()
        );
    });
    
    it('should execute simple task with fast model', async () => {
        // Arrange
        const task = 'Search for docs';
        mockClient.setMockResponse('claude-sonnet-4.5', 'Here are the docs...');
        
        // Act
        const result = await executor.execute(task);
        
        // Assert
        expect(result.isSuccess()).toBe(true);
        expect(result.value.model).toBe('claude-sonnet-4.5');
        expect(result.value.content).toContain('docs');
    });
    
    it('should execute complex task with reasoning model', async () => {
        // Arrange
        const task = 'Design a microservices architecture';
        mockClient.setMockResponse('claude-opus-4', 'Architecture design...');
        
        // Act
        const result = await executor.execute(task);
        
        // Assert
        expect(result.isSuccess()).toBe(true);
        expect(result.value.model).toBe('claude-opus-4');
        expect(result.value.analysis.requiresReasoning).toBe(true);
    });
    
    it('should retry on invalid response', async () => {
        // Arrange
        const task = 'Simple task';
        mockClient.setMockResponse('claude-sonnet-4.5', '[ERROR] Failed');
        mockClient.setMockResponse('gpt-5', 'Success response');
        
        // Act
        const result = await executor.execute(task);
        
        // Assert
        expect(result.isSuccess()).toBe(true);
        expect(result.value.content).toBe('Success response');
        expect(result.value.model).toBe('gpt-5');  // Fallback model
    });
});
```

**Coverage goal:** Test all orchestration paths, error handling

---

### Layer 3: Feature Boundaries - Contract Tests

**Test contracts between components without LLM:**

```typescript
// tests/contract/plugins-with-sub-agents.contract.test.ts

describe('Plugin + Sub-Agent Contract', () => {
    it('plugin tools should be available to sub-agents', async () => {
        // Arrange
        const pluginOrchestrator = container.resolve(PluginOrchestrator);
        const subAgentOrchestrator = container.resolve(SubAgentOrchestrator);
        
        // Load plugin
        const pluginResult = await pluginOrchestrator.loadPlugin('/mock/plugin');
        expect(pluginResult.isSuccess()).toBe(true);
        
        // Act: Get available tools for sub-agent
        const tools = await subAgentOrchestrator.getAvailableTools();
        
        // Assert: Plugin tools are included
        const pluginTools = tools.filter(t => t.source === 'plugin');
        expect(pluginTools.length).toBeGreaterThan(0);
        expect(pluginTools.map(t => t.name)).toContain('search_weather');
    });
});
```

---

### Layer 4: Property-Based Testing for LLM Outputs

**Instead of exact assertions, test properties:**

```typescript
import fc from 'fast-check';

describe('LLM Output Properties', () => {
    it('should always return valid JSON for structured output', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.string({ minLength: 10, maxLength: 100 }),  // Random input
                async (userQuery) => {
                    const response = await agent.ask(userQuery, {
                        outputFormat: 'json'
                    });
                    
                    // Property: output must be valid JSON
                    expect(() => JSON.parse(response)).not.toThrow();
                    
                    // Property: must have required fields
                    const parsed = JSON.parse(response);
                    expect(parsed).toHaveProperty('answer');
                }
            ),
            { numRuns: 50 }  // Test with 50 random inputs
        );
    });
    
    it('summarization should always be shorter than input', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.lorem({ minLength: 500 }),  // Random long text
                async (text) => {
                    const summary = await agent.summarize(text);
                    
                    // Property: summary must be shorter
                    expect(summary.length).toBeLessThan(text.length);
                    
                    // Property: summary must not be empty
                    expect(summary.trim().length).toBeGreaterThan(0);
                }
            ),
            { numRuns: 20 }
        );
    });
});
```

---

### Layer 5: Semantic Assertions for LLM Outputs

**Use LLM to validate LLM (meta-testing):**

```typescript
export class SemanticAssertion {
    constructor(private readonly llm: LLMClient) {}
    
    /**
     * Use LLM to validate if response satisfies criteria
     */
    async assertSatisfies(
        response: string,
        criteria: string
    ): Promise<boolean> {
        const prompt = `
Does the following response satisfy this criteria: "${criteria}"?

Response:
${response}

Answer with YES or NO only.
        `.trim();
        
        const result = await this.llm.ask(prompt, { temperature: 0 });
        return result.toLowerCase().includes('yes');
    }
    
    async assertContainsInformation(
        response: string,
        expectedInfo: string
    ): Promise<boolean> {
        const prompt = `
Does the following response contain information about: "${expectedInfo}"?

Response:
${response}

Answer with YES or NO only.
        `.trim();
        
        const result = await this.llm.ask(prompt, { temperature: 0 });
        return result.toLowerCase().includes('yes');
    }
}

// Usage in tests
describe('Agent Responses', () => {
    const semantic = new SemanticAssertion(llmClient);
    
    it('should provide helpful response about API design', async () => {
        const response = await agent.ask('How do I design a REST API?');
        
        // Semantic assertion (flexible)
        const isHelpful = await semantic.assertSatisfies(
            response,
            'provides helpful information about REST API design principles'
        );
        expect(isHelpful).toBe(true);
        
        const hasRelevantInfo = await semantic.assertContainsInformation(
            response,
            'HTTP methods and resource naming'
        );
        expect(hasRelevantInfo).toBe(true);
    });
});
```

---

### Layer 6: Snapshot Testing with Normalization

**For regression testing:**

```typescript
describe('Agent Output Regression', () => {
    it('should produce consistent structure for code generation', async () => {
        const task = 'Generate a TypeScript function to calculate factorial';
        
        const response = await agent.executeTask(task);
        
        // Normalize: remove exact code, keep structure
        const normalized = normalizeCodeResponse(response);
        
        expect(normalized).toMatchSnapshot();
    });
});

function normalizeCodeResponse(response: string): any {
    return {
        hasCodeBlock: response.includes('```'),
        language: extractLanguage(response),
        hasExplanation: response.length > 100,
        hasFunctionSignature: /function\s+\w+/.test(response),
        // Don't include exact code (non-deterministic)
    };
}
```

---

## Testing Pyramid for AI Agents

```
                    ▲
                   ╱ ╲
                  ╱ E2E╲           10% - Full agent with real LLM
                 ╱───────╲          (Smoke tests, critical paths)
                ╱─────────╲
               ╱Integration╲        20% - Component integration
              ╱─────────────╲       (Mocked LLM, test orchestration)
             ╱───────────────╲
            ╱  Functional Core╲     70% - Pure business logic
           ╱───────────────────╲    (Traditional unit tests)
          ╱─────────────────────╲
         ▼───────────────────────▼
```

**Distribution:**
- **70%** - Pure functional core (deterministic)
- **20%** - Integration with mocks
- **10%** - E2E with real LLM (expensive, slow)

---

## E2E Tests with Real LLM (Sparingly)

**Use for critical user journeys only:**

```typescript
describe('Critical User Journeys (E2E)', () => {
    // Mark as slow/expensive
    it.skip('should complete full research workflow', async () => {
        // This test runs against real LLM
        // Enable manually or in nightly CI only
        
        const agent = await createRealAgent();
        
        // 1. Ask agent to research topic
        const research = await agent.ask(
            'Research TypeScript best practices and create a summary'
        );
        
        // Flexible assertions (properties, not exact text)
        expect(research).toContain('TypeScript');
        expect(research.length).toBeGreaterThan(100);
        
        // 2. Agent should index research in memory
        await sleep(5000);  // Wait for indexing
        
        // 3. Search memory for research
        const searchResult = await agent.searchMemory('TypeScript best practices');
        expect(searchResult.results.length).toBeGreaterThan(0);
        
        // 4. Verify research was saved to file
        const files = await fs.readdir('./memory');
        expect(files.some(f => f.includes('research'))).toBe(true);
    }, 60000);  // Long timeout (60s)
});
```

**When to use E2E with real LLM:**
- ✅ Critical user journeys (once per feature)
- ✅ Smoke tests before release
- ✅ Nightly CI runs (not on every commit)
- ❌ Not for every test case
- ❌ Not for edge cases (use mocks instead)

---

## Assertion Strategies for Non-Deterministic Outputs

### 1. Schema Validation

```typescript
it('should return structured tool call result', async () => {
    const result = await agent.useTool('search_memory', { query: 'test' });
    
    // Validate structure, not exact content
    expect(result).toMatchObject({
        found: expect.any(Number),
        results: expect.arrayContaining([
            expect.objectContaining({
                text: expect.any(String),
                score: expect.any(Number),
                source: expect.any(String),
            }),
        ]),
    });
});
```

### 2. Pattern Matching

```typescript
it('should generate valid code', async () => {
    const code = await agent.generateCode('factorial function');
    
    // Use regex for flexible matching
    expect(code).toMatch(/function\s+\w+\s*\([^)]*\)/);
    expect(code).toMatch(/return/);
    expect(code).not.toMatch(/undefined|null/);  // No obvious errors
});
```

### 3. Range Assertions

```typescript
it('should provide reasonable summary length', async () => {
    const text = 'long text...'.repeat(100);
    const summary = await agent.summarize(text);
    
    // Range instead of exact value
    expect(summary.length).toBeGreaterThan(50);
    expect(summary.length).toBeLessThan(500);
    expect(summary.length).toBeLessThan(text.length);
});
```

### 4. Invariant Testing

```typescript
it('should maintain conversation context', async () => {
    await agent.chat('My name is Alice');
    const response = await agent.chat('What is my name?');
    
    // Invariant: agent should remember
    expect(response.toLowerCase()).toContain('alice');
});
```

---

## Mock Strategy for LLM

**Create deterministic mock responses:**

```typescript
export class DeterministicLLM implements ILLMClient {
    private responses = new Map<string, string>();
    
    addResponse(promptPattern: RegExp, response: string) {
        this.responses.set(promptPattern.toString(), response);
    }
    
    async ask(prompt: string, options?: any): Promise<string> {
        for (const [pattern, response] of this.responses) {
            const regex = new RegExp(pattern);
            if (regex.test(prompt)) {
                return response;
            }
        }
        
        throw new Error(`No mock response for prompt: ${prompt}`);
    }
}

// Usage in tests
const mockLLM = new DeterministicLLM();
mockLLM.addResponse(
    /design.*api/i,
    'Here are REST API design principles: 1. Use HTTP methods...'
);
mockLLM.addResponse(
    /what.*name/i,
    'Your name is Alice.'
);
```

---

## Testing Checklist

**For each feature:**

- [ ] **Functional Core**
  - [ ] All business logic extracted to pure functions
  - [ ] 100% unit test coverage with traditional assertions
  - [ ] Property-based tests for complex logic

- [ ] **Imperative Shell**
  - [ ] Thin orchestration layer (minimal logic)
  - [ ] Integration tests with mocked LLM
  - [ ] Test all error handling paths

- [ ] **Feature Boundaries**
  - [ ] Contract tests between components
  - [ ] Validate data contracts

- [ ] **LLM Interactions**
  - [ ] Schema validation for structured outputs
  - [ ] Property tests (output < input for summaries, etc.)
  - [ ] Semantic assertions for quality

- [ ] **E2E (Critical Only)**
  - [ ] Smoke test with real LLM
  - [ ] One happy path per major feature
  - [ ] Run nightly, not on every commit

---

## Example: Complete Test Suite for Sub-Agent Feature

```
tests/
├── unit/
│   └── sub-agents/
│       ├── TaskAnalyzer.test.ts              # Pure logic (100% coverage)
│       ├── ResponseValidator.test.ts         # Pure logic (100% coverage)
│       └── ModelSelector.test.ts             # Pure logic (100% coverage)
│
├── integration/
│   └── sub-agents/
│       ├── SubAgentExecutor.test.ts          # With mocked LLM
│       └── SubAgentOrchestrator.test.ts      # With mocked dependencies
│
├── contract/
│   └── sub-agents/
│       └── plugins-integration.test.ts       # Contract between slices
│
├── property/
│   └── sub-agents/
│       └── output-properties.test.ts         # Property-based tests
│
└── e2e/
    └── sub-agents/
        └── full-workflow.test.ts             # Real LLM (skip by default)
```

---

## Summary

### Key Principles

1. **Functional Core, Imperative Shell**
   - Extract ALL decision logic to pure functions
   - Keep LLM calls in thin shell
   - Test core exhaustively, shell minimally

2. **Testing Pyramid**
   - 70% unit tests (functional core)
   - 20% integration tests (with mocks)
   - 10% E2E (real LLM, critical only)

3. **Assertion Strategies**
   - Schema validation (structure, not content)
   - Property testing (invariants)
   - Semantic assertions (LLM validates LLM)
   - Range assertions (not exact values)

4. **Mock Strategy**
   - Deterministic mocks for 90% of tests
   - Real LLM for smoke tests only

### Benefits

| Approach | Benefit |
|----------|---------|
| **FCIS** | Maximize deterministic, testable code |
| **Pure functions** | Traditional testing, 100% coverage |
| **Mocked LLM** | Fast, reliable, cheap |
| **Property tests** | Find edge cases automatically |
| **Semantic assertions** | Flexible validation of LLM outputs |
| **Minimal E2E** | Confidence without cost |

### Result

✅ **Highly testable AI agent** with confidence despite non-determinism  
✅ **Fast test suite** (seconds, not minutes)  
✅ **Low cost** (few real LLM calls)  
✅ **High coverage** (90%+ of codebase)  
✅ **Reliable** (deterministic tests don't flake)

The secret: **Extract the determinism!** 🎯
