import 'reflect-metadata';
import { SystemPromptBuilder } from '../../../../src/agent/application/SystemPromptBuilder.js';
import { IPluginOrchestrator } from '../../../../src/plugins/domain/IPluginOrchestrator.js';
import { IMCPManager } from '../../../../src/mcp/domain/IMCPManager.js';
import { IToolRegistry } from '../../../../src/tools/domain/interfaces/IToolRegistry.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { ITracer } from '../../../../src/core/interfaces/ITracer.js';
import { Result } from '../../../../src/core/types/Result.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('SystemPromptBuilder', () => {
  let builder: SystemPromptBuilder;
  let mockPluginOrchestrator: jest.Mocked<IPluginOrchestrator>;
  let mockMCPManager: jest.Mocked<IMCPManager>;
  let mockToolRegistry: jest.Mocked<IToolRegistry>;
  let mockLogger: jest.Mocked<ILogger>;
  let mockTracer: jest.Mocked<ITracer>;
  let testDir: string;
  let spanMock: any;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'system-prompt-test-'));

    mockPluginOrchestrator = {
      listPlugins: jest.fn(),
      findPlugin: jest.fn(),
    } as any;

    mockMCPManager = {
      getAllConnections: jest.fn(() => []),
    } as any;

    mockToolRegistry = {
      list: jest.fn(() => Promise.resolve(Result.ok([]))),
      register: jest.fn(),
      unregister: jest.fn(),
      get: jest.fn(),
      listByPlugin: jest.fn(),
    } as any;

    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as any;

    spanMock = {
      setAttribute: jest.fn(),
      addEvent: jest.fn(),
      setStatus: jest.fn(),
    };

    mockTracer = {
      span: jest.fn((name, fn) => fn(spanMock)),
    } as any;

    builder = new SystemPromptBuilder(
      mockPluginOrchestrator,
      mockMCPManager,
      mockToolRegistry,
      mockLogger,
      mockTracer
    );
  });

  afterEach(() => {
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  it('should build base system prompt when no plugins', async () => {
    jest.mocked(mockPluginOrchestrator.listPlugins).mockResolvedValue(
      Result.ok([])
    );

    const prompt = await builder.buildSystemPrompt();

    expect(prompt).toContain('OpenClaw Lite Agent');
    expect(prompt).toContain('Capabilities');
  });

  it('should include plugin instructions from SKILL.md', async () => {
    // Create plugin with SKILL.md
    const pluginDir = path.join(testDir, 'test-plugin');
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(
      path.join(pluginDir, 'SKILL.md'),
      '# Test Plugin\n\nUse this for testing.'
    );

    const mockPlugin = {
      id: { toString: () => 'plugin-1' },
      name: 'Test Plugin',
      path: pluginDir,
      manifest: {},
    };

    jest.mocked(mockPluginOrchestrator.listPlugins).mockResolvedValue(
      Result.ok([mockPlugin as any])
    );

    jest.mocked(mockPluginOrchestrator.findPlugin).mockResolvedValue(
      Result.ok({ isSome: () => true, isNone: () => false, unwrap: () => mockPlugin } as any)
    );

    const prompt = await builder.buildSystemPrompt();

    expect(prompt).toContain('Plugin: Test Plugin');
    expect(prompt).toContain('Use this for testing');
  });

  it('should include MCP server capabilities', async () => {
    jest.mocked(mockPluginOrchestrator.listPlugins).mockResolvedValue(
      Result.ok([])
    );

    jest.mocked(mockMCPManager.getAllConnections).mockReturnValue([
      { serverId: 'weather', status: 'connected' as any } as any,
      { serverId: 'calendar', status: 'connected' as any } as any,
    ]);

    const prompt = await builder.buildSystemPrompt();

    expect(prompt).toContain('MCP Servers Available');
    expect(prompt).toContain('weather');
    expect(prompt).toContain('calendar');
  });

  describe('Instruction file loading', () => {
    it('should load instruction files and include content in prompt', async () => {
      // Create instruction files
      fs.writeFileSync(path.join(testDir, 'SOUL.md'), '# Soul\n\nI am an AI agent.');
      fs.writeFileSync(path.join(testDir, 'AGENTS.md'), '# Agents\n\nAgent instructions.');
      fs.writeFileSync(path.join(testDir, 'USER.md'), '# User\n\nUser context.');
      fs.writeFileSync(path.join(testDir, 'TOOLS.md'), '# Tools\n\nTool notes.');

      const builderWithWorkspace = new SystemPromptBuilder(
        mockPluginOrchestrator,
        mockMCPManager,
        mockToolRegistry,
        mockLogger,
        mockTracer,
        testDir,
        ['SOUL.md', 'AGENTS.md', 'USER.md', 'TOOLS.md']
      );

      jest.mocked(mockPluginOrchestrator.listPlugins).mockResolvedValue(Result.ok([]));

      const prompt = await builderWithWorkspace.buildSystemPrompt();

      expect(prompt).toContain('# Workspace Context');
      expect(prompt).toContain('## SOUL.md');
      expect(prompt).toContain('I am an AI agent');
      expect(prompt).toContain('## AGENTS.md');
      expect(prompt).toContain('Agent instructions');
      expect(prompt).toContain('## USER.md');
      expect(prompt).toContain('User context');
      expect(prompt).toContain('## TOOLS.md');
      expect(prompt).toContain('Tool notes');

      // Verify tracing
      expect(spanMock.setAttribute).toHaveBeenCalledWith('instruction_files.loaded', 4);
      expect(spanMock.setAttribute).toHaveBeenCalledWith('instruction_file.SOUL.md.size', expect.any(Number));
    });

    it('should silently skip missing files', async () => {
      // Create only some files
      fs.writeFileSync(path.join(testDir, 'SOUL.md'), '# Soul\n\nContent');

      const builderWithWorkspace = new SystemPromptBuilder(
        mockPluginOrchestrator,
        mockMCPManager,
        mockToolRegistry,
        mockLogger,
        mockTracer,
        testDir,
        ['SOUL.md', 'MISSING.md', 'AGENTS.md']
      );

      jest.mocked(mockPluginOrchestrator.listPlugins).mockResolvedValue(Result.ok([]));

      const prompt = await builderWithWorkspace.buildSystemPrompt();

      expect(prompt).toContain('## SOUL.md');
      expect(prompt).not.toContain('## MISSING.md');
      expect(prompt).not.toContain('## AGENTS.md');

      // Verify only 1 file loaded
      expect(spanMock.setAttribute).toHaveBeenCalledWith('instruction_files.loaded', 1);

      // Verify debug logging for missing files
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'Instruction file not found, skipping',
        { filename: 'MISSING.md' }
      );
    });

    it('should handle empty files gracefully', async () => {
      // Create files with various empty states
      fs.writeFileSync(path.join(testDir, 'SOUL.md'), '# Soul\n\nReal content');
      fs.writeFileSync(path.join(testDir, 'EMPTY1.md'), '');
      fs.writeFileSync(path.join(testDir, 'EMPTY2.md'), '   \n\n  ');
      fs.writeFileSync(path.join(testDir, 'USER.md'), '# User\n\nMore content');

      const builderWithWorkspace = new SystemPromptBuilder(
        mockPluginOrchestrator,
        mockMCPManager,
        mockToolRegistry,
        mockLogger,
        mockTracer,
        testDir,
        ['SOUL.md', 'EMPTY1.md', 'EMPTY2.md', 'USER.md']
      );

      jest.mocked(mockPluginOrchestrator.listPlugins).mockResolvedValue(Result.ok([]));

      const prompt = await builderWithWorkspace.buildSystemPrompt();

      expect(prompt).toContain('## SOUL.md');
      expect(prompt).toContain('Real content');
      expect(prompt).toContain('## USER.md');
      expect(prompt).toContain('More content');
      expect(prompt).not.toContain('## EMPTY1.md');
      expect(prompt).not.toContain('## EMPTY2.md');

      // Verify only 2 files loaded (non-empty ones)
      expect(spanMock.setAttribute).toHaveBeenCalledWith('instruction_files.loaded', 2);

      // Verify debug logging for empty files
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'Skipping empty instruction file',
        { filename: 'EMPTY1.md' }
      );
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'Skipping empty instruction file',
        { filename: 'EMPTY2.md' }
      );
    });

    it('should not load instruction files when no workspacePath is provided', async () => {
      // Builder without workspacePath (backward compatibility)
      const builderNoWorkspace = new SystemPromptBuilder(
        mockPluginOrchestrator,
        mockMCPManager,
        mockToolRegistry,
        mockLogger,
        mockTracer
      );

      jest.mocked(mockPluginOrchestrator.listPlugins).mockResolvedValue(Result.ok([]));

      const prompt = await builderNoWorkspace.buildSystemPrompt();

      expect(prompt).not.toContain('# Workspace Context');
      expect(prompt).toContain('OpenClaw Lite Agent');

      // Verify no instruction file loading attempted
      expect(spanMock.setAttribute).not.toHaveBeenCalledWith(
        'instruction_files.loaded',
        expect.any(Number)
      );
    });

    it('should work with custom file list', async () => {
      // Create custom files
      fs.writeFileSync(path.join(testDir, 'CUSTOM1.md'), '# Custom 1\n\nCustom content 1');
      fs.writeFileSync(path.join(testDir, 'CUSTOM2.md'), '# Custom 2\n\nCustom content 2');

      const builderWithCustomFiles = new SystemPromptBuilder(
        mockPluginOrchestrator,
        mockMCPManager,
        mockToolRegistry,
        mockLogger,
        mockTracer,
        testDir,
        ['CUSTOM1.md', 'CUSTOM2.md']
      );

      jest.mocked(mockPluginOrchestrator.listPlugins).mockResolvedValue(Result.ok([]));

      const prompt = await builderWithCustomFiles.buildSystemPrompt();

      expect(prompt).toContain('## CUSTOM1.md');
      expect(prompt).toContain('Custom content 1');
      expect(prompt).toContain('## CUSTOM2.md');
      expect(prompt).toContain('Custom content 2');

      // Default files should not be present
      expect(prompt).not.toContain('## SOUL.md');
      expect(prompt).not.toContain('## AGENTS.md');

      expect(spanMock.setAttribute).toHaveBeenCalledWith('instruction_files.loaded', 2);
    });

    it('should insert instruction content between base prompt and plugin instructions', async () => {
      fs.writeFileSync(path.join(testDir, 'SOUL.md'), 'Soul content');

      const pluginDir = path.join(testDir, 'test-plugin');
      fs.mkdirSync(pluginDir, { recursive: true });
      fs.writeFileSync(path.join(pluginDir, 'SKILL.md'), 'Plugin skill content');

      const mockPlugin = {
        id: { toString: () => 'plugin-1' },
        name: 'Test Plugin',
        path: pluginDir,
        manifest: {},
      };

      jest.mocked(mockPluginOrchestrator.listPlugins).mockResolvedValue(
        Result.ok([mockPlugin as any])
      );

      jest.mocked(mockPluginOrchestrator.findPlugin).mockResolvedValue(
        Result.ok({ isSome: () => true, isNone: () => false, unwrap: () => mockPlugin } as any)
      );

      const builderWithWorkspace = new SystemPromptBuilder(
        mockPluginOrchestrator,
        mockMCPManager,
        mockToolRegistry,
        mockLogger,
        mockTracer,
        testDir,
        ['SOUL.md']
      );

      const prompt = await builderWithWorkspace.buildSystemPrompt();

      // Verify order: base prompt -> instruction files -> plugin instructions
      const basePromptIndex = prompt.indexOf('OpenClaw Lite Agent');
      const instructionIndex = prompt.indexOf('# Workspace Context');
      const pluginIndex = prompt.indexOf('Plugin: Test Plugin');

      expect(basePromptIndex).toBeGreaterThan(-1);
      expect(instructionIndex).toBeGreaterThan(basePromptIndex);
      expect(pluginIndex).toBeGreaterThan(instructionIndex);
    });

    it('should set tracing attributes for file sizes', async () => {
      const soulContent = '# Soul\n\nThis is soul content';
      const agentsContent = '# Agents\n\nThis is agents content with more text';

      fs.writeFileSync(path.join(testDir, 'SOUL.md'), soulContent);
      fs.writeFileSync(path.join(testDir, 'AGENTS.md'), agentsContent);

      const builderWithWorkspace = new SystemPromptBuilder(
        mockPluginOrchestrator,
        mockMCPManager,
        mockToolRegistry,
        mockLogger,
        mockTracer,
        testDir,
        ['SOUL.md', 'AGENTS.md']
      );

      jest.mocked(mockPluginOrchestrator.listPlugins).mockResolvedValue(Result.ok([]));

      await builderWithWorkspace.buildSystemPrompt();

      expect(spanMock.setAttribute).toHaveBeenCalledWith('instruction_file.SOUL.md.size', soulContent.length);
      expect(spanMock.setAttribute).toHaveBeenCalledWith('instruction_file.AGENTS.md.size', agentsContent.length);
      expect(spanMock.setAttribute).toHaveBeenCalledWith('instruction_files.loaded', 2);
    });
  });
});
