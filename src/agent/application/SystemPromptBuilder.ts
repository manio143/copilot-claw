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
    private readonly tracer: ITracer
  ) {}

  async buildSystemPrompt(): Promise<string> {
    return await this.tracer.span('SystemPromptBuilder.buildSystemPrompt', async (span) => {
      try {
        const sections: string[] = [];

        // 1. Base system prompt
        sections.push(this.getBasePrompt());

        // 2. Plugin instructions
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

        // 3. MCP server capabilities
        const mcpConnections = this.mcpManager.getAllConnections();
        if (mcpConnections.length > 0) {
          sections.push(this.buildMCPSection(mcpConnections));
          span.setAttribute('mcp.servers.count', mcpConnections.length);
        }

        // 4. Tool definitions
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

### When you spawn a sub-agent (sessions_spawn):

**✅ DO:**
- Spawn the agent with a clear, specific task
- Wait for the sub-agent to send you a completion message via sessions_send
- Trust that the sub-agent will notify you when done
- Respond to the user once you receive the completion message

**❌ DO NOT:**
- Poll sessions_status repeatedly (the sub-agent will notify you)
- Call sessions_status more than ONCE per minute per agent
- Continue working on other tasks while waiting (stay focused on this conversation)
- Give up if the agent doesn't respond within 10 seconds (complex tasks take time)

### Recognizing completion:

Sub-agents will send a message starting with "Task complete:" when they finish.
When you receive this message:
1. Read the summary they provided
2. Use that information to respond to the user
3. Do NOT call sessions_status again (you already have the result)

### If you must check status:

Only call sessions_status if:
- More than 60 seconds have passed since spawn
- You haven't received a completion message
- You need to verify the agent is still running

Minimum 60 seconds between status checks for the same agent.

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
