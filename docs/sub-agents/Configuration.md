# Sub-Agent System Configuration

Configuration options and schemas for the OpenClaw Sub-Agent System.

## Overview

The sub-agent system uses the Phase 0 `IConfigLoader` for all configuration. Settings are loaded from `config/default.json` and can be overridden by environment-specific files.

## Configuration Schema

### Root Configuration

```typescript
interface SubAgentConfig {
  models: ModelConfiguration;
  compaction: CompactionConfiguration;
  spawning: SpawningConfiguration;
  forking: ForkingConfiguration;
  tracing: TracingConfiguration;
}
```

---

## Model Configuration

Controls model selection and preferences.

```typescript
interface ModelConfiguration {
  default: string;                    // Default model
  preferredByTaskType: {
    code: string;
    analysis: string;
    creative: string;
    general: string;
  };
  complexityThresholds: {
    low: number;                      // 0-3: Simple tasks
    medium: number;                   // 4-6: Medium tasks
    high: number;                     // 7-10: Complex tasks
  };
  modelCosts: {
    [modelName: string]: {
      inputCostPer1kTokens: number;
      outputCostPer1kTokens: number;
    };
  };
  fallbackChain: string[];           // Fallback model list
}
```

### Example

```json
{
  "models": {
    "default": "github-copilot/claude-sonnet-4.5",
    "preferredByTaskType": {
      "code": "github-copilot/gpt-codex-5.3",
      "analysis": "github-copilot/claude-sonnet-4.5",
      "creative": "github-copilot/gpt-4",
      "general": "github-copilot/claude-sonnet-4.5"
    },
    "complexityThresholds": {
      "low": 3,
      "medium": 6,
      "high": 10
    },
    "modelCosts": {
      "github-copilot/gpt-codex-5.3": {
        "inputCostPer1kTokens": 0.003,
        "outputCostPer1kTokens": 0.006
      },
      "github-copilot/claude-sonnet-4.5": {
        "inputCostPer1kTokens": 0.003,
        "outputCostPer1kTokens": 0.015
      }
    },
    "fallbackChain": [
      "github-copilot/claude-sonnet-4.5",
      "github-copilot/gpt-4",
      "github-copilot/gpt-3.5-turbo"
    ]
  }
}
```

### Usage

```typescript
const configLoader = Container.resolve<IConfigLoader>(Tokens.ConfigLoader);
const config = await configLoader.load();
const defaultModel = config.models?.default || 'gpt-4';
```

---

## Compaction Configuration

Controls automatic context compaction behavior.

```typescript
interface CompactionConfiguration {
  enabled: boolean;                   // Enable auto-compaction
  maxMessages: number;                // Max messages before compaction
  maxTokens: number;                  // Max tokens before compaction
  triggerThreshold: number;           // Percentage (0-1) to trigger
  preserveRecentMessages: number;     // Messages to always keep
  outputDirectory: string;            // Directory for memory files
  memoryExtraction: {
    enabled: boolean;
    minImportance: number;            // 0-1 threshold
    aiSummary: boolean;               // Use AI for summaries
  };
  checkpointing: {
    enabled: boolean;
    intervalMessages: number;         // Checkpoint every N messages
    maxCheckpoints: number;           // Max checkpoints per session
  };
}
```

### Example

```json
{
  "compaction": {
    "enabled": true,
    "maxMessages": 100,
    "maxTokens": 50000,
    "triggerThreshold": 0.8,
    "preserveRecentMessages": 10,
    "outputDirectory": "./memory",
    "memoryExtraction": {
      "enabled": true,
      "minImportance": 0.6,
      "aiSummary": true
    },
    "checkpointing": {
      "enabled": true,
      "intervalMessages": 20,
      "maxCheckpoints": 5
    }
  }
}
```

### Behavior

- **Auto-compaction triggers** when:
  - Message count reaches `maxMessages * triggerThreshold`
  - Token count reaches `maxTokens * triggerThreshold`

- **Preservation**:
  - System messages always preserved
  - Recent N messages preserved (configurable)
  - Extracted memories stored to daily files

---

## Spawning Configuration

Controls sub-agent spawning behavior.

```typescript
interface SpawningConfiguration {
  defaultTimeout: number;             // Default timeout (ms)
  maxConcurrentSpawns: number;        // Max parallel spawns
  autoCleanup: boolean;               // Auto-cleanup completed agents
  cleanupDelay: number;               // Delay before cleanup (ms)
  defaultThinkingLevel: string;       // 'low' | 'medium' | 'high'
  retryPolicy: {
    enabled: boolean;
    maxRetries: number;
    backoffMs: number;
  };
  resourceLimits: {
    maxMemoryMb: number;
    maxTokensPerSpawn: number;
  };
}
```

### Example

```json
{
  "spawning": {
    "defaultTimeout": 300000,
    "maxConcurrentSpawns": 10,
    "autoCleanup": true,
    "cleanupDelay": 5000,
    "defaultThinkingLevel": "low",
    "retryPolicy": {
      "enabled": true,
      "maxRetries": 3,
      "backoffMs": 1000
    },
    "resourceLimits": {
      "maxMemoryMb": 512,
      "maxTokensPerSpawn": 10000
    }
  }
}
```

---

## Forking Configuration

Controls session forking behavior.

```typescript
interface ForkingConfiguration {
  defaultStrategy: ContextDepth;      // 'full' | 'recent' | 'summary'
  recentMessageCount: number;         // Default for 'recent' strategy
  summaryMaxTokens: number;           // Max tokens for summary
  summaryStyle: string;               // 'concise' | 'detailed'
  inheritSystemMessages: boolean;     // Always inherit system messages
  contextCloning: {
    deepCopy: boolean;                // Deep copy messages
    filterTypes: string[];            // Message types to include
  };
}
```

### Example

```json
{
  "forking": {
    "defaultStrategy": "recent",
    "recentMessageCount": 10,
    "summaryMaxTokens": 1000,
    "summaryStyle": "concise",
    "inheritSystemMessages": true,
    "contextCloning": {
      "deepCopy": true,
      "filterTypes": ["system", "user", "assistant"]
    }
  }
}
```

### Context Strategies

**Full Context:**
```json
{
  "defaultStrategy": "full"
}
```
- Clones entire conversation history
- Best for: Tasks requiring complete context
- Cost: Highest token usage

**Recent Context:**
```json
{
  "defaultStrategy": "recent",
  "recentMessageCount": 10
}
```
- Clones recent N messages
- Best for: Most use cases (balanced)
- Cost: Moderate token usage

**Summary Context:**
```json
{
  "defaultStrategy": "summary",
  "summaryMaxTokens": 1000
}
```
- AI-generated summary
- Best for: Very long conversations
- Cost: Lowest token usage

---

## Tracing Configuration

Controls tracing and observability.

```typescript
interface TracingConfiguration {
  enabled: boolean;
  outputDirectory: string;
  spanAttributes: {
    includeTaskContent: boolean;
    includeModelInfo: boolean;
    includeTokenCounts: boolean;
  };
  samplingRate: number;               // 0-1 (1 = trace all)
}
```

### Example

```json
{
  "tracing": {
    "enabled": true,
    "outputDirectory": "./.traces",
    "spanAttributes": {
      "includeTaskContent": true,
      "includeModelInfo": true,
      "includeTokenCounts": true
    },
    "samplingRate": 1.0
  }
}
```

---

## Complete Example Configuration

**`config/default.json`:**

```json
{
  "subAgents": {
    "models": {
      "default": "github-copilot/claude-sonnet-4.5",
      "preferredByTaskType": {
        "code": "github-copilot/gpt-codex-5.3",
        "analysis": "github-copilot/claude-sonnet-4.5",
        "creative": "github-copilot/gpt-4",
        "general": "github-copilot/claude-sonnet-4.5"
      },
      "complexityThresholds": {
        "low": 3,
        "medium": 6,
        "high": 10
      },
      "modelCosts": {
        "github-copilot/gpt-codex-5.3": {
          "inputCostPer1kTokens": 0.003,
          "outputCostPer1kTokens": 0.006
        }
      },
      "fallbackChain": [
        "github-copilot/claude-sonnet-4.5",
        "github-copilot/gpt-4"
      ]
    },
    "compaction": {
      "enabled": true,
      "maxMessages": 100,
      "maxTokens": 50000,
      "triggerThreshold": 0.8,
      "preserveRecentMessages": 10,
      "outputDirectory": "./memory",
      "memoryExtraction": {
        "enabled": true,
        "minImportance": 0.6,
        "aiSummary": true
      },
      "checkpointing": {
        "enabled": true,
        "intervalMessages": 20,
        "maxCheckpoints": 5
      }
    },
    "spawning": {
      "defaultTimeout": 300000,
      "maxConcurrentSpawns": 10,
      "autoCleanup": true,
      "cleanupDelay": 5000,
      "defaultThinkingLevel": "low",
      "retryPolicy": {
        "enabled": true,
        "maxRetries": 3,
        "backoffMs": 1000
      },
      "resourceLimits": {
        "maxMemoryMb": 512,
        "maxTokensPerSpawn": 10000
      }
    },
    "forking": {
      "defaultStrategy": "recent",
      "recentMessageCount": 10,
      "summaryMaxTokens": 1000,
      "summaryStyle": "concise",
      "inheritSystemMessages": true,
      "contextCloning": {
        "deepCopy": true,
        "filterTypes": ["system", "user", "assistant"]
      }
    },
    "tracing": {
      "enabled": true,
      "outputDirectory": "./.traces",
      "spanAttributes": {
        "includeTaskContent": true,
        "includeModelInfo": true,
        "includeTokenCounts": true
      },
      "samplingRate": 1.0
    }
  }
}
```

---

## Environment Variables

Override configuration via environment variables:

```bash
# Model selection
OPENCLAW_DEFAULT_MODEL=gpt-4
OPENCLAW_CODE_MODEL=gpt-codex-5.3

# Compaction
OPENCLAW_MAX_MESSAGES=150
OPENCLAW_AUTO_COMPACT=true
OPENCLAW_MEMORY_DIR=./custom-memory

# Spawning
OPENCLAW_SPAWN_TIMEOUT=600000
OPENCLAW_MAX_CONCURRENT=20
OPENCLAW_THINKING_LEVEL=medium

# Forking
OPENCLAW_FORK_STRATEGY=summary
OPENCLAW_RECENT_COUNT=15

# Tracing
OPENCLAW_TRACING_ENABLED=true
OPENCLAW_TRACE_DIR=./traces
```

---

## Runtime Configuration

### Loading Configuration

```typescript
import { Container, Tokens } from './composition/Container.js';
import { IConfigLoader } from './core/config/IConfigLoader.js';

const configLoader = Container.resolve<IConfigLoader>(Tokens.ConfigLoader);
const config = await configLoader.load();

// Access sub-agent config
const modelConfig = config.subAgents?.models;
const compactionConfig = config.subAgents?.compaction;
```

### Overriding at Runtime

```typescript
// Override specific settings
const manager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

await manager.spawn({
  task: 'Custom task',
  model: 'gpt-codex-5.3',     // Override model
  timeout: 60000,             // Override timeout
});
```

---

## Validation

Configuration is validated at startup:

- Required fields must be present
- Numeric values within valid ranges
- Model names must be valid
- Paths must be accessible

**Validation Errors:**
```typescript
ConfigValidationError: Invalid model configuration
  - models.complexityThresholds.high must be <= 10
  - models.default must be a valid model name
```

---

## Best Practices

### Development
```json
{
  "compaction": {
    "maxMessages": 50,
    "checkpointing": { "enabled": true }
  },
  "tracing": {
    "enabled": true,
    "samplingRate": 1.0
  }
}
```

### Production
```json
{
  "compaction": {
    "maxMessages": 200,
    "checkpointing": { "enabled": true, "maxCheckpoints": 10 }
  },
  "spawning": {
    "maxConcurrentSpawns": 50,
    "retryPolicy": { "enabled": true, "maxRetries": 5 }
  },
  "tracing": {
    "samplingRate": 0.1
  }
}
```

### Cost-Conscious
```json
{
  "models": {
    "default": "gpt-3.5-turbo",
    "fallbackChain": ["gpt-3.5-turbo"]
  },
  "forking": {
    "defaultStrategy": "summary"
  },
  "compaction": {
    "triggerThreshold": 0.7
  }
}
```

---

## See Also

- [API.md](./API.md) - API reference
- [Events.md](./Events.md) - Event schemas
- [Examples.md](./Examples.md) - Configuration examples
