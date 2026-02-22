/**
 * Integration tests for sub-agent tool registration
 *
 * Validates that all sub-agent tools are properly registered with the
 * Phase 0 tool system and can be invoked correctly.
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../../src/composition/bootstrap.js';
import { IToolRegistry } from '../../../src/tools/domain/interfaces/IToolRegistry.js';
import { SubAgentManager } from '../../../src/agent/sub-agents/SubAgentManager.js';

describe('Sub-Agent Tool Registration Integration', () => {
  beforeEach(async () => {
    Container.reset();
    await bootstrap();
  });

  afterEach(() => {
    shutdown();
    Container.reset();
  });

  describe('Tool Registration', () => {
    it('should register all 4 sub-agent tools with tool registry', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);

      const listResult = await toolRegistry.list();
      expect(listResult.isSuccess()).toBe(true);

      const tools = listResult.getValue();
      const toolNames = tools.map((t: { name: string }) => t.name);

      expect(toolNames).toContain('sessions_spawn');
      expect(toolNames).toContain('sessions_fork');
      expect(toolNames).toContain('sessions_list');
      expect(toolNames).toContain('sessions_send');
      expect(toolNames).toContain('sessions_status');
    });

    it('should have valid tool schemas for all sub-agent tools', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);

      const toolNames = [
        'sessions_spawn',
        'sessions_fork',
        'sessions_list',
        'sessions_send',
        'sessions_status',
      ];

      for (const toolName of toolNames) {
        const getResult = await toolRegistry.get(toolName);
        expect(getResult.isSuccess()).toBe(true);

        const tool = getResult.getValue();
        expect(tool).not.toBeNull();
        expect(tool!.name).toBe(toolName);
        expect(tool!.description).toBeDefined();
        expect(tool!.description.length).toBeGreaterThan(20);
        expect(tool!.schema).toBeDefined();
        expect(tool!.schema.type).toBe('object');
        expect(tool!.pluginId).toBeDefined();
      }
    });

    it('should have proper plugin ID for all sub-agent tools', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);

      const spawnResult = await toolRegistry.get('sessions_spawn');
      const spawn = spawnResult.getValue();
      expect(spawn).not.toBeNull();

      const pluginId = spawn!.pluginId.value;
      expect(pluginId).toBe('sub-agents');

      // All tools should have the same plugin ID
      const toolNames = [
        'sessions_spawn',
        'sessions_fork',
        'sessions_list',
        'sessions_send',
        'sessions_status',
      ];

      for (const toolName of toolNames) {
        const result = await toolRegistry.get(toolName);
        const tool = result.getValue();
        expect(tool!.pluginId.value).toBe(pluginId);
      }
    });
  });

  describe('Tool Invocation - sessions_spawn', () => {
    it('should spawn a sub-agent via sessions_spawn tool', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const subAgentManager =
        Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      // Mock the spawn method to avoid real API calls
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'test-agent-123',
        sessionId: 'session-123',
        status: 'running',
        model: 'gpt-4',
        task: 'test task',
      });

      const spawnResult = await toolRegistry.get('sessions_spawn');
      const spawnTool = spawnResult.getValue();
      expect(spawnTool).not.toBeNull();

      const executeResult = await spawnTool!.execute({
        task: 'Test task via tool invocation',
        cleanup: 'delete',
      });

      if (executeResult.isFailure()) {
        console.log('Execute failed:', executeResult.getError().message);
      }

      expect(executeResult.isSuccess()).toBe(true);

      const toolResult = executeResult.getValue();
      expect(toolResult.isSuccess()).toBe(true);

      const data = toolResult.getData() as any;
      expect(data.agentId).toBe('test-agent-123');
      expect(data.task).toBe('Test task via tool invocation');
      expect(data.cleanup).toBe('delete');

      // Verify spawn was called with correct parameters
      expect(spawnSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          task: 'Test task via tool invocation',
        }),
        undefined
      );

      spawnSpy.mockRestore();
    });

    it('should respect cleanup parameter', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const subAgentManager =
        Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'test-agent-456',
        sessionId: 'session-456',
        status: 'running',
        model: 'gpt-4',
        task: 'test task',
      });

      const spawnResult = await toolRegistry.get('sessions_spawn');
      const spawnTool = spawnResult.getValue();

      const executeResult = await spawnTool!.execute({
        task: 'Test with keep cleanup',
        cleanup: 'keep',
      });

      expect(executeResult.isSuccess()).toBe(true);

      const toolResult = executeResult.getValue();
      const data = toolResult.getData() as any;
      expect(data.cleanup).toBe('keep');

      spawnSpy.mockRestore();
    });

    it('should allow optional parameters', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const subAgentManager =
        Container.resolve<SubAgentManager>(Tokens.SubAgentManager);

      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'custom-agent-id',
        sessionId: 'custom-agent-id',
        status: 'running',
        model: 'gpt-4',
        task: 'test task',
      });

      const spawnResult = await toolRegistry.get('sessions_spawn');
      const spawnTool = spawnResult.getValue();

      const executeResult = await spawnTool!.execute({
        task: 'Test with all parameters',
        agentId: 'custom-agent-id',
        cleanup: 'keep',
        model: 'github-copilot/gpt-4',
        timeout: 300,
      });

      expect(executeResult.isSuccess()).toBe(true);

      spawnSpy.mockRestore();
    });
  });

  describe('Tool Invocation - sessions_fork', () => {
    it('should fork session via sessions_fork tool', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const forkableSession = Container.resolve(Tokens.ForkableSession) as any;

      // Mock the fork method
      const forkSpy = jest.spyOn(forkableSession, 'fork').mockResolvedValue({
        forkId: 'fork-123',
        response: 'Fork completed',
        contextUsed: 5,
        success: true,
        durationMs: 150,
      });

      const forkResult = await toolRegistry.get('sessions_fork');
      const forkTool = forkResult.getValue();
      expect(forkTool).not.toBeNull();

      const executeResult = await forkTool!.execute({
        task: 'Analyze the context',
        contextStrategy: 'recent',
        recentMessages: 5,
      });

      expect(executeResult.isSuccess()).toBe(true);

      const toolResult = executeResult.getValue();
      expect(toolResult.isSuccess()).toBe(true);

      const data = toolResult.getData() as any;
      expect(data.forkId).toBe('fork-123');
      expect(data.contextUsed).toBe(5);
      expect(data.contextDepth).toBe('recent');

      forkSpy.mockRestore();
    });

    it('should support different context strategies', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const forkableSession = Container.resolve(Tokens.ForkableSession) as any;

      const strategies: ('full' | 'recent' | 'summary')[] = [
        'full',
        'recent',
        'summary',
      ];

      for (const strategy of strategies) {
        const forkSpy = jest.spyOn(forkableSession, 'fork').mockResolvedValue({
          forkId: `fork-${strategy}`,
          response: 'Fork completed',
          contextUsed: 10,
          success: true,
          durationMs: 150,
        });

        const forkResult = await toolRegistry.get('sessions_fork');
        const forkTool = forkResult.getValue();

        const executeResult = await forkTool!.execute({
          task: `Test ${strategy} context`,
          contextStrategy: strategy,
        });

        expect(executeResult.isSuccess()).toBe(true);

        forkSpy.mockRestore();
      }
    });
  });

  describe('Tool Invocation - sessions_list', () => {
    it('should list agents via sessions_list tool', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const orchestrator = Container.resolve(Tokens.OpenClawStyleOrchestrator) as any;

      // Mock listAgents to return some test agents
      const listSpy = jest.spyOn(orchestrator, 'listAgents').mockResolvedValue([
        { agentId: 'agent-1', model: 'gpt-4', status: 'running', task: 'Task 1' },
        { agentId: 'agent-2', model: 'gpt-4', status: 'completed', task: 'Task 2' },
      ]);

      const listResult = await toolRegistry.get('sessions_list');
      const listTool = listResult.getValue();
      expect(listTool).not.toBeNull();

      const executeResult = await listTool!.execute({});

      expect(executeResult.isSuccess()).toBe(true);

      const toolResult = executeResult.getValue();
      expect(toolResult.isSuccess()).toBe(true);

      const data = toolResult.getData() as any;
      expect(data.agents).toBeDefined();
      expect(Array.isArray(data.agents)).toBe(true);
      expect(data.count).toBe(2);
      expect(data.agents[0].agentId).toBe('agent-1');
      expect(data.agents[1].agentId).toBe('agent-2');

      listSpy.mockRestore();
    });

    it('should return empty list when no agents exist', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const orchestrator = Container.resolve(Tokens.OpenClawStyleOrchestrator) as any;

      const listSpy = jest.spyOn(orchestrator, 'listAgents').mockResolvedValue([]);

      const listResult = await toolRegistry.get('sessions_list');
      const listTool = listResult.getValue();

      const executeResult = await listTool!.execute({});

      expect(executeResult.isSuccess()).toBe(true);

      const toolResult = executeResult.getValue();
      const data = toolResult.getData() as any;
      expect(data.agents).toBeDefined();
      expect(Array.isArray(data.agents)).toBe(true);
      expect(data.count).toBe(0);

      listSpy.mockRestore();
    });
  });

  describe('Tool Invocation - sessions_send', () => {
    it('should send message to agent via sessions_send tool', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const orchestrator = Container.resolve(Tokens.OpenClawStyleOrchestrator) as any;

      // Mock getAgentInfo to return an agent
      const getInfoSpy = jest.spyOn(orchestrator, 'getAgentInfo').mockReturnValue({
        agentId: 'agent-789',
        model: 'gpt-4',
        status: 'running',
        task: 'Target agent',
      });

      const sendResult = await toolRegistry.get('sessions_send');
      const sendTool = sendResult.getValue();
      expect(sendTool).not.toBeNull();

      const executeResult = await sendTool!.execute({
        agentId: 'agent-789',
        message: 'Please analyze this further',
      });

      expect(executeResult.isSuccess()).toBe(true);

      const toolResult = executeResult.getValue();
      expect(toolResult.isSuccess()).toBe(true);

      const data = toolResult.getData() as any;
      expect(data.agentId).toBe('agent-789');
      expect(data.message).toBe('Please analyze this further');
      expect(['queued', 'delivered']).toContain(data.status);

      getInfoSpy.mockRestore();
    });

    it('should fail when agent does not exist', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const orchestrator = Container.resolve(Tokens.OpenClawStyleOrchestrator) as any;

      // Mock getAgentInfo to return null (agent not found)
      const getInfoSpy = jest.spyOn(orchestrator, 'getAgentInfo').mockReturnValue(null);

      const sendResult = await toolRegistry.get('sessions_send');
      const sendTool = sendResult.getValue();

      const executeResult = await sendTool!.execute({
        agentId: 'non-existent-agent',
        message: 'Test message',
      });

      expect(executeResult.isFailure()).toBe(true);

      const error = executeResult.getError();
      expect(error.message).toContain('Agent not found');
      expect(error.message).toContain('non-existent-agent');

      getInfoSpy.mockRestore();
    });
  });

  describe('Tool Invocation - sessions_status', () => {
    it('should get status of a running agent via sessions_status tool', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const orchestrator = Container.resolve(Tokens.OpenClawStyleOrchestrator) as any;

      // Mock getAgentStatus to return a running agent
      const getStatusSpy = jest.spyOn(orchestrator, 'getAgentStatus').mockReturnValue({
        agentId: 'agent-running',
        status: 'running',
        model: 'gpt-4',
        task: 'Test task',
      });

      const statusResult = await toolRegistry.get('sessions_status');
      const statusTool = statusResult.getValue();
      expect(statusTool).not.toBeNull();

      const executeResult = await statusTool!.execute({
        agentId: 'agent-running',
      });

      expect(executeResult.isSuccess()).toBe(true);

      const toolResult = executeResult.getValue();
      expect(toolResult.isSuccess()).toBe(true);

      const data = toolResult.getData() as any;
      expect(data.agentId).toBe('agent-running');
      expect(data.status).toBe('running');

      getStatusSpy.mockRestore();
    });

    it('should get status of a completed agent via sessions_status tool', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const orchestrator = Container.resolve(Tokens.OpenClawStyleOrchestrator) as any;

      // Mock getAgentStatus to return a completed agent
      const getStatusSpy = jest.spyOn(orchestrator, 'getAgentStatus').mockReturnValue({
        agentId: 'agent-completed',
        status: 'completed',
        response: 'Task completed successfully',
        durationMs: 5000,
      });

      const statusResult = await toolRegistry.get('sessions_status');
      const statusTool = statusResult.getValue();

      const executeResult = await statusTool!.execute({
        agentId: 'agent-completed',
      });

      expect(executeResult.isSuccess()).toBe(true);

      const toolResult = executeResult.getValue();
      expect(toolResult.isSuccess()).toBe(true);

      const data = toolResult.getData() as any;
      expect(data.agentId).toBe('agent-completed');
      expect(data.status).toBe('completed');
      expect(data.response).toBe('Task completed successfully');
      expect(data.durationMs).toBe(5000);

      getStatusSpy.mockRestore();
    });

    it('should return not_found status when agent does not exist', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const orchestrator = Container.resolve(Tokens.OpenClawStyleOrchestrator) as any;

      // Mock getAgentStatus to return undefined (agent not found)
      const getStatusSpy = jest.spyOn(orchestrator, 'getAgentStatus').mockReturnValue(undefined);

      const statusResult = await toolRegistry.get('sessions_status');
      const statusTool = statusResult.getValue();

      const executeResult = await statusTool!.execute({
        agentId: 'non-existent-agent',
      });

      // Should NOT fail, but return success with not_found status
      expect(executeResult.isSuccess()).toBe(true);

      const toolResult = executeResult.getValue();
      expect(toolResult.isSuccess()).toBe(true);

      const data = toolResult.getData() as any;
      expect(data.agentId).toBe('non-existent-agent');
      expect(data.status).toBe('not_found');
      expect(data.error).toContain('Agent not found');

      getStatusSpy.mockRestore();
    });

    it('should get status of a failed agent via sessions_status tool', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
      const orchestrator = Container.resolve(Tokens.OpenClawStyleOrchestrator) as any;

      // Mock getAgentStatus to return a failed agent
      const getStatusSpy = jest.spyOn(orchestrator, 'getAgentStatus').mockReturnValue({
        agentId: 'agent-failed',
        status: 'failed',
        error: 'Task execution failed',
      });

      const statusResult = await toolRegistry.get('sessions_status');
      const statusTool = statusResult.getValue();

      const executeResult = await statusTool!.execute({
        agentId: 'agent-failed',
      });

      expect(executeResult.isSuccess()).toBe(true);

      const toolResult = executeResult.getValue();
      expect(toolResult.isSuccess()).toBe(true);

      const data = toolResult.getData() as any;
      expect(data.agentId).toBe('agent-failed');
      expect(data.status).toBe('failed');
      expect(data.error).toBe('Task execution failed');

      getStatusSpy.mockRestore();
    });
  });

  describe('Error Handling', () => {
    it('should return Result.fail for invalid parameters', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);

      const spawnResult = await toolRegistry.get('sessions_spawn');
      const spawnTool = spawnResult.getValue();

      // Missing required 'task' parameter
      const executeResult = await spawnTool!.execute({});

      // Should fail gracefully
      expect(executeResult.isFailure()).toBe(true);
    });

    it('should handle tool execution errors gracefully', async () => {
      const toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);

      const sendResult = await toolRegistry.get('sessions_send');
      const sendTool = sendResult.getValue();

      // Invalid agent ID
      const executeResult = await sendTool!.execute({
        agentId: 'invalid',
        message: 'Test',
      });

      expect(executeResult.isFailure()).toBe(true);
    });
  });
});
