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

    mockTracer = {
      span: jest.fn((name, fn) => fn({
        setAttribute: jest.fn(),
        addEvent: jest.fn(),
        setStatus: jest.fn(),
      })),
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
});
