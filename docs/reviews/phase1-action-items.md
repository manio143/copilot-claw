# Phase 1 Review - Action Items

**Generated:** 2026-02-20  
**Status:** Ready for implementation  
**Priority:** P0 items MUST be completed before production

---

## Immediate (P0 - Critical)

### 1. Add ShutdownManager Test Suite
- **Affects:** `src/agent/application/ShutdownManager.ts`
- **Time:** 3h
- **Current Coverage:** 0%
- **Target Coverage:** >80%
- **Impact:** High - shutdown reliability not verified
- **Acceptance Criteria:**
  - [ ] Test shutdown order (MCP → Plugins → Watchers → Sessions)
  - [ ] Test component shutdown failure handling
  - [ ] Test shutdown timeout behavior
  - [ ] Test graceful vs. forced shutdown
  - [ ] Test cleanup of event listeners
  - [ ] Test resource cleanup verification
- **Implementation:**
  ```typescript
  // tests/unit/agent/application/ShutdownManager.test.ts
  describe('ShutdownManager', () => {
    it('should shutdown components in correct order', async () => {
      // Verify: MCP disconnects first, then plugins unload, then watchers stop
    });
    
    it('should handle component shutdown failures gracefully', async () => {
      // Mock MCP disconnect failure, verify system continues shutdown
    });
    
    it('should timeout if component takes too long', async () => {
      // Mock slow component, verify timeout triggers
    });
    
    it('should cleanup all event listeners', async () => {
      // Verify no dangling listeners after shutdown
    });
  });
  ```

### 2. Optimize Tracing Performance Overhead
- **Affects:** All traced operations
- **Time:** 6h
- **Current:** 43% overhead (1.50ms vs 1.05ms)
- **Target:** <5% overhead
- **Impact:** High - production performance degradation
- **Acceptance Criteria:**
  - [ ] Implement sampling (configurable: 10% prod, 100% dev)
  - [ ] Use BatchSpanProcessor for exports
  - [ ] Add conditional attribute collection based on level
  - [ ] Add tracing level config (detailed/normal/minimal)
  - [ ] Performance test passes (<5% overhead)
  - [ ] Update documentation with tracing best practices
- **Implementation:**
  ```typescript
  // src/tracing/infrastructure/OpenTelemetryTracer.ts
  
  // Add sampling config
  interface TracingConfig {
    enabled: boolean;
    samplingRate: number; // 0.0 to 1.0
    level: 'detailed' | 'normal' | 'minimal';
    batchSize: number;
  }
  
  // Implement sampling
  span(name: string, fn: Function) {
    if (!this.shouldSample()) {
      return fn({ /* no-op span */ });
    }
    // ... existing logic
  }
  
  private shouldSample(): boolean {
    return Math.random() < this.config.samplingRate;
  }
  
  // Use BatchSpanProcessor
  const spanProcessor = new BatchSpanProcessor(exporter, {
    maxQueueSize: 2048,
    maxExportBatchSize: 512,
    scheduledDelayMillis: 5000
  });
  ```
- **Config Update:**
  ```json
  {
    "tracing": {
      "enabled": true,
      "samplingRate": 0.1,  // 10% in production
      "level": "normal",
      "batchSize": 512
    }
  }
  ```

---

## High Priority (P1 - Important)

### 3. AgentSessionManager Error Recovery Tests
- **Affects:** `src/agent/application/AgentSessionManager.ts`
- **Time:** 4h
- **Lines:** 258-281, 400-444
- **Current Coverage:** 75.47%
- **Target Coverage:** >85%
- **Acceptance Criteria:**
  - [ ] Test MCP initialization failure recovery
  - [ ] Test plugin discovery failure handling
  - [ ] Test partial initialization rollback
  - [ ] Test recovery from tool registration failures
  - [ ] Test state consistency after failures
- **Implementation:**
  ```typescript
  describe('AgentSessionManager - Error Recovery', () => {
    it('should rollback on MCP initialization failure', async () => {
      mockMCPManager.initialize.mockResolvedValue(Result.fail(new Error()));
      const result = await manager.initialize(config);
      
      expect(result.isFailure()).toBe(true);
      expect(mockPluginOrchestrator.disableHotReload).toHaveBeenCalled();
    });
    
    it('should handle partial plugin discovery failure', async () => {
      mockPluginOrchestrator.discoverAndLoadAll.mockResolvedValue(
        Result.ok([plugin1]) // Only 1 of 2 loaded
      );
      // Verify: system continues with loaded plugins
    });
  });
  ```

### 4. ProcessManager Windows Error Paths
- **Affects:** `src/core/infrastructure/ProcessManager.ts`
- **Time:** 3h
- **Lines:** 95-99, 140-150, 184-198
- **Current Coverage:** 63.90%
- **Target Coverage:** >75%
- **Acceptance Criteria:**
  - [ ] Test TASKKILL failure on Windows
  - [ ] Test process tree termination on Windows
  - [ ] Test graceful shutdown timeout
  - [ ] Test PID validation edge cases
  - [ ] Test zombie process handling
- **Implementation:**
  ```typescript
  describe('ProcessManager - Windows', () => {
    it('should handle TASKKILL failure gracefully', async () => {
      // Mock exec to fail
      // Verify fallback to SIGTERM
    });
    
    it('should terminate process tree on Windows', async () => {
      // Spawn parent with children
      // Kill parent
      // Verify all children also terminated
    });
  });
  ```

### 5. Clarify TODO Comments - Copilot SDK Integration
- **Affects:** `src/agent/application/AgentSessionManager.ts`
- **Time:** 1h (decision + documentation)
- **Lines:** 197, 303
- **Current:** Stubbed with TODO comments
- **Acceptance Criteria:**
  - [ ] Document if Phase 1 or Phase 2 work
  - [ ] If Phase 2: Remove from current scope, add to Phase 2 spec
  - [ ] If Phase 1: Implement or provide timeline
  - [ ] Update CHANGELOG.md with decision
- **Action:**
  - Review with product owner
  - Either implement or document as Phase 2
  - Remove TODO comments

### 6. MCPServerConnection Reconnect Logic Tests
- **Affects:** `src/mcp/infrastructure/MCPServerConnection.ts`
- **Time:** 3h
- **Lines:** 103-106
- **Current Coverage:** 100% (but edge cases missing)
- **Acceptance Criteria:**
  - [ ] Test exponential backoff retry
  - [ ] Test max retry limit
  - [ ] Test transient failure recovery
  - [ ] Test connection timeout
  - [ ] Test reconnect during active operations
- **Implementation:**
  ```typescript
  describe('MCPServerConnection - Reconnect', () => {
    it('should retry with exponential backoff', async () => {
      let attempts = 0;
      mockClient.connect.mockImplementation(() => {
        attempts++;
        if (attempts < 3) throw new Error('Connection failed');
        return Promise.resolve();
      });
      
      await connection.connect();
      
      // Verify: 3 attempts with increasing delays
      expect(attempts).toBe(3);
    });
    
    it('should give up after max retries', async () => {
      mockClient.connect.mockRejectedValue(new Error('Failed'));
      const result = await connection.connect();
      
      expect(result.isFailure()).toBe(true);
      expect(mockClient.connect).toHaveBeenCalledTimes(5); // max retries
    });
  });
  ```

### 7. PluginOrchestrator Hot-Reload Edge Cases
- **Affects:** `src/plugins/application/PluginOrchestrator.ts`
- **Time:** 4h
- **Lines:** 544-606
- **Acceptance Criteria:**
  - [ ] Test concurrent reload requests
  - [ ] Test reload during active tool execution
  - [ ] Test file watcher error during reload
  - [ ] Test plugin removal during reload
  - [ ] Test state consistency after reload failures
- **Implementation:**
  ```typescript
  describe('PluginOrchestrator - Hot-Reload Edge Cases', () => {
    it('should handle concurrent reload requests', async () => {
      const reload1 = orchestrator.reloadPlugin(pluginId);
      const reload2 = orchestrator.reloadPlugin(pluginId);
      
      const [result1, result2] = await Promise.all([reload1, reload2]);
      
      // Verify: Only one reload actually executed
      expect(mockLoadHandler.handle).toHaveBeenCalledTimes(1);
    });
    
    it('should prevent reload during tool execution', async () => {
      // Start tool execution
      const execution = toolExecutor.execute('plugin-tool', {});
      
      // Try reload
      const reload = orchestrator.reloadPlugin(pluginId);
      
      // Verify: Reload waits for execution to complete
    });
  });
  ```

---

## Medium Priority (P2 - Improvement)

### 8. PluginWatcher Stress Tests
- **Affects:** `src/plugins/application/PluginWatcher.ts`
- **Time:** 2h
- **Acceptance Criteria:**
  - [ ] Test 100 rapid file changes
  - [ ] Test file changes coalesced into single reload
  - [ ] Test memory usage during long-running watch
  - [ ] Test cleanup after repeated start/stop cycles
- **Implementation:**
  ```typescript
  it('should handle 100 rapid changes correctly', async () => {
    for (let i = 0; i < 100; i++) {
      fs.writeFileSync(manifestPath, JSON.stringify({ version: `1.0.${i}` }));
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    
    // Wait for debounce
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    // Verify: Only 1 reload event emitted (debounced)
    expect(reloadEvents).toHaveLength(1);
  });
  ```

### 9. CopilotCLI Error Handling Tests
- **Affects:** `src/core/infrastructure/CopilotCLI.ts`
- **Time:** 2h
- **Lines:** 105-137
- **Acceptance Criteria:**
  - [ ] Test CLI not found error
  - [ ] Test CLI version mismatch
  - [ ] Test CLI timeout
  - [ ] Test malformed CLI output
- **Implementation:**
  ```typescript
  describe('CopilotCLI - Error Handling', () => {
    it('should handle CLI not found', async () => {
      jest.spyOn(processManager, 'spawn').mockRejectedValue(
        new Error('ENOENT')
      );
      
      const result = await cli.execute(['--version']);
      expect(result.isFailure()).toBe(true);
    });
  });
  ```

### 10. FileSpanExporter Error Paths
- **Affects:** `src/tracing/infrastructure/FileSpanExporter.ts`
- **Time:** 2h
- **Lines:** 75, 100
- **Acceptance Criteria:**
  - [ ] Test file write failure (disk full)
  - [ ] Test directory creation failure
  - [ ] Test file rotation failure
  - [ ] Test cleanup on error
- **Implementation:**
  ```typescript
  describe('FileSpanExporter - Error Handling', () => {
    it('should handle disk full error', async () => {
      jest.spyOn(fs.promises, 'writeFile').mockRejectedValue(
        new Error('ENOSPC: no space left on device')
      );
      
      const result = await exporter.export([span]);
      
      // Verify: Error logged, no crash
      expect(mockLogger.error).toHaveBeenCalled();
      expect(result.code).toBe(ExportResultCode.FAILED);
    });
  });
  ```

### 11. SkillMdParser Edge Cases
- **Affects:** `src/plugins/application/SkillMdParser.ts`
- **Time:** 2h
- **Lines:** 114-117
- **Acceptance Criteria:**
  - [ ] Test empty markdown
  - [ ] Test markdown with no sections
  - [ ] Test malformed code blocks
  - [ ] Test UTF-8 edge cases
  - [ ] Test very large markdown files (>1MB)
- **Implementation:**
  ```typescript
  describe('SkillMdParser - Edge Cases', () => {
    it('should handle empty markdown', async () => {
      const result = await parser.parse('');
      expect(result.isSuccess()).toBe(true);
    });
    
    it('should handle malformed code blocks', async () => {
      const markdown = '```json\n{invalid json\n```';
      const result = await parser.parse(markdown);
      // Should still parse, but return raw content
    });
  });
  ```

### 12. Context Propagation Documentation
- **Affects:** Tracing documentation
- **Time:** 1h
- **Acceptance Criteria:**
  - [ ] Document current context propagation behavior
  - [ ] Document known limitations
  - [ ] Provide workarounds for manual propagation
  - [ ] Add examples to README
- **Implementation:**
  ```markdown
  ## Tracing - Context Propagation
  
  ### Current Behavior
  Child spans do not automatically inherit parent context in all scenarios.
  
  ### Workaround
  Pass context explicitly:
  
  \`\`\`typescript
  await parent.span('parent', async (parentSpan) => {
    const context = opentelemetry.trace.setSpan(opentelemetry.context.active(), parentSpan);
    
    await child.span('child', async (childSpan) => {
      // Child now inherits parent context
    }, context);
  });
  \`\`\`
  ```

---

## Low Priority (P3 - Nice to Have)

### 13. Add Dependency Graph Validation to CI
- **Affects:** Build pipeline
- **Time:** 1h
- **Acceptance Criteria:**
  - [ ] Install madge
  - [ ] Add circular dependency check to CI
  - [ ] Configure allowed dependencies
  - [ ] Fail build on violations
- **Implementation:**
  ```bash
  # package.json
  "scripts": {
    "check:deps": "madge --circular --extensions ts src/"
  }
  
  # .github/workflows/ci.yml
  - name: Check for circular dependencies
    run: npm run check:deps
  ```

### 14. Add Architecture Decision Records (ADRs)
- **Affects:** Documentation
- **Time:** 4h
- **Acceptance Criteria:**
  - [ ] Create docs/adr/ directory
  - [ ] Document: Why Result types over exceptions
  - [ ] Document: Plugin vs. MCP tool routing
  - [ ] Document: Event-driven vs. direct calls
  - [ ] Document: Hot-reload strategy
- **Template:**
  ```markdown
  # ADR-001: Use Result Types for Error Handling
  
  ## Status
  Accepted
  
  ## Context
  Need consistent error handling across domain layer.
  
  ## Decision
  Use Result<T, E> types instead of throwing exceptions.
  
  ## Consequences
  - Explicit error handling at call sites
  - Better type safety
  - More verbose code
  ```

### 15. Add Integration Smoke Tests
- **Affects:** Test suite
- **Time:** 3h
- **Acceptance Criteria:**
  - [ ] Test full bootstrap → initialize → shutdown cycle
  - [ ] Verify no resource leaks
  - [ ] Check for memory leaks
  - [ ] Verify all cleanup callbacks called
- **Implementation:**
  ```typescript
  describe('Smoke Test - Full Lifecycle', () => {
    it('should complete full lifecycle without leaks', async () => {
      const initialMemory = process.memoryUsage().heapUsed;
      
      // Bootstrap
      await bootstrap(config);
      
      // Initialize
      const manager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);
      await manager.initialize(sessionConfig);
      await manager.start();
      
      // Use
      await manager.sendMessage('test');
      
      // Shutdown
      await manager.stop();
      Container.reset();
      
      // Force GC
      if (global.gc) global.gc();
      
      const finalMemory = process.memoryUsage().heapUsed;
      const leaked = finalMemory - initialMemory;
      
      // Allow 5MB tolerance
      expect(leaked).toBeLessThan(5 * 1024 * 1024);
    });
  });
  ```

---

## Total Estimated Effort

### By Priority
- **P0 (Critical):** 9h
- **P1 (High):** 18h
- **P2 (Medium):** 9h
- **P3 (Low):** 8h

### **Total:** 44h (~5.5 days)

### Minimum for Production
**P0 only:** 9h (~1.2 days)

---

## Implementation Order

### Phase 1 (P0 - Before Production)
1. Add ShutdownManager tests (3h) - Day 1 AM
2. Optimize tracing overhead (6h) - Day 1 PM + Day 2 AM

### Phase 2 (P1 - First Sprint)
3. AgentSessionManager error recovery (4h) - Day 2 PM
4. ProcessManager Windows paths (3h) - Day 3 AM
5. Clarify TODO comments (1h) - Day 3 AM
6. MCP reconnect tests (3h) - Day 3 PM
7. Hot-reload edge cases (4h) - Day 4

### Phase 3 (P2 - Second Sprint)
8-12. All P2 items (9h) - Day 5

### Phase 4 (P3 - Backlog)
13-15. All P3 items (8h) - Day 6

---

## Success Criteria

✅ **Ready for Production:**
- [ ] All P0 items completed
- [ ] Test coverage >75% overall
- [ ] No failing tests
- [ ] Tracing overhead <5%
- [ ] Documentation updated
- [ ] Runbook created

✅ **High Quality:**
- [ ] All P1 items completed
- [ ] Test coverage >80% overall
- [ ] CI/CD includes dependency checks
- [ ] Architecture documented

✅ **Excellent:**
- [ ] All P0+P1+P2 items completed
- [ ] Test coverage >85% overall
- [ ] Smoke tests passing
- [ ] Performance benchmarks in CI

---

## Notes

- All time estimates include: implementation + testing + documentation
- Windows-specific tests may require Windows CI runner
- Performance tests should run on consistent hardware
- Some items may be done in parallel by multiple developers
- P0 items are BLOCKING for production deployment
