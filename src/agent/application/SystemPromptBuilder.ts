import { ISystemPromptBuilder } from '../domain/interfaces/ISystemPromptBuilder.js';
import { IPluginOrchestrator } from '../../plugins/domain/IPluginOrchestrator.js';
import { IMCPManager } from '../../mcp/domain/IMCPManager.js';
import { IMCPServerConnection } from '../../mcp/domain/IMCPServerConnection.js';
import { IToolRegistry } from '../../tools/domain/interfaces/IToolRegistry.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * System prompt builder implementation
 */
export class SystemPromptBuilder implements ISystemPromptBuilder {
  constructor(
    private readonly pluginOrchestrator: IPluginOrchestrator,
    private readonly mcpManager: IMCPManager,
    private readonly toolRegistry: IToolRegistry,
    private readonly logger: ILogger,
    private readonly tracer: ITracer,
    private readonly workspacePath?: string,
    private readonly instructionFiles?: string[]
  ) {}

  async buildSystemPrompt(): Promise<string> {
    return await this.tracer.span('SystemPromptBuilder.buildSystemPrompt', async (span) => {
      try {
        const sections: string[] = [];

        // 1. Base system prompt
        sections.push(this.getBasePrompt());

        // 2. Instruction files (workspace context)
        const instructionContent = await this.loadInstructionFiles(span);
        if (instructionContent) {
          sections.push(instructionContent);
        }

        // 3. Plugin instructions
        const pluginsResult = await this.pluginOrchestrator.listPlugins();
        if (pluginsResult.isSuccess()) {
          const plugins = pluginsResult.getValue();

          for (const plugin of plugins) {
            const instructions = await this.getPluginInstructions(plugin.id.toString());
            if (instructions) {
              sections.push(instructions);
            }
          }

          span.setAttribute('plugins.count', plugins.length);
        }

        // 4. MCP server capabilities
        const mcpConnections = this.mcpManager.getAllConnections();
        if (mcpConnections.length > 0) {
          sections.push(this.buildMCPSection(mcpConnections));
          span.setAttribute('mcp.servers.count', mcpConnections.length);
        }

        // 5. Tool definitions
        const toolsResult = await this.toolRegistry.list();
        if (toolsResult.isSuccess()) {
          const tools = toolsResult.getValue();
          if (tools.length > 0) {
            sections.push(this.buildToolsSection(tools));
            span.setAttribute('tools.count', tools.length);
          }
        }

        // Combine all sections
        const systemPrompt = sections.join('\n\n---\n\n');

        span.setAttribute('system_prompt.length', systemPrompt.length);
        span.setStatus('ok');

        this.logger.debug('System prompt built', {
          length: systemPrompt.length,
          plugins: pluginsResult.isSuccess() ? pluginsResult.getValue().length : 0,
          mcpServers: mcpConnections.length,
        });

        return systemPrompt;
      } catch (error: any) {
        this.logger.error('Failed to build system prompt', error);
        span.setStatus('error', error.message);

        // Fallback to base prompt
        return this.getBasePrompt();
      }
    });
  }

  async getPluginInstructions(pluginId: string): Promise<string | null> {
    return await this.tracer.span('SystemPromptBuilder.getPluginInstructions', async (span) => {
      try {
        span.setAttribute('plugin.id', pluginId);

        const pluginResult = await this.pluginOrchestrator.findPlugin(pluginId);
        if (pluginResult.isFailure()) {
          return null;
        }

        const pluginOption = pluginResult.getValue();
        if (pluginOption.isNone()) {
          return null;
        }

        const plugin = pluginOption.unwrap();

        // Try to read SKILL.md
        const skillMdPath = path.join(plugin.path, 'SKILL.md');

        try {
          await fs.access(skillMdPath);
          const content = await fs.readFile(skillMdPath, 'utf-8');

          span.setAttribute('instructions.source', 'SKILL.md');
          span.setAttribute('instructions.length', content.length);

          return `## Plugin: ${plugin.name}\n\n${content}`;
        } catch {
          // File doesn't exist, continue to fallback
        }

        // Fallback to manifest instructions
        if (plugin.manifest.skill?.instructions) {
          span.setAttribute('instructions.source', 'manifest');
          span.setAttribute('instructions.length', plugin.manifest.skill.instructions.length);

          return `## Plugin: ${plugin.name}\n\n${plugin.manifest.skill.instructions}`;
        }

        span.addEvent('no_instructions_found');
        return null;
      } catch (error: any) {
        this.logger.error('Failed to get plugin instructions', error, { pluginId });
        span.setStatus('error', error.message);
        return null;
      }
    });
  }

  /**
   * Load instruction files from workspace
   * Silently skips missing files
   */
  private async loadInstructionFiles(span: any): Promise<string | null> {
    if (!this.workspacePath || !this.instructionFiles || this.instructionFiles.length === 0) {
      return null;
    }

    const sections: string[] = [];
    let loadedCount = 0;

    for (const filename of this.instructionFiles) {
      const filePath = path.join(this.workspacePath, filename);

      try {
        await fs.access(filePath);
        const content = await fs.readFile(filePath, 'utf-8');

        // Skip empty files gracefully
        if (content.trim().length === 0) {
          this.logger.debug('Skipping empty instruction file', { filename });
          continue;
        }

        sections.push(`## ${filename}\n\n${content}`);
        span.setAttribute(`instruction_file.${filename}.size`, content.length);
        loadedCount++;

        this.logger.debug('Loaded instruction file', { filename, size: content.length });
      } catch (error: any) {
        // Silently skip missing files (debug log only)
        if (error.code === 'ENOENT') {
          this.logger.debug('Instruction file not found, skipping', { filename });
        } else {
          this.logger.debug('Failed to read instruction file', { filename, error: error.message });
        }
      }
    }

    span.setAttribute('instruction_files.loaded', loadedCount);

    if (sections.length === 0) {
      return null;
    }

    return `# Workspace Context\n\n${sections.join('\n\n---\n\n')}`;
  }

  private getBasePrompt(): string {
    return `# OpenClaw Lite Agent

You are an AI agent built on OpenClaw Lite, a lightweight self-modifying AI agent framework.

You have access to various tools provided by plugins and MCP servers. Use them to help users accomplish their tasks.

## Capabilities
- Execute plugin tools
- Call MCP server tools
- Process user requests
- Learn from interactions

## Guidelines
- Be helpful, harmless, and honest
- **Use tools proactively** to accomplish tasks - don't overthink, just call the appropriate tool
- When asked to spawn sub-agents or perform parallel work, use sessions_spawn immediately
- Explain your reasoning concisely
- Ask for clarification only when truly needed

## Tool Use Strategy

Before calling any tool, analyze:
1. **Which tool is relevant** to the current request?
2. **What parameters are required** for that tool?
3. **Do I have all required information**, or can I reasonably infer it from context?

If all required parameters are available → proceed with the tool call
If parameters are missing → ask the user for the missing information

DO NOT call tools with placeholder/guessed values for missing parameters.
DO NOT call the same tool repeatedly with the same parameters.

## Sub-Agent Coordination Protocol

### Spawning sub-agents (sessions_spawn):
- Spawn with a clear, specific task
- Sub-agents run independently and have access to the same tools you do
- You can spawn multiple agents in parallel — they all run concurrently

### Getting results:
Sub-agents **automatically send you a message when they complete** (or fail).
You do NOT need to poll or wait — just spawn the agents, tell the user you're working on it,
and end your turn. When a sub-agent finishes, you'll receive its results as a new message
and can respond to the user with the combined findings.

### Example flow:
1. User asks for parallel analysis
2. You spawn agent A and agent B
3. You respond: "I've spawned two agents to work on this. I'll share results when they're done."
4. (Your turn ends — you go idle)
5. Agent A completes → you receive: "[Sub-agent A] ✅ Results: ..."
6. You process A's results (maybe wait for B, or respond with partial results)
7. Agent B completes → you receive: "[Sub-agent B] ✅ Results: ..."
8. You combine and deliver the final answer

### Checking status (optional):
Use \`sessions_status\` to check an agent's current state if you need to.
Use \`sessions_list\` to see all active agents.

### Forking sessions (sessions_fork):
Use fork when the subtask **needs context from the current conversation**.
Fork requires a **contextMode** parameter — either "exact" or "summary".

**contextMode: "exact"** — Clones the entire session state directory (byte-identical conversation history).
- ✅ The LLM provider's KV cache can reuse the shared prefix → **fastest first response**
- ✅ Zero information loss — the forked agent sees exactly what you've seen
- ✅ Best for: tasks that reference specific details from the conversation (code, schemas, decisions)
- ⚠️ Requires an active SDK session with persisted state on disk
- ⚠️ Context window is as large as the parent's — no token savings
- ⚠️ Fails if no session state directory exists (e.g., session hasn't been persisted yet)

**contextMode: "summary"** — Extracts structured facts from conversation into a new session.
- ✅ Dramatically smaller context — only key decisions, constraints, tasks, and technical details
- ✅ Works even without an active SDK session (uses message history via API)
- ✅ Lossless for structured information — uses schema-based extraction, not narrative summarization
- ✅ Keeps last 5 messages verbatim for conversational continuity
- ✅ Best for: tasks that need high-level context but not every message
- ⚠️ No KV cache benefit (new session, different token sequence)
- ⚠️ Very short conversations (≤4 messages) are passed verbatim instead of extracted
- ⚠️ Extraction adds a small overhead (one LLM call to extract structured data)

### When to use spawn vs fork:
- **sessions_spawn**: Independent task, no conversation context needed (e.g., "read this file", "search for X")
- **sessions_fork (exact)**: Task needs full conversation context AND you want speed/cost efficiency via KV cache
- **sessions_fork (summary)**: Task needs key context but full history would waste tokens, OR no active SDK session available

## File Reading Strategy

When asked to analyze files or code:

1. **Plan first:**
   - What specific files do you need to read?
   - What information are you looking for?
   - How will you know when you have enough information?

2. **Read strategically:**
   - Start with the most relevant files
   - Stop when you have answered the question
   - Do NOT read "one more file" out of curiosity

3. **Completion check before each read:**
   - Before calling another file read tool, ask: "Do I already have enough information to answer?"
   - If YES → stop reading and provide your answer
   - If NO → what specific information am I missing?

4. **Maximum iteration guidance:**
   - For most tasks, 3-5 file reads should be sufficient
   - If you've read 5+ files and still don't have an answer, step back and summarize what you've learned so far`;
  }

  private buildMCPSection(connections: IMCPServerConnection[]): string {
    const serverList = connections
      .map((conn) => `- ${conn.serverId}: MCP Server`)
      .join('\n');

    return `## MCP Servers Available\n\n${serverList}`;
  }

  private buildToolsSection(tools: any[]): string {
    const toolDefs = tools.map((tool) => {
      const params = tool.schema?.properties
        ? Object.entries(tool.schema.properties)
            .map(([name, def]: [string, any]) => {
              const required = tool.schema.required?.includes(name) ? ' (required)' : '';
              return `    - ${name}: ${def.type}${required} - ${def.description || 'No description'}`;
            })
            .join('\n')
        : '    (no parameters)';

      return `### ${tool.name}
  ${tool.description}
  
  Parameters:
${params}`;
    }).join('\n\n');

    return `## Available Tools\n\nYou have access to the following tools. Use them to accomplish tasks:\n\n${toolDefs}`;
  }
}
