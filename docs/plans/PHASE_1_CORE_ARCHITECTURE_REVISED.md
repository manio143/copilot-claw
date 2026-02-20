# Phase 1: Core Architecture - Revised Plan

**Project:** OpenClaw Lite  
**Phase:** 1 - Core Architecture (REVISED)  
**Duration:** 3-4 weeks  
**Date Created:** 2026-02-20  
**Status:** Ready for Implementation  
**Revision:** 1.0 - Post Project Plan Review

---

## 📋 Revision Summary

This plan has been revised based on PROJECT_PLAN_REVIEW.md findings:

**✅ REMOVED (Moved to Phase 0):**
- ❌ PBI-1: Project Foundation & Architecture Setup
- ❌ PBI-5: Core Tracing Infrastructure  
- ❌ PBI-6: Event Bus Implementation
- ❌ PBI-8: Configuration System

**✅ ADDED:**
- ✨ PBI-1.9: Plugin Hot-Reload System (NEW)
- ✨ Advanced tracing instrumentation (enhanced)

**✅ UPDATED:**
- 🔄 PBI-3: Plugin Discovery System (enhanced with validation)
- 🔄 PBI-7: Agent Session Integration (enhanced)
- 🔄 Timeline adjusted to 3-4 weeks

**📊 Phase 0 Deliverables (Prerequisites):**
Before starting Phase 1, Phase 0 must deliver:
- ✅ Complete TypeScript project structure with vertical slices + DI
- ✅ Full configuration system with template expansion
- ✅ OpenTelemetry tracing (file-based exporter)
- ✅ InMemoryEventBus for cross-slice communication
- ✅ Basic plugin system (filesystem loading)
- ✅ Copilot SDK integration with model configuration
- ✅ CLI framework
- ✅ Testing infrastructure + master test strategy

---

## Phase 1 Overview

### Goals
Build on Phase 0's foundation to implement:
- **Cross-platform compatibility** (Windows + Linux paths, processes, MCP servers)
- **Advanced plugin capabilities** (enhanced discovery, validation, hot-reload)
- **Native MCP integration** (stdio + HTTP transports with tool registration)
- **Production-ready architecture** (instrumentation, error handling, observability)

### Success Criteria
- ✅ All tests pass on both Windows and Linux
- ✅ Can discover, validate, and load skills from filesystem
- ✅ Plugin hot-reload works without restarting agent
- ✅ Can connect to MCP servers (stdio + HTTP) on both platforms
- ✅ MCP tools registered and executable via agent
- ✅ All operations instrumented with OpenTelemetry
- ✅ Platform-specific paths work correctly on Windows + Linux
- ✅ Code coverage >80%
- ✅ Integration tests demonstrate full workflows

### Out of Scope (Future Phases)
- Sub-agent spawning (Phase 2)
- Semantic memory search (Phase 3)
- NPM plugin distribution (Phase 5)
- Advanced observability dashboards (Phase 4)
- Performance optimization (Phase 5)

---

## Product Backlog Items (PBIs)

### PBI-1: Platform Abstraction Layer
**Priority:** P0 (Critical)  
**Estimate:** 4 days  
**Owner:** Platform Team  
**Dependencies:** Phase 0 complete

**Description:**
Implement cross-platform abstractions for paths, process management, and platform detection to ensure Windows + Linux compatibility. Extends Phase 0's basic configuration with platform-specific defaults.

**Acceptance Criteria:**
- [ ] PlatformPaths class with getConfigDir(), getDataDir(), getWorkspaceDir(), etc.
- [ ] Paths work correctly on Windows (AppData) and Linux (~/.config, ~/.local/share)
- [ ] ProcessManager class with cross-platform spawn/kill
- [ ] CopilotCLI discovery working on both platforms
- [ ] Platform detection (isWindows, isLinux, isMac) accurate
- [ ] All standard directories created on startup
- [ ] Unit tests pass on both Windows and Linux
- [ ] CI pipeline tests on both platforms
- [ ] Platform-specific config defaults (e.g., path separators, shell)

**Related Specs:**
- CROSS_PLATFORM_ARCHITECTURE.md (sections: File Paths, Process Management)

**Tasks:**
- Task 1.1: Implement PlatformPaths (3 hours)
- Task 1.2: Implement ProcessManager (4 hours)
- Task 1.3: Implement CopilotCLI discovery (3 hours)
- Task 1.4: Platform-specific config defaults (2 hours)
- Task 1.5: Cross-platform integration tests (4 hours)
- Task 1.6: Setup CI for Windows + Linux (3 hours)

---

### PBI-2: Enhanced Plugin Discovery System
**Priority:** P0 (Critical)  
**Estimate:** 5 days  
**Owner:** Plugin Team  
**Dependencies:** PBI-1 (platform paths), Phase 0 (basic plugin system)

**Description:**
Enhance Phase 0's plugin system with robust discovery, validation, and metadata extraction. Includes filesystem scanning, skill.json validation, SKILL.md parsing, and comprehensive error handling.

**Acceptance Criteria:**
- [ ] PluginDiscoveryService scans multiple skill directories
- [ ] skill.json manifest validated against schema
- [ ] Missing/invalid manifests handled gracefully with clear errors
- [ ] SKILL.md content loaded and stored
- [ ] Plugin metadata extracted (name, version, type, dependencies)
- [ ] Multiple plugins discovered simultaneously
- [ ] Plugin conflicts detected (duplicate names, IDs)
- [ ] Follows vertical slice architecture
- [ ] Unit tests >85% coverage
- [ ] Integration tests with real skill directories

**Related Specs:**
- PLUGIN_DISCOVERY_SYSTEM.md (sections: Plugin Discovery Locations, Validation)
- CODE_ARCHITECTURE_GUIDE.md (Plugin Slice)

**Tasks:**
- Task 2.1: Implement PluginDiscoveryService (4 hours)
- Task 2.2: Implement skill.json schema validation (3 hours)
- Task 2.3: Implement SKILL.md parser (2 hours)
- Task 2.4: Implement conflict detection (3 hours)
- Task 2.5: Enhanced error handling and logging (3 hours)
- Task 2.6: Discovery integration tests (4 hours)
- Task 2.7: Multi-directory scanning (3 hours)

---

### PBI-3: MCP Integration Layer
**Priority:** P0 (Critical)  
**Estimate:** 7 days  
**Owner:** Integration Team  
**Dependencies:** PBI-1 (process management), Phase 0 (event bus, tracing)

**Description:**
Implement native MCP integration using @modelcontextprotocol/sdk with both stdio and HTTP transports. Includes server connection management, tool discovery, registration, and lifecycle management with reconnection logic.

**Acceptance Criteria:**
- [ ] MCPManager orchestrates multiple server connections
- [ ] MCPServerConnection wraps MCP SDK client
- [ ] stdio transport working (can connect to filesystem server)
- [ ] HTTP transport working (can connect to HTTP server)
- [ ] Tool discovery from MCP servers functional
- [ ] Tool namespacing handles collisions (server:tool format)
- [ ] Tools registered with Copilot SDK
- [ ] Reconnection logic with exponential backoff
- [ ] Config loaded from mcp.json (from Phase 0 ConfigLoader)
- [ ] Environment variable interpolation working
- [ ] Works on both Windows and Linux
- [ ] Integration test with real MCP servers passes
- [ ] Error handling for server crashes/disconnects

**Related Specs:**
- MCP_INTEGRATION_SPEC.md (full document)
- CROSS_PLATFORM_ARCHITECTURE.md (section: MCP Server Integration)

**Tasks:**
- Task 3.1: Install MCP SDK dependencies (1 hour)
- Task 3.2: Define MCP domain model (2 hours)
- Task 3.3: Implement MCPServerConnection (stdio) (6 hours)
- Task 3.4: Implement MCPServerConnection (HTTP) (4 hours)
- Task 3.5: Implement MCPToolRegistry with collision resolution (3 hours)
- Task 3.6: Implement MCPManager orchestrator (6 hours)
- Task 3.7: Implement reconnection logic (4 hours)
- Task 3.8: MCP configuration loading (3 hours)
- Task 3.9: Tool registration with Copilot SDK (4 hours)
- Task 3.10: Cross-platform MCP integration tests (5 hours)

---

### PBI-4: Advanced Tracing Instrumentation
**Priority:** P1 (High)  
**Estimate:** 3 days  
**Owner:** Observability Team  
**Dependencies:** Phase 0 (OpenTelemetry tracer), PBI-2, PBI-3

**Description:**
Enhance Phase 0's basic OpenTelemetry tracing with instrumentation across all Phase 1 operations. Wrap plugin discovery, MCP calls, and platform operations with spans. Add span attributes, events, and context propagation.

**Acceptance Criteria:**
- [ ] All plugin discovery operations traced
- [ ] All MCP server operations traced (connect, tool call, disconnect)
- [ ] Platform operations traced (process spawn, file access)
- [ ] Span attributes include relevant context (plugin name, server ID, tool name)
- [ ] Context propagation works across async operations
- [ ] Trace exporter writes to file (JSONL format from Phase 0)
- [ ] Performance overhead <5%
- [ ] Integration tests verify complete trace trees
- [ ] No breaking changes to Phase 0 tracer

**Related Specs:**
- CODE_ARCHITECTURE_GUIDE.md (sections: Instrumented Operations)
- PROJECT_PLAN_REVIEW.md (Redundancy #3 resolution)

**Tasks:**
- Task 4.1: Instrument PluginDiscoveryService (2 hours)
- Task 4.2: Instrument MCPManager operations (3 hours)
- Task 4.3: Instrument ProcessManager (2 hours)
- Task 4.4: Add span attributes and events (2 hours)
- Task 4.5: Verify context propagation (2 hours)
- Task 4.6: Performance benchmark (2 hours)
- Task 4.7: Tracing integration tests (3 hours)

---

### PBI-5: Plugin Hot-Reload System
**Priority:** P1 (High)  
**Estimate:** 3 days  
**Owner:** Plugin Team  
**Dependencies:** PBI-2 (enhanced plugin discovery)

**Description:**
Implement filesystem watching for skill directories with automatic plugin reload on changes. Enables development workflow without restarting agent. Preserves agent session state during reload.

**Acceptance Criteria:**
- [ ] Watch skill directories for changes (using chokidar)
- [ ] Detect changes to skill.json, SKILL.md, and scripts
- [ ] Reload plugin on change without restarting agent
- [ ] Update agent session tools on reload
- [ ] Preserve conversation state and context
- [ ] Works on both Windows and Linux
- [ ] Debouncing handles rapid changes (wait 500ms after last change)
- [ ] File system events logged for debugging
- [ ] Integration tests verify hot-reload flow
- [ ] Configuration option to enable/disable hot-reload

**Related Specs:**
- PLUGIN_DISCOVERY_SYSTEM.md (Hot-Reload section - to be added)
- PROJECT_PLAN_REVIEW.md (Gap #2 resolution)

**Tasks:**
- Task 5.1: Install chokidar dependency (1 hour)
- Task 5.2: Implement PluginWatcher class (4 hours)
- Task 5.3: Integrate with PluginManager (3 hours)
- Task 5.4: Handle tool re-registration with Copilot SDK (4 hours)
- Task 5.5: Implement state preservation logic (3 hours)
- Task 5.6: Add configuration for watch mode (2 hours)
- Task 5.7: Debouncing and error handling (2 hours)
- Task 5.8: Cross-platform hot-reload tests (4 hours)

---

### PBI-6: Agent Session Integration
**Priority:** P0 (Critical)  
**Estimate:** 4 days  
**Owner:** Agent Team  
**Dependencies:** PBI-2, PBI-3, PBI-4, PBI-5, Phase 0 (agent session, event bus)

**Description:**
Integrate all Phase 1 components (platform abstractions, enhanced plugins, MCP, tracing, hot-reload) into Copilot SDK agent session. Orchestrate initialization, tool registration, and lifecycle management.

**Acceptance Criteria:**
- [ ] Agent initializes with platform-specific paths
- [ ] All plugins discovered and loaded on startup
- [ ] MCP servers connected on startup
- [ ] System prompt includes all plugin instructions
- [ ] Tools from plugins registered with session
- [ ] Tools from MCP servers registered with session
- [ ] Hot-reload updates session tools dynamically
- [ ] Agent can execute plugin tools successfully
- [ ] Agent can execute MCP tools successfully
- [ ] All operations traced end-to-end
- [ ] Graceful shutdown of all components
- [ ] Cross-platform end-to-end test passes

**Related Specs:**
- PLUGIN_DISCOVERY_SYSTEM.md (section: Agent Integration)
- MCP_INTEGRATION_SPEC.md (section: Lifecycle Management)

**Tasks:**
- Task 6.1: Enhance agent initialization with Phase 1 components (4 hours)
- Task 6.2: Implement unified tool registry (3 hours)
- Task 6.3: Integrate hot-reload with session (3 hours)
- Task 6.4: System prompt builder with all instructions (2 hours)
- Task 6.5: Tool execution routing (plugin vs MCP) (3 hours)
- Task 6.6: Enhanced graceful shutdown (2 hours)
- Task 6.7: End-to-end integration tests (5 hours)

---

### PBI-7: Production Readiness & Polish
**Priority:** P1 (High)  
**Estimate:** 2 days  
**Owner:** Core Team  
**Dependencies:** All PBIs complete

**Description:**
Final polish, error handling improvements, documentation, and validation of all Phase 1 functionality. Ensure production-ready code quality.

**Acceptance Criteria:**
- [ ] All error cases have clear error messages
- [ ] Logging consistent across all components
- [ ] All public APIs documented with JSDoc
- [ ] README updated with Phase 1 features
- [ ] Architecture decision records (ADRs) written
- [ ] Developer setup guide complete
- [ ] Code coverage >80%
- [ ] No critical or high-priority bugs
- [ ] Performance benchmarks recorded
- [ ] Known issues documented

**Tasks:**
- Task 7.1: Error message audit and improvement (3 hours)
- Task 7.2: Logging consistency review (2 hours)
- Task 7.3: JSDoc documentation (4 hours)
- Task 7.4: README and setup guide (3 hours)
- Task 7.5: Write ADRs (3 hours)
- Task 7.6: Bug fixes and polish (4 hours)

---

## Timeline

### Week 1: Platform + Discovery
**Days 1-2:** PBI-1 (Platform Abstraction Layer)
**Days 3-5:** PBI-2 (Enhanced Plugin Discovery System)

**Deliverable:** Cross-platform abstractions working, enhanced plugin discovery with validation

---

### Week 2: MCP Integration
**Days 1-5:** PBI-3 (MCP Integration Layer)

**Deliverable:** Full MCP integration with stdio + HTTP transports, tool registration

---

### Week 3: Tracing + Hot-Reload
**Days 1-2:** PBI-4 (Advanced Tracing Instrumentation)
**Days 3-5:** PBI-5 (Plugin Hot-Reload System)

**Deliverable:** All operations instrumented, hot-reload working on both platforms

---

### Week 4: Integration + Polish
**Days 1-3:** PBI-6 (Agent Session Integration)
**Days 4-5:** PBI-7 (Production Readiness & Polish)

**Deliverable:** Fully integrated Phase 1, production-ready code

---

## Testing Strategy

### Unit Tests (Per PBI)
- Test components in isolation with mocked dependencies
- Test error scenarios and edge cases
- Test platform-specific logic on both Windows + Linux
- **Coverage target: >80%**

### Integration Tests (Per PBI)
- Test vertical slice end-to-end
- Test with real filesystem, processes, MCP servers
- Test cross-platform behavior
- **Coverage target: Major workflows**

### Cross-Platform Tests
- **CI/CD:** All tests run on Windows + Linux
- **Manual:** Test on both platforms before PBI completion
- **Platform-specific:** Path handling, process management, MCP servers

### End-to-End Tests (Phase 1 Complete)
- Initialize agent with plugins and MCP servers
- Execute plugin tool
- Execute MCP tool
- Hot-reload plugin and verify tool update
- Verify complete trace tree
- Verify events published correctly
- Graceful shutdown
- **Test on both Windows and Linux**

---

## Definition of Done

### PBI Complete When:
- [ ] All tasks completed
- [ ] All acceptance criteria met
- [ ] Unit tests written and passing (>80% coverage)
- [ ] Integration tests written and passing
- [ ] Tests pass on both Windows AND Linux
- [ ] Code reviewed by another developer
- [ ] Documentation updated (README, JSDoc, ADRs)
- [ ] No critical or high-priority bugs
- [ ] Performance benchmarks within targets

### Phase 1 Complete When:
- [ ] All PBIs complete (PBI-1 through PBI-7)
- [ ] All unit tests passing on both platforms (>80% coverage)
- [ ] All integration tests passing on both platforms
- [ ] End-to-end test passes on both platforms
- [ ] No P0/P1 bugs remaining
- [ ] Code coverage >80% overall
- [ ] Documentation complete and accurate
- [ ] Phase 1 Completion Checklist passed (see below)
- [ ] Ready for Phase 2 (handoff criteria met)

---

## Phase 1 Completion Checklist

**📋 Before starting Phase 2, verify:**

### Functional Completeness
- [ ] All Phase 1 PBIs marked complete
- [ ] All acceptance criteria met for each PBI
- [ ] Agent can discover and load plugins from filesystem
- [ ] Agent can connect to MCP servers (stdio + HTTP)
- [ ] Plugin hot-reload works without restarting agent
- [ ] All tools (plugin + MCP) executable via agent
- [ ] Cross-platform compatibility validated (Windows + Linux)

### Quality Assurance
- [ ] All tests passing (unit, integration, e2e)
- [ ] Code coverage >80%
- [ ] No P0/P1 bugs remaining
- [ ] P2 bugs documented in known issues
- [ ] Cross-platform tests pass on both Windows and Linux
- [ ] Manual testing completed on both platforms

### Performance
- [ ] Startup time <3s (with 5 plugins + 2 MCP servers)
- [ ] Plugin discovery <500ms for 10 plugins
- [ ] MCP connection <1s per server
- [ ] Hot-reload <1s for single plugin
- [ ] Tracing overhead <5%
- [ ] Performance benchmarks recorded as baseline

### Documentation
- [ ] README updated with Phase 1 features
- [ ] Architecture decision records (ADRs) written
- [ ] Developer setup guide complete
- [ ] JSDoc coverage >90% for public APIs
- [ ] Known issues documented
- [ ] Examples working on fresh installations

### Architecture
- [ ] Vertical slice architecture maintained
- [ ] Dependency injection consistent across slices
- [ ] Platform abstractions properly used
- [ ] No circular dependencies
- [ ] SOLID principles followed
- [ ] Code follows project conventions

### Phase 2 Readiness
- [ ] Phase 0 + Phase 1 foundation stable
- [ ] No major refactoring needed
- [ ] Plugin system ready for sub-agent use
- [ ] MCP integration ready for sub-agent use
- [ ] Tracing ready for sub-agent instrumentation
- [ ] Event bus ready for sub-agent events

### Handoff Artifacts
- [ ] Phase 1 Summary Document written
- [ ] Known Issues List published
- [ ] Performance Baseline Data recorded
- [ ] Demo video recorded (optional but recommended)
- [ ] Phase 2 team briefed on Phase 1 deliverables

**✅ All items checked → Phase 1 COMPLETE → Proceed to Phase 2**

---

## Risk Management

### Risk 1: MCP Protocol Compatibility Issues
**Likelihood:** Medium  
**Impact:** High  
**Mitigation:** 
- Test with official MCP reference servers
- Follow MCP specification strictly
- Implement graceful degradation for unsupported features
- Add comprehensive error handling

### Risk 2: Cross-Platform Inconsistencies
**Likelihood:** Medium  
**Impact:** High  
**Mitigation:**
- CI/CD on both platforms from day 1
- Manual testing on both platforms per PBI
- Platform abstraction layer isolates differences
- Comprehensive platform-specific tests

### Risk 3: Hot-Reload State Corruption
**Likelihood:** Medium  
**Impact:** Medium  
**Mitigation:**
- Careful state management during reload
- Transactional reload (rollback on failure)
- Comprehensive hot-reload tests
- Configuration option to disable if issues

### Risk 4: Performance Overhead from Instrumentation
**Likelihood:** Low  
**Impact:** Medium  
**Mitigation:**
- Benchmark early and often
- Target <5% overhead
- Optimize hot paths
- Make tracing configurable (can disable)

### Risk 5: Scope Creep
**Likelihood:** High  
**Impact:** Medium  
**Mitigation:**
- Strict adherence to Phase 1 scope
- Defer features to later phases
- Regular scope reviews
- Definition of Done as gate

---

## Dependencies Between PBIs

```
Phase 0 (Complete) → ALL Phase 1 PBIs

PBI-1 (Platform) → PBI-2, PBI-3, PBI-6
PBI-2 (Plugins) → PBI-5, PBI-6
PBI-3 (MCP) → PBI-6
PBI-4 (Tracing) → PBI-6
PBI-5 (Hot-Reload) → PBI-6
PBI-6 (Integration) → PBI-7
PBI-7 (Polish) → Phase 1 Complete
```

**Critical Path:**  
Phase 0 → PBI-1 → PBI-2 → PBI-3 → PBI-6 → PBI-7 → Phase 2

**Parallel Work Possible:**
- PBI-4 (Tracing) can start after PBI-1, parallel to PBI-2/3
- PBI-5 (Hot-Reload) can start after PBI-2, parallel to PBI-3/4

---

## Success Metrics

### Code Quality
- **Test Coverage:** >80% overall, >85% for critical paths
- **Type Safety:** Zero `any` types (except external APIs)
- **Linting:** Zero ESLint errors
- **Documentation:** JSDoc for all public APIs

### Performance (Baseline for Phase 5 Optimization)
- **Startup Time:** <3s with 5 plugins + 2 MCP servers
- **Plugin Discovery:** <500ms for 10 plugins
- **MCP Connection:** <1s per server
- **Hot-Reload:** <1s for single plugin
- **Tool Execution:** <100ms overhead (excluding tool logic)
- **Tracing Overhead:** <5%

### Functionality
- **Plugins:** Load 10+ plugins simultaneously
- **MCP Servers:** Connect to 5+ servers simultaneously
- **Tools:** Register 50+ tools from plugins + MCP
- **Hot-Reload:** Reload any plugin without restart
- **Cross-Platform:** All features work on Windows and Linux

### Cross-Platform Validation
- **Test Pass Rate:** 100% on both Windows and Linux
- **Path Handling:** All platform-specific paths correct
- **Process Management:** MCP servers work on both platforms
- **File Watching:** Hot-reload works on both platforms

---

## Next Steps After Phase 1

### 1. Phase 1 Retrospective
- What went well?
- What didn't go well?
- What surprised us?
- Adjustments for Phase 2?
- Lessons learned?

### 2. Phase 2 Planning
- Review Phase 2 plan
- Sub-agent system architecture review
- Model selection strategy
- Context management implementation
- Fork capability design

### 3. Documentation
- Finalize all ADRs
- Complete developer setup guide
- Write Phase 1 summary document
- Update project roadmap

### 4. Demo & Feedback
- Record demo video showing all Phase 1 features
- Present to stakeholders
- Gather feedback
- Incorporate feedback into Phase 2 planning

---

## Appendix A: Quick Reference

### Key Commands

```bash
# Development
npm run dev

# Build
npm run build

# Test (all)
npm test

# Test (unit only)
npm run test:unit

# Test (integration only)
npm run test:integration

# Test (cross-platform)
npm run test:platform

# Lint
npm run lint

# Start agent
npm start
```

### Key Files

| File | Purpose |
|------|---------|
| `src/platform/PlatformPaths.ts` | Cross-platform path abstractions |
| `src/platform/ProcessManager.ts` | Cross-platform process management |
| `src/plugins/PluginDiscoveryService.ts` | Plugin discovery and validation |
| `src/plugins/PluginWatcher.ts` | Hot-reload file watching |
| `src/mcp/MCPManager.ts` | MCP server orchestration |
| `src/agent/AgentSession.ts` | Agent initialization and integration |
| `config.json` | Main configuration (from Phase 0) |
| `mcp.json` | MCP servers configuration |

### Key Interfaces (from Phase 0)

| Interface | Purpose | Phase |
|-----------|---------|-------|
| `IPluginRepository` | Plugin storage abstraction | Phase 0 |
| `ITracer` | Tracing abstraction | Phase 0 |
| `IEventBus` | Event publishing abstraction | Phase 0 |
| `ILogger` | Logging abstraction | Phase 0 |

### New Interfaces (Phase 1)

| Interface | Purpose |
|-----------|---------|
| `IPlatformPaths` | Platform-specific path resolution |
| `IProcessManager` | Cross-platform process management |
| `IMCPManager` | MCP server lifecycle management |
| `IPluginWatcher` | Plugin hot-reload file watching |

---

## Appendix B: Changes from Original Plan

### Removed PBIs (Moved to Phase 0)
- **Original PBI-1:** Project Foundation & Architecture Setup
  - **Why:** Consolidated into Phase 0 to avoid duplicate work
  - **Phase 0 Impact:** +1 week to Phase 0, but prevents later rework

- **Original PBI-5:** Core Tracing Infrastructure
  - **Why:** Phase 0 implements full OpenTelemetry tracer from the start
  - **Phase 1 Change:** Enhance with instrumentation, don't reimplement

- **Original PBI-6:** Event Bus Implementation
  - **Why:** Phase 0 implements InMemoryEventBus, used by all phases
  - **Phase 1 Change:** Just use Phase 0 event bus

- **Original PBI-8:** Configuration System
  - **Why:** Phase 0 implements full config system with templates
  - **Phase 1 Change:** Add platform-specific defaults only

### Added PBIs (New Features)
- **PBI-5:** Plugin Hot-Reload System
  - **Why:** Critical gap identified in PROJECT_PLAN_REVIEW.md
  - **Impact:** Enables development workflow, deferred from Phase 0

### Enhanced PBIs
- **PBI-2:** Enhanced Plugin Discovery System
  - **Enhancement:** More robust validation, conflict detection
  - **Why:** Production-ready plugin system needs validation

- **PBI-4:** Advanced Tracing Instrumentation
  - **Change:** Enhance Phase 0 tracer, don't replace
  - **Why:** Avoid redundant tracing implementations

### Timeline Impact
- **Original:** 3-4 weeks
- **Revised:** 3-4 weeks (unchanged)
- **Rationale:** Removed work (~5 days) balanced by added hot-reload (~3 days) and enhanced validation (~2 days)

---

## Appendix C: Phase 0 → Phase 1 Handoff

### What Phase 0 Delivers
✅ **Project Structure:**
- Complete vertical slice architecture
- Dependency injection container configured
- Composition root established

✅ **Configuration System:**
- ConfigLoader with template expansion
- Environment variable overrides
- Default config generation

✅ **Tracing Foundation:**
- OpenTelemetryTracer with file exporter
- ITracer interface
- Basic span creation

✅ **Event Bus:**
- InMemoryEventBus implementation
- IEventBus interface
- Pub/sub working

✅ **Basic Plugin System:**
- Plugin loading from filesystem
- skill.json parsing
- Tool registration

✅ **Agent Session:**
- Copilot SDK integration
- Basic model configuration
- Tool execution

✅ **Testing Infrastructure:**
- Vitest configured
- Test utilities
- Master test strategy

### What Phase 1 Builds On
🔨 **Platform Abstractions:**
- Extends Phase 0 config with platform-specific paths
- Adds cross-platform process management
- Enables Windows + Linux support

🔨 **Enhanced Plugins:**
- Extends Phase 0 plugin loading with validation
- Adds plugin discovery service
- Adds hot-reload capability

🔨 **MCP Integration:**
- New capability built on Phase 0 event bus
- Uses Phase 0 tracing for instrumentation
- Extends Phase 0 tool registration

🔨 **Advanced Tracing:**
- Instruments all Phase 1 operations
- Builds on Phase 0 OpenTelemetry foundation
- No changes to Phase 0 tracer interface

### Integration Points
- **Configuration:** Phase 1 uses Phase 0 ConfigLoader for mcp.json, adds platform defaults
- **Tracing:** Phase 1 uses Phase 0 ITracer, adds instrumentation
- **Events:** Phase 1 uses Phase 0 IEventBus for cross-slice communication
- **Plugins:** Phase 1 enhances Phase 0 plugin system with discovery and hot-reload
- **Agent:** Phase 1 extends Phase 0 AgentSession with MCP and platform support

---

**Phase 1 Status:** Ready for Implementation 🚀  
**Revised:** 2026-02-20  
**Based On:** PROJECT_PLAN_REVIEW.md recommendations  
**Next Review:** After Week 2 Sprint

---

**✅ Key Improvements:**
1. ✨ No duplicate work (Phase 0 components reused)
2. ✨ Plugin hot-reload added (critical gap filled)
3. ✨ Clear handoff checklist (prevents premature Phase 2 start)
4. ✨ Enhanced validation and error handling
5. ✨ Same timeline (3-4 weeks), better deliverables
