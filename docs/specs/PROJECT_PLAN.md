# OpenClaw Lite - Project Plan (Top Level)

**Project:** OpenClaw Lite - Lightweight AI Agent Platform  
**Approach:** Iterative development (MVP → incremental phases)  
**Date:** 2026-02-20

---

## Project Goals

Build a lightweight, self-modifying AI agent platform based on GitHub Copilot SDK with:
- Cross-platform support (Windows + Linux)
- Plugin/skill extensibility
- Sub-agent orchestration
- Semantic memory search
- Full observability
- Clean architecture (DIP + Vertical Slices)

---

## Development Phases

### Phase 0: MVP (Minimum Viable Product)
**Goal:** Basic functioning agent with essential features  
**Duration:** 2-3 weeks  
**Deliverables:**
- Project skeleton with TypeScript + DI
- Basic Copilot SDK integration
- Simple plugin loading (filesystem only)
- Basic agent session (no sub-agents yet)
- Minimal CLI

**Success Criteria:**
- Can run agent with one plugin
- Can execute basic conversation
- Code compiles, basic tests pass

---

### Phase 1: Core Architecture
**Goal:** Implement foundational vertical slices  
**Duration:** 3-4 weeks  
**Deliverables:**
- Platform abstraction layer (Windows + Linux)
- Complete plugin discovery system
- MCP integration (stdio + HTTP)
- Basic tracing infrastructure
- Event bus for cross-slice communication

**Success Criteria:**
- Plugin hot-reload works
- MCP servers can be started
- Traces written to file
- Runs on both Windows and Linux

---

### Phase 2: Sub-Agent System
**Goal:** Enable sub-agent spawning and orchestration  
**Duration:** 2-3 weeks  
**Deliverables:**
- Sub-agent spawn/fork functionality
- Model selection strategy
- Task analysis (complexity detection)
- Context management (compaction integration)
- Sub-agent lifecycle management

**Success Criteria:**
- Can spawn sub-agents for tasks
- Context properly passed to sub-agents
- Distributed tracing across sub-agents
- Model selection based on complexity

---

### Phase 3: Memory & Search
**Goal:** Implement semantic memory and search  
**Duration:** 3-4 weeks  
**Deliverables:**
- DuckDB integration
- Memory file indexing
- Embedding generation (OpenAI + local)
- Conversation indexing
- Search tool for agent
- Memory compaction integration

**Success Criteria:**
- Agent can search previous conversations
- Memory indexed automatically
- Search results relevant
- Works with local embeddings

---

### Phase 4: Observability & Tooling
**Goal:** Production-ready observability  
**Duration:** 2-3 weeks  
**Deliverables:**
- Complete OpenTelemetry integration
- Metrics collection
- CLI trace tools (list/show/search)
- Performance dashboard
- Log rotation

**Success Criteria:**
- Full distributed tracing
- Can query traces via CLI
- Metrics tracked and queryable
- Performance dashboard works

---

### Phase 5: Advanced Features
**Goal:** Polish and advanced capabilities  
**Duration:** 3-4 weeks  
**Deliverables:**
- Instruction reloading (self-modification)
- NPM plugin distribution
- Plugin registry integration
- Advanced context strategies
- Optimization and polish

**Success Criteria:**
- Agent can modify its own instructions
- Plugins publishable to npm
- Registry integration works
- Performance optimized

---

### Phase 6: Documentation & Release
**Goal:** Production release  
**Duration:** 2 weeks  
**Deliverables:**
- Complete documentation
- Migration guide from OpenClaw
- Example plugins
- Tutorial videos
- Release packaging

**Success Criteria:**
- Documentation complete
- Installation tested on fresh machines
- Example skills work
- Ready for public release

---

## Phase Detailing Tasks

Each phase will be detailed by a sub-agent into:
- **PBIs (Product Backlog Items):** Feature-level work items
- **Tasks:** Commit-level implementation tasks

Sub-agents will create detailed plans following this structure.

---

## Next Steps

1. ✅ Create top-level plan (this document)
2. 🔄 Spawn sub-agents to detail each phase
3. 🔄 Run review agent to consolidate and check
4. ✅ Finalize project plan

---

**Status:** Top-level plan created, ready for phase detailing.
