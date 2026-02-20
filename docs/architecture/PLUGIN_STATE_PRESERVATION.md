# Plugin State Preservation Strategy

## Overview

Strategy for preserving agent session state during plugin hot-reload.

## Design Principles

1. **Plugins are stateless** - Tools are pure functions, no state to preserve
2. **Agent session owns state** - Conversation history, context managed by session
3. **Event-driven coordination** - EventBus coordinates reload lifecycle
4. **Non-disruptive reload** - Agent continues operating smoothly

## Lifecycle Events

### 1. Before Reload: `plugin.before_reload`

**Emitted:** Before unloading plugin  
**Purpose:** Allow agent session to prepare for reload  
**Data:** `{ pluginId: string }`

**Agent Session Actions:**
- Pause active tool calls (if any)
- Save pending operations
- Prepare for tool re-registration

### 2. Unload: `plugin.unloaded`

**Emitted:** After plugin unloaded  
**Purpose:** Notify that tools are temporarily unavailable  
**Data:** `{ pluginId: string, pluginName: string }`

**Agent Session Actions:**
- Mark tools as unavailable
- Queue requests if needed

### 3. Load: `plugin.loaded`

**Emitted:** After plugin loaded  
**Purpose:** Notify that plugin is available  
**Data:** `{ plugin: string }` (plugin ID)

**Agent Session Actions:**
- Register new tools
- Resume operations

### 4. After Reload: `plugin.after_reload`

**Emitted:** After successful reload  
**Purpose:** Allow agent session to adapt to changes  
**Data:** `{ pluginId: string }`

**Agent Session Actions:**
- Verify tool availability
- Resume paused operations
- Update internal state

### 5. Reload Complete: `plugin.reloaded`

**Emitted:** Final confirmation of successful reload  
**Purpose:** Log/audit reload success  
**Data:** `{ pluginId: string, pluginName: string, directory: string }`

## State Categories

### Preserved Automatically

1. **Tool Registry** - IToolRegistry tracks all tools
2. **Plugin Metadata** - Re-read from skill.json
3. **Plugin Instructions** - Re-read from SKILL.md
4. **Conversation History** - Managed by agent session (unaffected)

### Not Preserved (Stateless)

1. **Tool Execution State** - Tools are pure functions
2. **Plugin Runtime State** - Plugins don't maintain state

### Future Work (Phase 2+)

1. **Stateful Plugins**
   - Plugin-specific state serialization
   - State restoration after reload
   - Versioned state migration

2. **Active Operation Handling**
   - Pause/resume active tool calls
   - Transaction-like reload (all-or-nothing)
   - Rollback on reload failure

3. **Advanced Coordination**
   - Agent session coordination protocol
   - Graceful degradation during reload
   - Partial functionality during reload

## Safety Checks

### Current (Phase 1)

- ✅ Always allow reload (stateless plugins)
- ✅ Event-driven coordination
- ✅ Tool registry preserved

### Future (Phase 2+)

- ⏳ Check for active operations
- ⏳ Block reload if critical operation in progress
- ⏳ Queue reload requests

## Example: Agent Session Integration

```typescript
// Agent session subscribes to reload events
eventBus.subscribe((event) => {
  if (event.eventName === 'plugin.before_reload') {
    console.log('Preparing for plugin reload:', event.payload.pluginId);
    // Pause active operations if needed
  }
  
  if (event.eventName === 'plugin.after_reload') {
    console.log('Plugin reloaded:', event.payload.pluginId);
    // Resume operations, verify tools available
  }
});
```

## Testing Strategy

1. **Unit Tests**
   - State preservation methods
   - Event emission verification

2. **Integration Tests** (Phase 2)
   - Reload during active conversation
   - Tool availability before/after reload
   - Event ordering verification

3. **Manual Testing**
   - Edit plugin file while agent running
   - Verify smooth reload without interruption
   - Check tool availability after reload

## References

- `src/plugins/application/PluginOrchestrator.ts` - Implementation
- `docs/architecture/PLUGIN_HOT_RELOAD.md` - Overall hot-reload architecture
