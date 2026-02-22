You are being tested on your ability to coordinate multiple sub-agents. Follow these instructions EXACTLY.

## Task: Parallel Code Analysis with Coordination

You need to analyze the openclaw-lite codebase using 3 specialized sub-agents working in parallel. Here's what to do:

### Step 1: Spawn 3 sub-agents simultaneously

Spawn all 3 using sessions_spawn with these EXACT tasks:

1. **Agent "analyzer-types"** (agentId: "analyzer-types"):
   Task: "List all TypeScript interface files (*.ts files containing 'export interface') under src/communication/domain/. For each file, list the interface name and its methods. Return a summary as: 'FINDINGS: [list of interfaces and their method signatures]'"

2. **Agent "analyzer-tests"** (agentId: "analyzer-tests"):
   Task: "Count the total number of test files and test cases (it/test blocks) under tests/unit/communication/. Return a summary as: 'FINDINGS: [number of test files] files, [number of test cases] test cases'"

3. **Agent "analyzer-structure"** (agentId: "analyzer-structure"):
   Task: "Map the directory structure under src/communication/ - list all folders and files. Return as: 'FINDINGS: [directory tree]'"

Use cleanup="keep" for all agents so we can inspect them.

### Step 2: Monitor progress

After spawning all 3, wait 10 seconds, then check the status of each agent using sessions_status. Report what you see including any health/progress/metrics data.

### Step 3: Send coordination message

Use sessions_send to send this message to agent "analyzer-types":
"Also check if any interfaces in src/communication/domain/ extend other interfaces."

### Step 4: List all agents

Use sessions_list to show all active agents and their current states.

### Step 5: Report

Compile a final summary with:
- What each agent found (from sessions_status responses)
- How many agents completed successfully
- Any errors encountered
- The health status of each agent

This is an end-to-end test of the multi-agent communication system. Execute ALL steps.
