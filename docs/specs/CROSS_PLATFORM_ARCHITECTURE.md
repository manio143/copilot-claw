# OpenClaw Lite - Cross-Platform Architecture

**Version:** 1.0  
**Date:** 2026-02-20  
**Target Platforms:** Windows 10/11, Linux (Ubuntu 20.04+, Debian, Fedora, Arch)

## Design Goals

1. **Single Codebase** - No platform-specific forks
2. **Native Feel** - Respect platform conventions
3. **Zero Manual Porting** - Automatic cross-platform behavior
4. **Consistent UX** - Same features on all platforms
5. **Easy Installation** - Platform-native installers where possible

---

## Technology Stack Rationale

### Core: Node.js + TypeScript

**Why Node.js?**
- ✅ Native cross-platform runtime
- ✅ Copilot SDK officially supports Node.js
- ✅ Excellent async/await for agent orchestration
- ✅ Rich ecosystem (filesystem, process management)
- ✅ Easy packaging (pkg, nexe, electron)

**Alternatives Considered:**

| Language | Cross-Platform | Copilot SDK | Ecosystem | Verdict |
|----------|----------------|-------------|-----------|---------|
| Python | ✅ Good | ✅ Official | ✅ Excellent | ⚠️ Distribution harder |
| Go | ✅ Excellent | ✅ Official | ⚠️ Smaller | ✅ Good alternative |
| .NET | ✅ Good | ✅ Official | ✅ Good | ⚠️ Runtime size |
| Rust | ✅ Excellent | ❌ Community | ⚠️ Smaller | ❌ No official SDK |

**Decision: Node.js + TypeScript**
- Best balance of cross-platform support, SDK maturity, and ecosystem
- TypeScript adds safety without runtime overhead
- Proven track record (VS Code, Electron apps, etc.)

---

## Cross-Platform Concerns & Solutions

### 1. File Paths

**Problem:**
```
Windows: C:\Users\John\workspace\file.txt
Linux:   /home/john/workspace/file.txt
```

**Solution: Use `path` module everywhere**

```typescript
import path from 'path';

// ❌ BAD: Hard-coded separators
const filePath = baseDir + '/' + filename;
const configPath = 'C:\\Users\\...';

// ✅ GOOD: Platform-agnostic
const filePath = path.join(baseDir, filename);
const configPath = path.resolve(process.env.HOME || process.env.USERPROFILE, '.openclaw-lite');

// ✅ GOOD: Cross-platform home directory
import os from 'os';
const homeDir = os.homedir();
const configDir = path.join(homeDir, '.openclaw-lite');
```

**Standard Locations:**

| Purpose | Linux | Windows |
|---------|-------|---------|
| Config | `~/.config/openclaw-lite/` | `%APPDATA%\openclaw-lite\` |
| Data | `~/.local/share/openclaw-lite/` | `%LOCALAPPDATA%\openclaw-lite\` |
| Cache | `~/.cache/openclaw-lite/` | `%TEMP%\openclaw-lite\` |
| Logs | `~/.local/share/openclaw-lite/logs/` | `%LOCALAPPDATA%\openclaw-lite\logs\` |

**Implementation:**

```typescript
import os from 'os';
import path from 'path';

export class PlatformPaths {
    private static isWindows = process.platform === 'win32';

    static getConfigDir(): string {
        if (this.isWindows) {
            return path.join(process.env.APPDATA!, 'openclaw-lite');
        } else {
            return path.join(os.homedir(), '.config', 'openclaw-lite');
        }
    }

    static getDataDir(): string {
        if (this.isWindows) {
            return path.join(process.env.LOCALAPPDATA!, 'openclaw-lite');
        } else {
            return path.join(os.homedir(), '.local', 'share', 'openclaw-lite');
        }
    }

    static getCacheDir(): string {
        if (this.isWindows) {
            return path.join(process.env.TEMP!, 'openclaw-lite');
        } else {
            return path.join(os.homedir(), '.cache', 'openclaw-lite');
        }
    }

    static getWorkspaceDir(): string {
        // Default workspace location
        return path.join(this.getDataDir(), 'workspace');
    }

    static ensureDirectories(): void {
        const dirs = [
            this.getConfigDir(),
            this.getDataDir(),
            this.getCacheDir(),
            this.getWorkspaceDir(),
        ];

        for (const dir of dirs) {
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
        }
    }
}
```

---

### 2. Process Management

**Problem:**
- Process spawning differs (shell syntax, escape rules)
- Signal handling (SIGTERM vs Windows close events)
- Child process cleanup

**Solution: Abstraction Layer**

```typescript
import { spawn, ChildProcess } from 'child_process';

export class ProcessManager {
    private static isWindows = process.platform === 'win32';

    static spawn(command: string, args: string[], options?: any): ChildProcess {
        // Normalize options
        const spawnOptions = {
            ...options,
            shell: this.isWindows,  // Windows needs shell for .bat/.cmd
            windowsHide: true,      // Hide console window on Windows
        };

        return spawn(command, args, spawnOptions);
    }

    static async kill(pid: number): Promise<void> {
        if (this.isWindows) {
            // Windows: Use taskkill for clean shutdown
            spawn('taskkill', ['/pid', pid.toString(), '/f', '/t']);
        } else {
            // Linux: Send SIGTERM
            process.kill(pid, 'SIGTERM');
        }
    }

    static async killGracefully(proc: ChildProcess, timeoutMs = 5000): Promise<void> {
        return new Promise((resolve) => {
            let killed = false;

            // Try graceful shutdown
            proc.kill('SIGTERM');

            // Force kill after timeout
            const timer = setTimeout(() => {
                if (!killed && proc.pid) {
                    this.kill(proc.pid);
                }
            }, timeoutMs);

            proc.on('exit', () => {
                killed = true;
                clearTimeout(timer);
                resolve();
            });
        });
    }
}
```

---

### 3. Copilot CLI Installation

**Problem:**
- CLI installation paths differ
- Executable names differ (`.exe` on Windows)

**Solution: Smart CLI Discovery**

```typescript
import { execSync } from 'child_process';
import which from 'which';

export class CopilotCLI {
    private static isWindows = process.platform === 'win32';

    static async findCLI(): Promise<string> {
        // 1. Check if in PATH
        try {
            const cliPath = await which('copilot');
            return cliPath;
        } catch {
            // Not in PATH
        }

        // 2. Check common installation locations
        const searchPaths = this.getSearchPaths();
        
        for (const searchPath of searchPaths) {
            const cliPath = path.join(searchPath, this.getCLIExecutableName());
            if (fs.existsSync(cliPath)) {
                return cliPath;
            }
        }

        throw new Error(
            'Copilot CLI not found. Please install: ' +
            'https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli'
        );
    }

    private static getSearchPaths(): string[] {
        if (this.isWindows) {
            return [
                path.join(process.env.LOCALAPPDATA!, 'Programs', 'GitHub Copilot CLI'),
                path.join(process.env.PROGRAMFILES!, 'GitHub Copilot CLI'),
                path.join(process.env['PROGRAMFILES(X86)']!, 'GitHub Copilot CLI'),
            ];
        } else {
            return [
                '/usr/local/bin',
                '/usr/bin',
                path.join(os.homedir(), '.local', 'bin'),
                path.join(os.homedir(), 'bin'),
            ];
        }
    }

    private static getCLIExecutableName(): string {
        return this.isWindows ? 'copilot.exe' : 'copilot';
    }

    static async verify(): Promise<{ version: string; authenticated: boolean }> {
        const cliPath = await this.findCLI();
        
        // Check version
        const versionOutput = execSync(`"${cliPath}" --version`, { encoding: 'utf-8' });
        const version = versionOutput.trim();

        // Check authentication
        let authenticated = false;
        try {
            execSync(`"${cliPath}" auth status`, { encoding: 'utf-8' });
            authenticated = true;
        } catch {
            // Not authenticated
        }

        return { version, authenticated };
    }
}
```

---

### 4. MCP Server Integration

**Problem:**
- MCP servers use stdio (pipes) - behavior differs on Windows
- Executable paths and extensions
- npm/npx command differences

**Solution: Platform-Aware MCP Client**

```typescript
import { spawn } from 'child_process';

export class MCPServerManager {
    private static isWindows = process.platform === 'win32';

    static async spawnServer(config: MCPServerConfig): Promise<MCPServerConnection> {
        const { command, args = [], env = {} } = config;

        // Normalize command
        const normalizedCommand = this.normalizeCommand(command);
        
        // Spawn process with platform-specific options
        const proc = spawn(normalizedCommand, args, {
            stdio: ['pipe', 'pipe', 'pipe'],  // stdin, stdout, stderr
            env: { ...process.env, ...env },
            shell: this.isWindows,
            windowsHide: true,
        });

        return new MCPServerConnection(proc, config);
    }

    private static normalizeCommand(command: string): string {
        // Handle npm/npx commands
        if (command === 'npx' && this.isWindows) {
            return 'npx.cmd';  // Windows uses .cmd wrapper
        }

        if (command === 'npm' && this.isWindows) {
            return 'npm.cmd';
        }

        // Handle .sh scripts on Windows (via Git Bash or WSL)
        if (command.endsWith('.sh') && this.isWindows) {
            // Try to find bash
            try {
                const bashPath = which.sync('bash');
                return bashPath;  // Return bash, add script as first arg
            } catch {
                throw new Error(
                    `Cannot execute .sh script on Windows without Git Bash or WSL: ${command}`
                );
            }
        }

        return command;
    }

    static async spawnNpmPackageServer(
        packageName: string,
        args: string[] = []
    ): Promise<MCPServerConnection> {
        // Use npx to run MCP server packages
        return this.spawnServer({
            command: 'npx',
            args: ['-y', packageName, ...args],
        });
    }
}
```

**MCP Config Example (Cross-Platform):**

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "{WORKSPACE}"],
      "description": "Filesystem access"
    },
    "brave-search": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-brave-search"],
      "env": {
        "BRAVE_API_KEY": "${BRAVE_API_KEY}"
      }
    }
  }
}
```

**Template Variable Expansion:**

```typescript
export class ConfigTemplates {
    static expand(value: string): string {
        // Expand {WORKSPACE} to platform-specific workspace path
        let expanded = value.replace(/{WORKSPACE}/g, PlatformPaths.getWorkspaceDir());
        
        // Expand {HOME} to user home directory
        expanded = expanded.replace(/{HOME}/g, os.homedir());
        
        // Expand environment variables ${VAR}
        expanded = expanded.replace(/\$\{(\w+)\}/g, (_, varName) => {
            return process.env[varName] || '';
        });

        return expanded;
    }
}
```

---

### 5. Cron Scheduling (Periodic Tasks)

**Problem:**
- Linux: Native `cron` available
- Windows: No native cron (Task Scheduler is complex API)

**Solution: Built-in Scheduler**

```typescript
import cron from 'node-cron';  // Cross-platform cron library

export class SchedulerManager {
    private tasks = new Map<string, cron.ScheduledTask>();

    schedule(name: string, cronExpr: string, task: () => Promise<void>): void {
        // Validate cron expression
        if (!cron.validate(cronExpr)) {
            throw new Error(`Invalid cron expression: ${cronExpr}`);
        }

        // Schedule task
        const scheduledTask = cron.schedule(cronExpr, async () => {
            try {
                await task();
            } catch (error) {
                console.error(`Scheduled task "${name}" failed:`, error);
            }
        });

        this.tasks.set(name, scheduledTask);
    }

    unschedule(name: string): void {
        const task = this.tasks.get(name);
        if (task) {
            task.stop();
            this.tasks.delete(name);
        }
    }

    listScheduled(): string[] {
        return Array.from(this.tasks.keys());
    }
}

// Usage
const scheduler = new SchedulerManager();

// Check email every 30 minutes
scheduler.schedule('email-check', '*/30 * * * *', async () => {
    await checkEmail();
});

// Daily backup at 2 AM
scheduler.schedule('daily-backup', '0 2 * * *', async () => {
    await backupData();
});
```

**Persistence:** Store schedule config in JSON, restore on startup

```typescript
interface ScheduleConfig {
    name: string;
    cronExpr: string;
    taskType: 'email-check' | 'backup' | 'custom';
    enabled: boolean;
}

export class PersistentScheduler extends SchedulerManager {
    private configPath: string;

    constructor() {
        super();
        this.configPath = path.join(PlatformPaths.getConfigDir(), 'schedule.json');
        this.loadSchedules();
    }

    private loadSchedules(): void {
        if (!fs.existsSync(this.configPath)) return;

        const config: ScheduleConfig[] = JSON.parse(
            fs.readFileSync(this.configPath, 'utf-8')
        );

        for (const schedule of config) {
            if (schedule.enabled) {
                this.schedule(schedule.name, schedule.cronExpr, this.getTask(schedule.taskType));
            }
        }
    }

    private saveSchedules(): void {
        const schedules = Array.from(this.tasks.keys()).map(name => ({
            name,
            cronExpr: '...',  // Store original cron expr
            enabled: true,
        }));

        fs.writeFileSync(this.configPath, JSON.stringify(schedules, null, 2));
    }

    private getTask(taskType: string): () => Promise<void> {
        // Map task types to actual implementations
        // ...
    }
}
```

---

### 6. System Tray / Background Service

**Problem:**
- Linux: Varies by desktop environment (GNOME, KDE, etc.)
- Windows: Native system tray APIs

**Solution: Electron for consistent tray experience**

```typescript
import { app, Tray, Menu } from 'electron';
import path from 'path';

export class SystemTrayManager {
    private tray: Tray | null = null;

    initialize(): void {
        const iconPath = this.getIconPath();
        this.tray = new Tray(iconPath);

        const contextMenu = Menu.buildFromTemplate([
            { label: 'Open Workspace', click: () => this.openWorkspace() },
            { label: 'Check Email', click: () => this.checkEmail() },
            { type: 'separator' },
            { label: 'Settings', click: () => this.openSettings() },
            { type: 'separator' },
            { label: 'Quit', click: () => app.quit() }
        ]);

        this.tray.setContextMenu(contextMenu);
        this.tray.setToolTip('OpenClaw Lite');
    }

    private getIconPath(): string {
        // Different icon for different platforms
        if (process.platform === 'win32') {
            return path.join(__dirname, 'assets', 'icon.ico');
        } else if (process.platform === 'darwin') {
            return path.join(__dirname, 'assets', 'iconTemplate.png');
        } else {
            return path.join(__dirname, 'assets', 'icon.png');
        }
    }

    notify(title: string, message: string): void {
        if (this.tray) {
            this.tray.displayBalloon({
                title,
                content: message,
                icon: this.getIconPath(),
            });
        }
    }
}
```

**Alternative: No GUI (CLI only)**

For headless/server use cases, skip Electron entirely:

```typescript
// Pure Node.js background service
export class BackgroundService {
    start(): void {
        console.log('OpenClaw Lite started in background mode');
        
        // Keep process alive
        setInterval(() => {
            // Heartbeat
        }, 60000);
    }

    async stop(): Promise<void> {
        console.log('Shutting down...');
        // Cleanup
        process.exit(0);
    }
}
```

---

### 7. Configuration File Format

**Cross-Platform Config:**

```json
{
  "version": "1.0",
  "platform": "auto",
  "paths": {
    "workspace": "{DATA_DIR}/workspace",
    "logs": "{DATA_DIR}/logs",
    "cache": "{CACHE_DIR}"
  },
  "copilot": {
    "cliPath": "auto",
    "model": "gpt-4.1",
    "autoStart": true
  },
  "mcp": {
    "servers": {
      "filesystem": {
        "command": "npx",
        "args": ["-y", "@modelcontextprotocol/server-filesystem", "{WORKSPACE}"]
      }
    }
  },
  "scheduling": {
    "enabled": true,
    "tasks": [
      {
        "name": "email-check",
        "cron": "*/30 * * * *",
        "enabled": true
      }
    ]
  }
}
```

**Template Variables:**
- `{DATA_DIR}` → Platform-specific data directory
- `{CONFIG_DIR}` → Platform-specific config directory
- `{CACHE_DIR}` → Platform-specific cache directory
- `{WORKSPACE}` → Workspace directory
- `{HOME}` → User home directory
- `${ENV_VAR}` → Environment variable

---

### 8. Installation & Distribution

#### Linux

**Option A: npm global install**

```bash
npm install -g openclaw-lite
openclaw-lite init
```

**Option B: Standalone binary**

```bash
# Using pkg or nexe
pkg package.json --targets node18-linux-x64
# Produces: openclaw-lite-linux
```

**Option C: AppImage**

```bash
# Build AppImage for portable Linux distribution
# Single file, works on any distro
```

**Option D: System packages**

```bash
# .deb for Debian/Ubuntu
dpkg -i openclaw-lite_1.0.0_amd64.deb

# .rpm for Fedora/RHEL
rpm -i openclaw-lite-1.0.0.x86_64.rpm

# AUR for Arch Linux
yay -S openclaw-lite
```

#### Windows

**Option A: npm global install**

```powershell
npm install -g openclaw-lite
openclaw-lite init
```

**Option B: Standalone .exe**

```bash
# Using pkg
pkg package.json --targets node18-win-x64
# Produces: openclaw-lite.exe
```

**Option C: MSI Installer**

```bash
# Using electron-builder or WiX Toolset
# Proper Windows installer with Start Menu, uninstaller, etc.
```

**Option D: Portable .zip**

```
openclaw-lite-windows-portable.zip
├── openclaw-lite.exe
├── config/
└── README.txt
```

#### Cross-Platform: Electron Package

**If using Electron for tray/GUI:**

```bash
# electron-builder supports all platforms
npm run build:linux
npm run build:win
npm run build:mac  # Bonus!

# Produces:
# - openclaw-lite-1.0.0.AppImage
# - openclaw-lite-setup-1.0.0.exe
# - openclaw-lite-1.0.0.dmg
```

---

### 9. Testing Strategy

**Cross-Platform CI:**

```yaml
# .github/workflows/test.yml
name: Cross-Platform Tests

on: [push, pull_request]

jobs:
  test:
    strategy:
      matrix:
        os: [ubuntu-latest, windows-latest, macos-latest]
        node: [18, 20]
    
    runs-on: ${{ matrix.os }}
    
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: ${{ matrix.node }}
      
      - run: npm ci
      - run: npm test
      - run: npm run test:integration
```

**Platform-Specific Tests:**

```typescript
// tests/platform.test.ts
import { describe, it, expect } from 'vitest';
import { PlatformPaths } from '../src/platform';

describe('PlatformPaths', () => {
    it('should return correct config dir', () => {
        const configDir = PlatformPaths.getConfigDir();
        
        if (process.platform === 'win32') {
            expect(configDir).toContain('AppData\\Roaming');
        } else {
            expect(configDir).toContain('.config');
        }
    });

    it('should create directories', () => {
        PlatformPaths.ensureDirectories();
        
        const dirs = [
            PlatformPaths.getConfigDir(),
            PlatformPaths.getDataDir(),
        ];

        for (const dir of dirs) {
            expect(fs.existsSync(dir)).toBe(true);
        }
    });
});
```

---

### 10. Developer Experience

**Cross-Platform npm scripts:**

```json
{
  "scripts": {
    "dev": "tsx src/index.ts",
    "build": "tsc",
    "test": "vitest",
    "test:integration": "vitest run tests/integration",
    
    "package:linux": "pkg . --targets node18-linux-x64 -o dist/openclaw-lite-linux",
    "package:win": "pkg . --targets node18-win-x64 -o dist/openclaw-lite.exe",
    "package:all": "npm run package:linux && npm run package:win",
    
    "start": "node dist/index.js"
  }
}
```

**VS Code Tasks (cross-platform):**

```json
{
  "version": "2.0.0",
  "tasks": [
    {
      "label": "Run Dev",
      "type": "npm",
      "script": "dev",
      "problemMatcher": ["$tsc-watch"],
      "isBackground": true
    },
    {
      "label": "Build",
      "type": "npm",
      "script": "build",
      "group": {
        "kind": "build",
        "isDefault": true
      }
    }
  ]
}
```

---

## Recommended Tech Stack Summary

```
Runtime:           Node.js 18+ (LTS)
Language:          TypeScript 5+
Agent SDK:         @github/copilot-sdk
Process Manager:   Node.js child_process + custom abstraction
File System:       Node.js fs/promises + path
Scheduling:        node-cron (cross-platform)
Config:            JSON with template variables
CLI Discovery:     which + custom search paths
Testing:           Vitest (fast, cross-platform)
Packaging:         pkg (standalone) + electron-builder (GUI)
CI/CD:             GitHub Actions (matrix: Linux, Windows)
```

---

## Architecture Layers

```
┌─────────────────────────────────────────────────────────┐
│              Application Layer                          │
│  (Agent logic, MCP integration, conversation mgmt)      │
└────────────────────┬────────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────────┐
│         Platform Abstraction Layer                      │
│  ┌──────────────────────────────────────────────────┐   │
│  │ PlatformPaths   ProcessManager   CopilotCLI      │   │
│  │ ConfigLoader    MCPServerManager  Scheduler      │   │
│  └──────────────────────────────────────────────────┘   │
└────────────────────┬────────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────────┐
│              Node.js Runtime                            │
│  (fs, path, child_process, os, crypto, etc.)            │
└─────────────────────────────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────────┐
│              Operating System                           │
│  Windows 10/11    Linux (various distros)               │
└─────────────────────────────────────────────────────────┘
```

---

## Implementation Checklist

### Phase 1: Core Abstraction
- [ ] `PlatformPaths` - Cross-platform directories
- [ ] `ProcessManager` - Process spawning/cleanup
- [ ] `CopilotCLI` - CLI discovery and verification
- [ ] `ConfigLoader` - Template variable expansion
- [ ] Unit tests for all abstractions

### Phase 2: Platform Testing
- [ ] Set up GitHub Actions (Linux + Windows)
- [ ] Integration tests on both platforms
- [ ] Path handling tests
- [ ] Process management tests
- [ ] MCP server spawning tests

### Phase 3: Distribution
- [ ] npm package (cross-platform)
- [ ] Standalone Linux binary (pkg)
- [ ] Standalone Windows .exe (pkg)
- [ ] Installation docs for both platforms

### Phase 4: Advanced Features (Optional)
- [ ] Electron-based system tray
- [ ] MSI installer (Windows)
- [ ] .deb/.rpm packages (Linux)
- [ ] Auto-updater

---

## Potential Issues & Solutions

### Issue 1: Copilot CLI Not in PATH

**Detection:**
```typescript
const cliStatus = await CopilotCLI.verify();
if (!cliStatus.found) {
    console.error('Copilot CLI not found. Please install it:');
    console.error('https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli');
    process.exit(1);
}
```

### Issue 2: Different Shell Environments

**Linux:** bash, zsh, fish, etc.  
**Windows:** cmd, PowerShell, Git Bash

**Solution:** Use `shell: true` option in spawn, or normalize to `sh` on Unix

### Issue 3: Line Endings

**Windows:** `\r\n` (CRLF)  
**Linux:** `\n` (LF)

**Solution:** Normalize in code:
```typescript
const normalized = text.replace(/\r\n/g, '\n');
```

Use `.gitattributes`:
```
* text=auto
*.ts text eol=lf
*.json text eol=lf
```

### Issue 4: File Permissions

**Linux:** chmod +x needed for scripts  
**Windows:** No execute bit

**Solution:** Handle in package scripts:
```json
{
  "scripts": {
    "postinstall": "node scripts/fix-permissions.js"
  }
}
```

```typescript
// scripts/fix-permissions.js
if (process.platform !== 'win32') {
    fs.chmodSync('./scripts/some-script.sh', 0o755);
}
```

---

## Conclusion

**Strategy:** Build platform abstraction layer from day one, test on both platforms continuously.

**Key Principles:**
1. Use Node.js built-ins (path, os) over hard-coded paths
2. Test on both platforms via CI
3. Provide platform-specific documentation
4. Handle edge cases gracefully (missing CLI, permissions, etc.)

**Deliverable:** Single codebase that works identically on Windows and Linux, with platform-specific optimizations where needed.

Next: Implement platform abstraction layer as foundation for all features.
