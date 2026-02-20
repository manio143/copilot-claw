# Plugin & Skill Discovery System

**Problem:** How do we extend agent capabilities (tools, skills, MCP servers) without modifying core code?

**Solution:** Plugin discovery system with multiple sources (filesystem, npm, registry).

**Date:** 2026-02-20

---

## Design Principles

1. **Zero-config discovery** - Scan known locations automatically
2. **Multiple sources** - Filesystem, npm packages, remote registry
3. **Type safety** - TypeScript definitions for plugin APIs
4. **Isolation** - Plugins run in separate contexts (security)
5. **Hot reload** - Add/update plugins without restart
6. **Composability** - Plugins can depend on other plugins

---

## Plugin Types

```
┌─────────────────────────────────────────────┐
│              Plugin Types                   │
├─────────────────────────────────────────────┤
│  1. Skills (directories with SKILL.md)      │
│     - Instructions + scripts + assets       │
│     - Used by OpenClaw, compatible          │
│                                             │
│  2. Tool Plugins (npm packages)             │
│     - Copilot SDK tool definitions          │
│     - Pure TypeScript/JavaScript            │
│                                             │
│  3. MCP Servers (stdio or HTTP)             │
│     - External processes                    │
│     - Standard MCP protocol                 │
│                                             │
│  4. Hybrid Plugins (all of the above)       │
│     - Skill + native tools + MCP server     │
└─────────────────────────────────────────────┘
```

---

## Architecture

```
┌──────────────────────────────────────────────────────┐
│                 Agent Session                        │
│  - Uses tools from all sources                       │
└────────────────────┬─────────────────────────────────┘
                     │
┌────────────────────▼─────────────────────────────────┐
│           Plugin Manager (Core)                      │
│  - Discovery                                         │
│  - Loading                                           │
│  - Registration                                      │
│  - Hot reload                                        │
└────────────────────┬─────────────────────────────────┘
                     │
        ┌────────────┼────────────┬────────────┐
        ↓            ↓            ↓            ↓
┌─────────────┐ ┌─────────────┐ ┌──────────┐ ┌─────────┐
│   Skills    │ │Tool Plugins │ │   MCP    │ │Registry │
│ Filesystem  │ │npm packages │ │  Servers │ │ Remote  │
└─────────────┘ └─────────────┘ └──────────┘ └─────────┘
```

---

## Plugin Discovery Locations

### 1. Local Skills Directory

```
~/.openclaw-lite/skills/
├── weather/
│   ├── SKILL.md          # Instructions (OpenClaw format)
│   ├── skill.json        # Metadata
│   ├── weather.ts        # Optional native tool
│   └── assets/
├── email/
│   ├── SKILL.md
│   ├── skill.json
│   └── send_mail.py
└── web-search/
    ├── SKILL.md
    └── skill.json
```

**Discovery:**
- Scan `~/.openclaw-lite/skills/*/skill.json`
- Load `SKILL.md` for instructions
- Optional: Load native tools (`.ts`, `.js`)
- Optional: Launch MCP server if configured

### 2. Workspace Skills

```
workspace/
├── skills/
│   ├── project-specific-skill/
│   │   ├── SKILL.md
│   │   └── skill.json
│   └── custom-tool/
└── .openclaw-lite/
    └── config.json
```

**Precedence:**
- Workspace skills override global skills (same name)
- Useful for project-specific tools

### 3. NPM Packages

```bash
# Install as npm package
npm install -g @openclaw-lite/plugin-weather
npm install -g @openclaw-lite/plugin-brave-search
```

**Convention:**
- Package name: `@openclaw-lite/plugin-*` or `openclaw-lite-plugin-*`
- Export: `{ name, version, tools, mcpServers? }`

**Discovery:**
- Check `node_modules/@openclaw-lite/plugin-*`
- Check `node_modules/openclaw-lite-plugin-*`
- Check global npm packages

### 4. Remote Registry (Future)

```
https://registry.openclaw-lite.com/plugins
├── weather
├── email
├── calendar
└── web-search
```

**Discovery:**
- Fetch plugin list from registry
- Download on demand (with caching)
- Verify signatures

---

## Plugin Manifest: `skill.json`

```json
{
  "name": "weather",
  "version": "1.0.0",
  "type": "skill",
  "description": "Get current weather and forecasts",
  "author": "openclaw",
  "license": "MIT",
  
  "skill": {
    "instructions": "SKILL.md",
    "references": ["weather_api.md"]
  },
  
  "tools": [
    {
      "type": "native",
      "name": "get_weather",
      "module": "./weather.ts",
      "export": "getWeatherTool"
    },
    {
      "type": "script",
      "name": "fetch_forecast",
      "command": ["python3", "forecast.py"],
      "input": "stdin",
      "output": "json"
    }
  ],
  
  "mcpServers": [
    {
      "name": "weather-mcp",
      "transport": "stdio",
      "command": ["node", "mcp-server.js"]
    }
  ],
  
  "dependencies": {
    "axios": "^1.0.0"
  },
  
  "config": {
    "apiKey": {
      "type": "string",
      "required": false,
      "env": "WEATHER_API_KEY"
    }
  }
}
```

---

## Plugin Manager Implementation

### Core Plugin Manager

```typescript
import fs from 'fs/promises';
import path from 'path';
import { watch } from 'chokidar';

export interface Plugin {
    name: string;
    version: string;
    type: 'skill' | 'tool' | 'mcp' | 'hybrid';
    description: string;
    path: string;
    manifest: PluginManifest;
    tools?: CopilotTool[];
    mcpServers?: MCPServerConfig[];
    instructions?: string;  // SKILL.md content
}

export class PluginManager {
    private plugins = new Map<string, Plugin>();
    private searchPaths: string[] = [];
    private watcher?: chokidar.FSWatcher;

    constructor() {
        this.searchPaths = [
            PlatformPaths.getSkillsDir(),           // ~/.openclaw-lite/skills
            path.join(PlatformPaths.getWorkspaceDir(), 'skills'),  // workspace/skills
            this.getNpmPluginPath(),                 // node_modules/@openclaw-lite/plugin-*
        ];
    }

    async discover(): Promise<Plugin[]> {
        console.log('🔍 Discovering plugins...');

        const discovered: Plugin[] = [];

        for (const searchPath of this.searchPaths) {
            const plugins = await this.discoverInPath(searchPath);
            discovered.push(...plugins);
        }

        // Register all discovered plugins
        for (const plugin of discovered) {
            this.plugins.set(plugin.name, plugin);
        }

        console.log(`✅ Discovered ${discovered.length} plugins:`);
        for (const plugin of discovered) {
            console.log(`   - ${plugin.name} (${plugin.type})`);
        }

        return discovered;
    }

    private async discoverInPath(searchPath: string): Promise<Plugin[]> {
        const plugins: Plugin[] = [];

        try {
            const entries = await fs.readdir(searchPath, { withFileTypes: true });

            for (const entry of entries) {
                if (!entry.isDirectory()) continue;

                const pluginPath = path.join(searchPath, entry.name);
                const manifestPath = path.join(pluginPath, 'skill.json');

                try {
                    // Check if skill.json exists
                    await fs.access(manifestPath);

                    // Load plugin
                    const plugin = await this.loadPlugin(pluginPath);
                    plugins.push(plugin);
                } catch {
                    // No manifest, skip
                }
            }
        } catch (error) {
            // Directory doesn't exist, skip
        }

        return plugins;
    }

    private async loadPlugin(pluginPath: string): Promise<Plugin> {
        // Read manifest
        const manifestPath = path.join(pluginPath, 'skill.json');
        const manifestContent = await fs.readFile(manifestPath, 'utf-8');
        const manifest: PluginManifest = JSON.parse(manifestContent);

        // Load instructions (SKILL.md)
        let instructions: string | undefined;
        if (manifest.skill?.instructions) {
            const instructionsPath = path.join(pluginPath, manifest.skill.instructions);
            try {
                instructions = await fs.readFile(instructionsPath, 'utf-8');
            } catch {
                console.warn(`⚠️ Could not load instructions for ${manifest.name}`);
            }
        }

        // Load tools
        const tools = await this.loadTools(pluginPath, manifest);

        // Load MCP servers config
        const mcpServers = manifest.mcpServers || [];

        const plugin: Plugin = {
            name: manifest.name,
            version: manifest.version,
            type: this.inferType(manifest),
            description: manifest.description,
            path: pluginPath,
            manifest,
            instructions,
            tools,
            mcpServers,
        };

        return plugin;
    }

    private async loadTools(
        pluginPath: string,
        manifest: PluginManifest
    ): Promise<CopilotTool[]> {
        const tools: CopilotTool[] = [];

        for (const toolDef of manifest.tools || []) {
            if (toolDef.type === 'native') {
                // Load TypeScript/JavaScript module
                const modulePath = path.join(pluginPath, toolDef.module);
                const module = await import(modulePath);
                const tool = module[toolDef.export];
                tools.push(tool);
            } else if (toolDef.type === 'script') {
                // Wrap script as Copilot tool
                const tool = this.createScriptTool(pluginPath, toolDef);
                tools.push(tool);
            }
        }

        return tools;
    }

    private createScriptTool(
        pluginPath: string,
        toolDef: ScriptToolDef
    ): CopilotTool {
        return defineTool(toolDef.name, {
            description: toolDef.description || `Execute ${toolDef.name} script`,
            parameters: toolDef.parameters || { type: 'object', properties: {} },
            handler: async (args: any) => {
                // Execute script
                const command = toolDef.command.map(c =>
                    c.startsWith('./') ? path.join(pluginPath, c) : c
                );

                const result = await exec(command.join(' '), {
                    input: toolDef.input === 'stdin' ? JSON.stringify(args) : undefined,
                    cwd: pluginPath,
                });

                // Parse output
                if (toolDef.output === 'json') {
                    return JSON.parse(result.stdout);
                } else {
                    return result.stdout;
                }
            },
        });
    }

    private inferType(manifest: PluginManifest): Plugin['type'] {
        const hasSkill = !!manifest.skill;
        const hasTools = (manifest.tools?.length || 0) > 0;
        const hasMCP = (manifest.mcpServers?.length || 0) > 0;

        if (hasSkill && hasTools && hasMCP) return 'hybrid';
        if (hasMCP) return 'mcp';
        if (hasTools) return 'tool';
        if (hasSkill) return 'skill';
        return 'skill';  // Default
    }

    getPlugin(name: string): Plugin | undefined {
        return this.plugins.get(name);
    }

    getAllPlugins(): Plugin[] {
        return Array.from(this.plugins.values());
    }

    getPluginsByType(type: Plugin['type']): Plugin[] {
        return this.getAllPlugins().filter(p => p.type === type);
    }

    async enableWatching(): Promise<void> {
        if (this.watcher) return;

        console.log('👁️ Watching for plugin changes...');

        this.watcher = watch(
            this.searchPaths.map(p => path.join(p, '*/skill.json')),
            {
                persistent: true,
                ignoreInitial: true,
            }
        );

        this.watcher.on('add', (filePath) => this.handlePluginChange(filePath));
        this.watcher.on('change', (filePath) => this.handlePluginChange(filePath));
        this.watcher.on('unlink', (filePath) => this.handlePluginRemoval(filePath));
    }

    private async handlePluginChange(manifestPath: string): Promise<void> {
        const pluginPath = path.dirname(manifestPath);
        console.log(`🔄 Plugin changed: ${path.basename(pluginPath)}`);

        try {
            const plugin = await this.loadPlugin(pluginPath);
            this.plugins.set(plugin.name, plugin);
            console.log(`✅ Reloaded plugin: ${plugin.name}`);

            // Emit event for agent to reload
            this.emit('plugin:updated', plugin);
        } catch (error) {
            console.error(`❌ Failed to reload plugin: ${error}`);
        }
    }

    private handlePluginRemoval(manifestPath: string): void {
        const pluginPath = path.dirname(manifestPath);
        const pluginName = path.basename(pluginPath);

        this.plugins.delete(pluginName);
        console.log(`🗑️ Plugin removed: ${pluginName}`);

        this.emit('plugin:removed', pluginName);
    }

    private getNpmPluginPath(): string {
        // Check both global and local node_modules
        const globalPath = path.join(process.execPath, '../../lib/node_modules');
        return globalPath;
    }
}

interface PluginManifest {
    name: string;
    version: string;
    type?: string;
    description: string;
    author?: string;
    license?: string;
    skill?: {
        instructions: string;
        references?: string[];
    };
    tools?: (NativeToolDef | ScriptToolDef)[];
    mcpServers?: MCPServerConfig[];
    dependencies?: Record<string, string>;
    config?: Record<string, ConfigField>;
}

interface NativeToolDef {
    type: 'native';
    name: string;
    module: string;
    export: string;
}

interface ScriptToolDef {
    type: 'script';
    name: string;
    description?: string;
    command: string[];
    input?: 'stdin' | 'args';
    output?: 'json' | 'text';
    parameters?: any;
}

interface ConfigField {
    type: 'string' | 'number' | 'boolean';
    required?: boolean;
    default?: any;
    env?: string;
}
```

---

## Agent Integration

### Load Plugins at Startup

```typescript
export class OpenClawLiteAgent {
    private pluginManager: PluginManager;
    private mcpManager: MCPManager;

    async initialize(): Promise<void> {
        // Discover plugins
        this.pluginManager = new PluginManager();
        const plugins = await this.pluginManager.discover();

        // Collect all tools
        const tools = [];

        // 1. Load native tools from plugins
        for (const plugin of plugins) {
            if (plugin.tools) {
                tools.push(...plugin.tools);
            }
        }

        // 2. Start MCP servers and load their tools
        this.mcpManager = new MCPManager();
        for (const plugin of plugins) {
            if (plugin.mcpServers) {
                for (const serverConfig of plugin.mcpServers) {
                    await this.mcpManager.startServer(serverConfig);
                    const mcpTools = await this.mcpManager.getTools(serverConfig.name);
                    tools.push(...mcpTools);
                }
            }
        }

        // 3. Create session with all tools
        this.session = await this.client.createSession({
            model: 'gpt-5',
            tools,
            systemMessage: {
                content: this.buildSystemPrompt(plugins),
            },
        });

        // 4. Enable hot reload
        await this.pluginManager.enableWatching();
        this.pluginManager.on('plugin:updated', (plugin) => {
            this.reloadPlugin(plugin);
        });
    }

    private buildSystemPrompt(plugins: Plugin[]): string {
        let prompt = 'You are OpenClaw Lite, a helpful AI assistant.\n\n';
        
        prompt += '## Available Skills\n\n';
        
        for (const plugin of plugins) {
            if (plugin.instructions) {
                prompt += `### ${plugin.name}\n\n`;
                prompt += plugin.instructions + '\n\n';
            }
        }

        return prompt;
    }

    private async reloadPlugin(plugin: Plugin): Promise<void> {
        console.log(`🔄 Reloading plugin: ${plugin.name}`);

        // Reload tools
        const newTools = plugin.tools || [];

        // Update session (if SDK supports dynamic tool updates)
        // Otherwise, restart session with new tools
        await this.session.updateTools(newTools);

        // Update system prompt
        const allPlugins = this.pluginManager.getAllPlugins();
        const newPrompt = this.buildSystemPrompt(allPlugins);
        await this.session.updateSystemMessage({ content: newPrompt });

        console.log(`✅ Plugin reloaded: ${plugin.name}`);
    }
}
```

---

## NPM Plugin Package Structure

### Example: Weather Plugin as NPM Package

```
@openclaw-lite/plugin-weather/
├── package.json
├── skill.json
├── SKILL.md
├── src/
│   ├── index.ts         # Main export
│   ├── weather.ts       # Tool implementation
│   └── types.ts
├── dist/                # Compiled JS
└── README.md
```

**package.json:**
```json
{
  "name": "@openclaw-lite/plugin-weather",
  "version": "1.0.0",
  "description": "Weather plugin for OpenClaw Lite",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "keywords": ["openclaw-lite", "plugin", "weather"],
  "peerDependencies": {
    "@github/copilot-sdk": "^1.0.0"
  }
}
```

**src/index.ts:**
```typescript
import { defineTool } from '@github/copilot-sdk';
import fs from 'fs/promises';
import path from 'path';

export const name = 'weather';
export const version = '1.0.0';

// Load skill.json and SKILL.md from package
const packageRoot = path.join(__dirname, '..');
export const manifest = JSON.parse(
    await fs.readFile(path.join(packageRoot, 'skill.json'), 'utf-8')
);
export const instructions = await fs.readFile(
    path.join(packageRoot, 'SKILL.md'),
    'utf-8'
);

// Export tools
export const tools = [
    defineTool('get_weather', {
        description: 'Get current weather for a location',
        parameters: {
            type: 'object',
            properties: {
                location: { type: 'string' },
            },
            required: ['location'],
        },
        handler: async ({ location }) => {
            const response = await fetch(
                `https://wttr.in/${encodeURIComponent(location)}?format=j1`
            );
            return await response.json();
        },
    }),
];
```

**Discovery:**
```typescript
// Plugin manager automatically finds @openclaw-lite/plugin-*
const weatherPlugin = await import('@openclaw-lite/plugin-weather');
console.log(weatherPlugin.name);         // 'weather'
console.log(weatherPlugin.tools);        // [CopilotTool]
console.log(weatherPlugin.instructions); // SKILL.md content
```

---

## Plugin Registry (Future)

### Registry API

```
GET https://registry.openclaw-lite.com/plugins
→ List all plugins

GET https://registry.openclaw-lite.com/plugins/weather
→ Plugin metadata

GET https://registry.openclaw-lite.com/plugins/weather/versions
→ Available versions

GET https://registry.openclaw-lite.com/plugins/weather/1.0.0/download
→ Download plugin package
```

### CLI Commands

```bash
# List available plugins
openclaw-lite plugins list

# Search registry
openclaw-lite plugins search weather

# Install plugin
openclaw-lite plugins install weather

# Install from npm
openclaw-lite plugins install @openclaw-lite/plugin-weather

# Install from git
openclaw-lite plugins install github:user/repo

# Update plugin
openclaw-lite plugins update weather

# Remove plugin
openclaw-lite plugins remove weather

# Show installed plugins
openclaw-lite plugins list --installed
```

---

## Security Considerations

### 1. Plugin Sandboxing

**Isolate plugin execution:**

```typescript
import { Worker } from 'worker_threads';

class SandboxedPlugin {
    private worker: Worker;

    async execute(toolName: string, args: any): Promise<any> {
        // Run in worker thread (isolated)
        return new Promise((resolve, reject) => {
            this.worker.postMessage({ tool: toolName, args });
            this.worker.once('message', resolve);
            this.worker.once('error', reject);
        });
    }
}
```

### 2. Permission System

**Plugin manifest declares required permissions:**

```json
{
  "permissions": [
    "network",       // Make HTTP requests
    "filesystem",    // Read/write files
    "process",       // Spawn processes
    "env"           // Access environment variables
  ]
}
```

**User approval on first use:**

```
⚠️ Plugin "weather" requests the following permissions:
   - network (make HTTP requests)
   - env (read WEATHER_API_KEY)

Allow? [y/N]
```

### 3. Code Signing (Future)

**Verify plugin integrity:**

```typescript
async function verifyPlugin(pluginPath: string): Promise<boolean> {
    const signature = await fs.readFile(
        path.join(pluginPath, 'signature.txt'),
        'utf-8'
    );

    const manifest = await fs.readFile(
        path.join(pluginPath, 'skill.json'),
        'utf-8'
    );

    // Verify signature
    return crypto.verify(manifest, signature, PUBLIC_KEY);
}
```

---

## Configuration

### User Config

```json
{
  "plugins": {
    "searchPaths": [
      "~/.openclaw-lite/skills",
      "./workspace/skills"
    ],
    "autoDiscover": true,
    "autoUpdate": false,
    "registry": "https://registry.openclaw-lite.com",
    "enabled": ["weather", "email", "web-search"],
    "disabled": ["deprecated-plugin"],
    "config": {
      "weather": {
        "apiKey": "${WEATHER_API_KEY}",
        "units": "metric"
      }
    }
  }
}
```

### Plugin-Specific Config

**Override plugin defaults:**

```json
{
  "plugins": {
    "config": {
      "weather": {
        "provider": "openweathermap",
        "apiKey": "your-key",
        "cacheMinutes": 10
      }
    }
  }
}
```

---

## Migration from OpenClaw Skills

**Existing OpenClaw skills compatible!**

```
openclaw-skill-weather/       (OpenClaw format)
├── SKILL.md
└── weather.sh

↓ Add skill.json

openclaw-skill-weather/       (OpenClaw Lite compatible)
├── SKILL.md
├── weather.sh
└── skill.json               ← NEW
```

**Minimal `skill.json`:**

```json
{
  "name": "weather",
  "version": "1.0.0",
  "type": "skill",
  "description": "Get weather information",
  "skill": {
    "instructions": "SKILL.md"
  }
}
```

**Migration tool:**

```bash
# Auto-generate skill.json from SKILL.md
openclaw-lite migrate-skill ./openclaw-skill-weather

# → Creates skill.json with defaults
```

---

## Hot Reload Flow

```
1. User updates SKILL.md or skill.json
    ↓
2. File watcher detects change
    ↓
3. Plugin manager reloads plugin
    ↓
4. Agent updates:
   - Tools (add/remove/update)
   - System prompt (new instructions)
    ↓
5. Agent ready with new capabilities
    ↓
6. User can use new tools immediately
```

**No restart needed!**

---

## Example Plugins

### 1. Weather Plugin

```json
{
  "name": "weather",
  "version": "1.0.0",
  "description": "Get weather forecasts",
  "skill": {
    "instructions": "SKILL.md"
  },
  "tools": [
    {
      "type": "script",
      "name": "get_weather",
      "command": ["bash", "weather.sh"],
      "input": "args",
      "output": "text"
    }
  ]
}
```

### 2. Email Plugin with MCP

```json
{
  "name": "email",
  "version": "1.0.0",
  "description": "Send and receive emails",
  "skill": {
    "instructions": "SKILL.md"
  },
  "mcpServers": [
    {
      "name": "email-mcp",
      "transport": "stdio",
      "command": ["python3", "email_mcp_server.py"],
      "env": {
        "IMAP_HOST": "${EMAIL_IMAP_HOST}",
        "SMTP_HOST": "${EMAIL_SMTP_HOST}"
      }
    }
  ]
}
```

### 3. Hybrid Plugin (Native + MCP)

```json
{
  "name": "web-research",
  "version": "1.0.0",
  "description": "Advanced web research",
  "skill": {
    "instructions": "SKILL.md"
  },
  "tools": [
    {
      "type": "native",
      "name": "search_web",
      "module": "./search.ts",
      "export": "searchWebTool"
    }
  ],
  "mcpServers": [
    {
      "name": "brave-search",
      "transport": "http",
      "url": "http://localhost:3000/mcp"
    }
  ]
}
```

---

## Testing Plugins

**Plugin test framework:**

```typescript
import { testPlugin } from '@openclaw-lite/plugin-test';

describe('Weather Plugin', () => {
    it('should load successfully', async () => {
        const plugin = await testPlugin('./weather');
        expect(plugin.name).toBe('weather');
        expect(plugin.tools).toHaveLength(1);
    });

    it('should execute weather tool', async () => {
        const plugin = await testPlugin('./weather');
        const result = await plugin.tools[0].handler({ location: 'London' });
        expect(result).toHaveProperty('temperature');
    });
});
```

---

## Distribution

### 1. NPM Registry

```bash
# Publish plugin to npm
npm publish @openclaw-lite/plugin-weather

# Users install
npm install -g @openclaw-lite/plugin-weather
openclaw-lite plugins refresh
```

### 2. GitHub Releases

```bash
# Install from GitHub
openclaw-lite plugins install github:openclaw/plugin-weather

# Install specific version
openclaw-lite plugins install github:openclaw/plugin-weather@1.0.0
```

### 3. Custom Registry (Like ClaWHub)

```bash
# Configure registry
openclaw-lite config set plugins.registry https://plugins.example.com

# Browse plugins
openclaw-lite plugins browse

# Install
openclaw-lite plugins install weather
```

---

## Implementation Roadmap

**Phase 1: Core Discovery** (Week 1)
- [ ] Plugin manager with filesystem discovery
- [ ] Load skills (SKILL.md + skill.json)
- [ ] Register tools with Copilot SDK
- [ ] Basic CLI commands

**Phase 2: Advanced Features** (Week 2)
- [ ] NPM package discovery
- [ ] Script tool wrapper
- [ ] Hot reload / file watching
- [ ] Plugin configuration

**Phase 3: MCP Integration** (Week 3)
- [ ] MCP server launcher
- [ ] Tool registration from MCP servers
- [ ] Combined skill + MCP plugins

**Phase 4: Distribution** (Week 4)
- [ ] Plugin registry API
- [ ] Plugin marketplace
- [ ] Code signing
- [ ] Migration tool for OpenClaw skills

---

## Summary

**Plugin System Features:**

| Feature | Description |
|---------|-------------|
| **Zero-config discovery** | Scan known locations automatically |
| **Multiple sources** | Filesystem, npm, registry |
| **Hot reload** | Update without restart |
| **OpenClaw compatible** | Existing skills work with minimal changes |
| **Type safe** | TypeScript definitions |
| **Secure** | Permissions, sandboxing, code signing |
| **Extensible** | Skills, tools, MCP servers |

**Plugin Types:**
1. **Skills** - Instructions (SKILL.md) + optional tools
2. **Tool plugins** - Native TypeScript/JavaScript tools
3. **MCP servers** - External processes via MCP protocol
4. **Hybrid** - Combination of all above

**Discovery:**
- `~/.openclaw-lite/skills/*` (global)
- `workspace/skills/*` (project-specific)
- `node_modules/@openclaw-lite/plugin-*` (npm)
- Registry (future)

**Distribution:**
- NPM packages
- GitHub releases
- Custom registry (like ClaWHub)

**Result:** Extend agent capabilities without touching core code!

---

## Next Steps

All major components now designed:

1. ✅ MCP Integration
2. ✅ Sub-agents & Forking
3. ✅ Cross-platform Architecture
4. ✅ Instruction Reloading
5. ✅ Context Window Management
6. ✅ Model Selection
7. ✅ Semantic Memory Search
8. ✅ **Plugin & Skill Discovery** ← NEW

**Ready to build!** 🚀
