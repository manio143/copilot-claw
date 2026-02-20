# Model Selection Strategy

**Problem:** Different tasks have different requirements. How do we choose the right model for each purpose?

**Date:** 2026-02-20

---

## Available Models (Copilot SDK)

From the SDK documentation, you can use any model available via Copilot CLI:

```typescript
// Check available models at runtime
const models = await client.listModels();
console.log(models);
```

**Common models (as of Jan 2026):**
- `gpt-4.1` - Latest GPT-4 iteration
- `gpt-5` - Next-gen reasoning
- `claude-sonnet-4.5` - Balanced performance
- `claude-opus-4` - Maximum capability
- `o1` - Advanced reasoning model
- `o1-mini` - Fast reasoning
- Model names vary; use `listModels()` for current list

**Model characteristics:**

| Model | Speed | Cost | Context | Reasoning | Best For |
|-------|-------|------|---------|-----------|----------|
| gpt-5 | Fast | Medium | 200k | Excellent | Main conversation |
| claude-sonnet-4.5 | Fast | Low | 200k | Good | Sub-agents, summaries |
| claude-opus-4 | Slow | High | 200k | Excellent | Complex reasoning |
| gpt-4.1 | Medium | Medium | 128k | Very Good | General purpose |
| o1 | Slow | High | 128k | Best | Deep analysis |
| o1-mini | Fast | Low | 128k | Good | Quick reasoning |

---

## Model Selection Strategy

### Principle: Match Model to Task Complexity

```
Task Complexity
    ↓
┌─────────────────────────────────────────────┐
│  High Complexity (Deep Reasoning)           │
│  → claude-opus-4, o1                        │
│  - Complex problem solving                  │
│  - Multi-step planning                      │
│  - Critical decisions                       │
└─────────────────────────────────────────────┘
    ↓
┌─────────────────────────────────────────────┐
│  Medium Complexity (Balanced)               │
│  → gpt-5, claude-sonnet-4.5, gpt-4.1        │
│  - Main conversation                        │
│  - Code generation                          │
│  - Research                                 │
└─────────────────────────────────────────────┘
    ↓
┌─────────────────────────────────────────────┐
│  Low Complexity (Fast & Cheap)              │
│  → o1-mini, claude-sonnet-4.5               │
│  - Summarization                            │
│  - Memory extraction                        │
│  - Simple queries                           │
└─────────────────────────────────────────────┘
```

---

## Task-Based Model Selection

### 1. Main Agent Session

**Use case:** Primary user interaction, general assistance

**Recommendation:** `gpt-5` or `claude-sonnet-4.5`

```typescript
const mainSession = await client.createSession({
    model: config.mainModel || 'gpt-5',
    infiniteSessions: { enabled: true },
});
```

**Why:**
- ✅ Balanced performance/cost
- ✅ Good reasoning capability
- ✅ Fast response times
- ✅ Handles most tasks well

**Alternatives:**
- Power users: `claude-opus-4` (best quality, higher cost)
- Budget: `gpt-4.1` (good quality, lower cost)

---

### 2. Sub-Agent Tasks (Spawn)

**Use case:** Independent background tasks

**Recommendation:** Match complexity

```typescript
async function spawnTask(task: string, complexity: 'simple' | 'complex'): Promise<string> {
    const model = complexity === 'simple' 
        ? 'claude-sonnet-4.5'  // Fast, cheap
        : 'gpt-5';              // Better reasoning

    const subSession = await client.createSession({
        model,
        systemMessage: { content: getAgentPrompt(task) },
    });

    // Execute task...
}
```

**Examples:**

```typescript
// Simple task: fast model
await spawnTask('Search for latest TypeScript docs', 'simple');
// → Uses claude-sonnet-4.5 (fast, cheap)

// Complex task: better model
await spawnTask('Design scalable microservices architecture', 'complex');
// → Uses gpt-5 (better reasoning)
```

---

### 3. Fork Operations

**Use case:** Context-aware subtasks

**Recommendation:** Same as parent or cheaper

```typescript
async fork(options: ForkOptions): Promise<ForkResult> {
    // Option 1: Same model as parent (preserve quality)
    const model = options.model || this.session.config.model;

    // Option 2: Cheaper model for simple forks
    const model = options.complexity === 'simple'
        ? 'claude-sonnet-4.5'
        : this.session.config.model;

    const childSession = await this.client.createSession({
        model,
        // ... rest of config
    });
}
```

**Decision tree:**

```
Fork complexity?
    │
    ├─ Simple (summarization, formatting)
    │   └─ Use cheaper model (claude-sonnet-4.5)
    │
    ├─ Medium (code generation, refactoring)
    │   └─ Use same model as parent
    │
    └─ Complex (architecture design, deep analysis)
        └─ Use best model (claude-opus-4, o1)
```

---

### 4. Memory Extraction & Summarization

**Use case:** Extract facts before compaction, summarize conversations

**Recommendation:** Fast, cheap model

```typescript
async extractMemories(history: Message[]): Promise<Memory[]> {
    // Use fast, cheap model for extraction
    const extractorSession = await this.client.createSession({
        model: 'claude-sonnet-4.5',  // Fast & cheap
    });

    const memories = await extractorSession.sendAndWait({
        prompt: `Extract important facts from this conversation:\n${history}`,
    });

    await extractorSession.destroy();
    return parseMemories(memories);
}
```

**Why cheap model?**
- ✅ Extraction is straightforward (not complex reasoning)
- ✅ Happens frequently (cost adds up)
- ✅ Speed matters (part of compaction process)

---

### 5. Code Generation

**Use case:** Writing code, refactoring

**Recommendation:** `gpt-5` or specialized model if available

```typescript
const codeSession = await client.createSession({
    model: 'gpt-5',  // Good at code
    systemMessage: {
        content: 'You are an expert programmer. Write clean, idiomatic code.',
    },
});
```

**For complex code:**
```typescript
// Use reasoning model for architectural decisions
const architectSession = await client.createSession({
    model: 'o1',  // Deep reasoning
    reasoningEffort: 'high',  // Use extended reasoning
});
```

---

### 6. Research & Web Search

**Use case:** Information gathering, fact-checking

**Recommendation:** Fast model (research is I/O bound)

```typescript
const researchSession = await client.createSession({
    model: 'claude-sonnet-4.5',  // Fast, cheap
    tools: [braveSearchTool, webFetchTool],
});
```

**Why fast model?**
- ✅ Most time spent in tool calls (web search, fetching)
- ✅ Synthesis is straightforward
- ✅ Cost-effective for high-volume research

---

### 7. Complex Problem Solving

**Use case:** Architectural design, deep analysis, critical decisions

**Recommendation:** Best reasoning model

```typescript
const reasoningSession = await client.createSession({
    model: 'o1',  // Best reasoning
    reasoningEffort: 'high',  // Use extended reasoning
});

// Or Claude Opus for balanced reasoning
const balancedSession = await client.createSession({
    model: 'claude-opus-4',  // Excellent reasoning, faster than o1
});
```

**Use cases:**
- System architecture design
- Security analysis
- Business-critical decisions
- Complex debugging

---

## Configuration-Based Model Selection

### User Config

```json
{
  "models": {
    "main": "gpt-5",
    "subAgents": {
      "simple": "claude-sonnet-4.5",
      "complex": "gpt-5"
    },
    "memory": {
      "extraction": "claude-sonnet-4.5",
      "summarization": "claude-sonnet-4.5"
    },
    "code": {
      "generation": "gpt-5",
      "review": "gpt-5"
    },
    "research": "claude-sonnet-4.5",
    "reasoning": "o1"
  },
  "fallback": "gpt-4.1",
  "autoSelect": true
}
```

### Model Selector Class

```typescript
export class ModelSelector {
    private config: ModelConfig;

    constructor(config: ModelConfig) {
        this.config = config;
    }

    selectForTask(task: TaskType, complexity?: 'simple' | 'medium' | 'complex'): string {
        if (!this.config.autoSelect) {
            return this.config.main;
        }

        switch (task) {
            case 'main':
                return this.config.models.main;

            case 'sub-agent':
                if (complexity === 'simple') {
                    return this.config.models.subAgents.simple;
                } else {
                    return this.config.models.subAgents.complex;
                }

            case 'memory-extraction':
                return this.config.models.memory.extraction;

            case 'summarization':
                return this.config.models.memory.summarization;

            case 'code-generation':
                return this.config.models.code.generation;

            case 'code-review':
                return this.config.models.code.review;

            case 'research':
                return this.config.models.research;

            case 'reasoning':
                return this.config.models.reasoning;

            default:
                return this.config.fallback;
        }
    }

    async selectBestAvailable(
        preferred: string[],
        client: CopilotClient
    ): Promise<string> {
        // Get available models
        const available = await client.listModels();
        const availableNames = available.map(m => m.name);

        // Find first preferred model that's available
        for (const model of preferred) {
            if (availableNames.includes(model)) {
                return model;
            }
        }

        // Fallback
        return this.config.fallback;
    }
}

// Usage
const selector = new ModelSelector(config);

const mainModel = selector.selectForTask('main');
const memoryModel = selector.selectForTask('memory-extraction');
const reasoningModel = selector.selectForTask('reasoning');
```

---

## Auto-Selection Based on Task Analysis

**Intelligent model selection:**

```typescript
class SmartModelSelector extends ModelSelector {
    async analyzeTaskComplexity(task: string): Promise<'simple' | 'medium' | 'complex'> {
        // Keyword-based heuristics
        const simpleKeywords = ['summarize', 'list', 'find', 'search', 'lookup'];
        const complexKeywords = ['design', 'architect', 'analyze', 'debug', 'optimize'];

        const taskLower = task.toLowerCase();

        // Check for simple task indicators
        if (simpleKeywords.some(kw => taskLower.includes(kw))) {
            return 'simple';
        }

        // Check for complex task indicators
        if (complexKeywords.some(kw => taskLower.includes(kw))) {
            return 'complex';
        }

        // Check length (longer tasks often more complex)
        if (task.length > 500) {
            return 'complex';
        }

        // Default to medium
        return 'medium';
    }

    async selectForTaskWithAnalysis(task: string): Promise<string> {
        const complexity = await this.analyzeTaskComplexity(task);
        return this.selectForTask('sub-agent', complexity);
    }
}

// Usage
const selector = new SmartModelSelector(config);

// Auto-detects complexity and picks model
const model = await selector.selectForTaskWithAnalysis(
    'Design a scalable microservices architecture'
);
// → Returns 'claude-opus-4' (complex task detected)
```

---

## Reasoning Effort Configuration

**Some models support reasoning effort levels:**

```typescript
const session = await client.createSession({
    model: 'o1',
    reasoningEffort: 'high',  // 'low' | 'medium' | 'high' | 'xhigh'
});
```

**When to use:**

| Effort | Use Case | Speed | Cost |
|--------|----------|-------|------|
| low | Quick answers | Fast | Low |
| medium | General tasks | Medium | Medium |
| high | Complex problems | Slow | High |
| xhigh | Critical decisions | Very Slow | Very High |

**Decision tree:**

```typescript
function selectReasoningEffort(task: string): 'low' | 'medium' | 'high' | 'xhigh' {
    if (task.includes('critical') || task.includes('security')) {
        return 'xhigh';  // Critical tasks
    }

    if (task.includes('design') || task.includes('architect')) {
        return 'high';  // Complex design
    }

    if (task.includes('debug') || task.includes('analyze')) {
        return 'medium';  // Standard analysis
    }

    return 'low';  // Quick tasks
}
```

---

## Cost Optimization

### Cost-Aware Model Selection

```typescript
interface ModelCost {
    name: string;
    costPerToken: number;  // Input + output average
    speed: number;         // Relative speed (1.0 = baseline)
}

class CostOptimizedSelector extends SmartModelSelector {
    private costs: ModelCost[] = [
        { name: 'claude-sonnet-4.5', costPerToken: 0.003, speed: 1.5 },
        { name: 'gpt-4.1', costPerToken: 0.005, speed: 1.2 },
        { name: 'gpt-5', costPerToken: 0.008, speed: 1.0 },
        { name: 'claude-opus-4', costPerToken: 0.015, speed: 0.8 },
        { name: 'o1', costPerToken: 0.020, speed: 0.5 },
    ];

    selectWithBudget(
        task: string,
        complexity: string,
        maxCostPerRequest: number
    ): string {
        // Filter models within budget
        const affordable = this.costs.filter(
            m => m.costPerToken * 1000 < maxCostPerRequest  // Est. 1k tokens
        );

        if (affordable.length === 0) {
            return this.config.fallback;
        }

        // Pick best affordable model for complexity
        if (complexity === 'complex') {
            return affordable[affordable.length - 1].name;  // Most expensive affordable
        } else {
            return affordable[0].name;  // Cheapest
        }
    }
}

// Usage
const model = selector.selectWithBudget(
    'Summarize this conversation',
    'simple',
    0.01  // Max $0.01 per request
);
// → Returns 'claude-sonnet-4.5' (fast & cheap)
```

---

## Model Fallback Chain

**If preferred model unavailable, fall back gracefully:**

```typescript
class RobustModelSelector extends CostOptimizedSelector {
    async selectWithFallback(
        task: TaskType,
        complexity?: string
    ): Promise<string> {
        // Build fallback chain based on task
        const chain = this.buildFallbackChain(task, complexity);

        // Get available models
        const available = await this.client.listModels();
        const availableNames = available.map(m => m.name);

        // Find first available model in chain
        for (const model of chain) {
            if (availableNames.includes(model)) {
                console.log(`Selected model: ${model}`);
                return model;
            }
        }

        // Ultimate fallback
        console.warn(`No preferred models available, using: ${this.config.fallback}`);
        return this.config.fallback;
    }

    private buildFallbackChain(
        task: TaskType,
        complexity?: string
    ): string[] {
        switch (task) {
            case 'main':
                return ['gpt-5', 'claude-sonnet-4.5', 'gpt-4.1'];

            case 'reasoning':
                return ['o1', 'claude-opus-4', 'gpt-5', 'gpt-4.1'];

            case 'memory-extraction':
                return ['claude-sonnet-4.5', 'gpt-4.1', 'gpt-5'];

            case 'sub-agent':
                if (complexity === 'simple') {
                    return ['claude-sonnet-4.5', 'gpt-4.1'];
                } else {
                    return ['gpt-5', 'claude-opus-4', 'gpt-4.1'];
                }

            default:
                return ['gpt-5', 'gpt-4.1'];
        }
    }
}
```

---

## Model Switching Mid-Session

**Switch models based on conversation evolution:**

```typescript
class AdaptiveSession {
    private currentModel: string;
    private session: CopilotSession;
    private messageCount = 0;

    async send(prompt: string): Promise<string> {
        this.messageCount++;

        // Check if we should upgrade/downgrade model
        const newModel = await this.evaluateModelNeed(prompt);

        if (newModel !== this.currentModel) {
            console.log(`🔄 Switching model: ${this.currentModel} → ${newModel}`);
            await this.switchModel(newModel);
        }

        return await this.session.sendAndWait({ prompt });
    }

    private async evaluateModelNeed(prompt: string): Promise<string> {
        // Upgrade to better model if task becomes complex
        if (this.detectComplexity(prompt) === 'high') {
            return 'claude-opus-4';  // Upgrade
        }

        // Downgrade if simple task after complex one
        if (this.detectComplexity(prompt) === 'low' && this.currentModel === 'claude-opus-4') {
            return 'gpt-5';  // Downgrade
        }

        return this.currentModel;  // Keep current
    }

    private async switchModel(newModel: string): Promise<void> {
        // Get current history
        const history = await this.session.getMessages();

        // Destroy old session
        await this.session.destroy();

        // Create new session with new model
        this.session = await this.client.createSession({
            model: newModel,
        });

        // Replay recent context
        await this.replayContext(history.slice(-5));

        this.currentModel = newModel;
    }
}
```

---

## Model Performance Tracking

**Track which models work best for different tasks:**

```typescript
interface ModelPerformance {
    model: string;
    task: string;
    successRate: number;
    avgResponseTime: number;
    avgCost: number;
    samples: number;
}

class ModelPerformanceTracker {
    private stats = new Map<string, ModelPerformance>();

    recordUsage(
        model: string,
        task: string,
        success: boolean,
        responseTime: number,
        cost: number
    ): void {
        const key = `${model}:${task}`;
        const existing = this.stats.get(key) || {
            model,
            task,
            successRate: 0,
            avgResponseTime: 0,
            avgCost: 0,
            samples: 0,
        };

        // Update running averages
        const n = existing.samples;
        existing.successRate = (existing.successRate * n + (success ? 1 : 0)) / (n + 1);
        existing.avgResponseTime = (existing.avgResponseTime * n + responseTime) / (n + 1);
        existing.avgCost = (existing.avgCost * n + cost) / (n + 1);
        existing.samples++;

        this.stats.set(key, existing);
    }

    getBestModelForTask(task: string): string | null {
        const candidates = Array.from(this.stats.values())
            .filter(s => s.task === task && s.samples >= 3)  // Min samples
            .sort((a, b) => {
                // Score = success rate * speed / cost
                const scoreA = a.successRate * (1000 / a.avgResponseTime) / a.avgCost;
                const scoreB = b.successRate * (1000 / b.avgResponseTime) / b.avgCost;
                return scoreB - scoreA;
            });

        return candidates[0]?.model || null;
    }

    getReport(): string {
        let report = '# Model Performance Report\n\n';

        for (const [key, perf] of this.stats) {
            report += `## ${key}\n`;
            report += `- Success Rate: ${(perf.successRate * 100).toFixed(1)}%\n`;
            report += `- Avg Response Time: ${perf.avgResponseTime.toFixed(0)}ms\n`;
            report += `- Avg Cost: $${perf.avgCost.toFixed(4)}\n`;
            report += `- Samples: ${perf.samples}\n\n`;
        }

        return report;
    }
}

// Usage
const tracker = new ModelPerformanceTracker();

// Track every request
const start = Date.now();
const result = await session.sendAndWait({ prompt });
const elapsed = Date.now() - start;

tracker.recordUsage(
    'gpt-5',
    'code-generation',
    result.success,
    elapsed,
    0.05  // Estimated cost
);

// Later, get insights
const bestModel = tracker.getBestModelForTask('code-generation');
console.log(`Best model for code generation: ${bestModel}`);
```

---

## Configuration UI (Future)

**Allow users to customize model preferences:**

```typescript
interface ModelPreferences {
    prioritize: 'cost' | 'speed' | 'quality';
    budget?: {
        daily: number;      // Max $ per day
        perRequest: number; // Max $ per request
    };
    modelOverrides?: {
        [task: string]: string;
    };
}

class UserConfiguredSelector extends RobustModelSelector {
    constructor(
        config: ModelConfig,
        private preferences: ModelPreferences
    ) {
        super(config);
    }

    selectForTask(task: TaskType, complexity?: string): string {
        // Check for user override
        if (this.preferences.modelOverrides?.[task]) {
            return this.preferences.modelOverrides[task];
        }

        // Apply user preferences
        if (this.preferences.prioritize === 'cost') {
            return this.selectCheapestForTask(task);
        } else if (this.preferences.prioritize === 'speed') {
            return this.selectFastestForTask(task);
        } else {
            return super.selectForTask(task, complexity);
        }
    }
}
```

---

## Summary Table: Model Selection by Task

| Task | Recommended Model | Reasoning |
|------|-------------------|-----------|
| **Main conversation** | gpt-5, claude-sonnet-4.5 | Balanced performance/cost |
| **Sub-agent (simple)** | claude-sonnet-4.5 | Fast, cheap, good enough |
| **Sub-agent (complex)** | gpt-5, claude-opus-4 | Better reasoning needed |
| **Fork (simple)** | claude-sonnet-4.5 | Cheap for frequent ops |
| **Fork (complex)** | Same as parent | Preserve quality |
| **Memory extraction** | claude-sonnet-4.5 | Straightforward task |
| **Summarization** | claude-sonnet-4.5 | Fast, cheap, frequent |
| **Code generation** | gpt-5 | Good at code |
| **Code review** | gpt-5, o1 | Reasoning for bugs |
| **Research** | claude-sonnet-4.5 | I/O bound, speed matters |
| **Reasoning** | o1, claude-opus-4 | Best reasoning |
| **Architecture design** | claude-opus-4, o1 | Complex problem solving |
| **Quick answers** | claude-sonnet-4.5 | Speed matters |

---

## Implementation Checklist

- [ ] `ModelSelector` class with config-based selection
- [ ] Task complexity analyzer
- [ ] Cost-aware selection
- [ ] Fallback chain
- [ ] Performance tracking
- [ ] Model switching mid-session
- [ ] User preferences support
- [ ] Config file with model mappings
- [ ] Dynamic model availability check

---

## Recommended Default Config

```json
{
  "models": {
    "main": "gpt-5",
    "subAgents": {
      "simple": "claude-sonnet-4.5",
      "complex": "gpt-5"
    },
    "memory": {
      "extraction": "claude-sonnet-4.5",
      "summarization": "claude-sonnet-4.5"
    },
    "code": {
      "generation": "gpt-5",
      "review": "gpt-5"
    },
    "research": "claude-sonnet-4.5",
    "reasoning": "o1"
  },
  "fallback": "gpt-4.1",
  "autoSelect": true,
  "preferences": {
    "prioritize": "quality",
    "budget": {
      "daily": 10.0,
      "perRequest": 0.50
    }
  }
}
```

---

## Next Steps

1. Implement `ModelSelector` class
2. Add to session creation logic
3. Test with different models
4. Track performance over time
5. Iterate based on real usage

**Key principle:** Start with good defaults, allow customization, optimize based on data.
