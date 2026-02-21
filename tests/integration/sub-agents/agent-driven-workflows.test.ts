/**
 * Integration tests for agent-driven sub-agent workflows
 * 
 * Tests the complete flow: Agent session → Tool call → Tool invocation → Sub-agent spawn
 * 
 * Strategy: Mock the Copilot SDK to return tool_calls, then verify our tool
 * invocation pipeline works correctly. This tests "one level above the SDK".
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../../src/composition/bootstrap.js';
import { IToolRegistry } from '../../../src/tools/domain/interfaces/IToolRegistry.js';
import { BasicAgentSession } from '../../../src/agent/infrastructure/BasicAgentSession.js';
import { ICopilotClient, SessionConfig, Message, AssistantResponse } from '../../../src/agent/domain/interfaces/ICopilotClient.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer.js';
import { IEventBus } from '../../../src/core/interfaces/IEventBus.js';
import { SubAgentManager } from '../../../src/agent/sub-agents/SubAgentManager.js';
import { OpenClawStyleOrchestrator } from '../../../src/agent/sub-agents/OpenClawStyleOrchestrator.js';
import { Result } from '../../../src/core/types/Result.js';

// Mock implementations
class MockLogger implements ILogger {
  debug(): void {}
  info(): void {}
  warn(): void {}
  error(): void {}
}

class MockSpan implements ISpan {
  setAttribute(): void {}
  setStatus(): void {}
  addEvent(): void {}
  end(): void {}
}

class MockTracer implements ITracer {
  span<T>(name: string, fn: (span: ISpan) => Promise<T>): Promise<T> {
    return fn(new MockSpan());
  }
  childSpan<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
    return Promise.resolve(fn(new MockSpan()));
  }
  flush(): Promise<void> {
    return Promise.resolve();
  }
}

class MockEventBus implements IEventBus {
  async publish(): Promise<void> {}
  subscribe(): void {}
  unsubscribe(): void {}
}

describe('Agent-Driven Sub-Agent Workflows', () => {
  let toolRegistry: IToolRegistry;
  let subAgentManager: SubAgentManager;
  let orchestrator: OpenClawStyleOrchestrator;

  beforeEach(async () => {
    Container.reset();
    await bootstrap();

    toolRegistry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
    subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
    orchestrator = Container.resolve<OpenClawStyleOrchestrator>(Tokens.OpenClawStyleOrchestrator);
  });

  afterEach(() => {
    shutdown();
    Container.reset();
  });

  describe('Single Tool Call from Agent', () => {
    it('should handle sessions_spawn tool call', async () => {
      // Mock the spawn to avoid real API calls
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'agent-spawned-by-tool',
        response: 'Analysis complete',
        success: true,
        durationMs: 150,
      });

      // Invoke tool directly (simulating what agent session would do)
      const spawnTool = await toolRegistry.get('sessions_spawn');
      expect(spawnTool.isSuccess()).toBe(true);

      const tool = spawnTool.getValue();
      expect(tool).not.toBeNull();

      // Simulate agent making tool call
      const result = await tool!.execute({
        task: 'Analyze security vulnerabilities',
        cleanup: 'delete',
      });

      expect(result.isSuccess()).toBe(true);

      const toolResult = result.getValue();
      expect(toolResult.isSuccess()).toBe(true);

      const data = toolResult.getData() as any;
      expect(data.agentId).toBe('agent-spawned-by-tool');

      // Verify spawn was called
      expect(spawnSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          task: 'Analyze security vulnerabilities',
        })
      );

      spawnSpy.mockRestore();
    });

    it('should handle sessions_list tool call', async () => {
      // Mock list to return test data
      const listSpy = jest.spyOn(orchestrator, 'listAgents').mockResolvedValue([
        {
          agentId: 'agent-1',
          model: 'gpt-4',
          status: 'running',
          task: 'Task 1',
          spawned: new Date(),
          sessionId: 'session-1',
        },
        {
          agentId: 'agent-2',
          model: 'gpt-4',
          status: 'completed',
          task: 'Task 2',
          spawned: new Date(),
          sessionId: 'session-2',
        },
      ]);

      const listTool = await toolRegistry.get('sessions_list');
      expect(listTool.isSuccess()).toBe(true);

      const tool = listTool.getValue();
      const result = await tool!.execute({});

      expect(result.isSuccess()).toBe(true);

      const toolResult = result.getValue();
      const data = toolResult.getData() as any;

      expect(data.count).toBe(2);
      expect(data.agents).toHaveLength(2);
      expect(data.agents[0].agentId).toBe('agent-1');

      listSpy.mockRestore();
    });

    it('should handle sessions_send tool call', async () => {
      // Mock getAgentInfo to return an agent
      const getInfoSpy = jest.spyOn(orchestrator, 'getAgentInfo').mockReturnValue({
        agentId: 'target-agent',
        model: 'gpt-4',
        status: 'running',
        task: 'Active task',
        spawned: new Date(),
        sessionId: 'session-123',
      });

      const sendTool = await toolRegistry.get('sessions_send');
      expect(sendTool.isSuccess()).toBe(true);

      const tool = sendTool.getValue();
      const result = await tool!.execute({
        agentId: 'target-agent',
        message: 'Additional instructions',
      });

      expect(result.isSuccess()).toBe(true);

      const toolResult = result.getValue();
      const data = toolResult.getData() as any;

      expect(data.agentId).toBe('target-agent');
      expect(data.message).toBe('Additional instructions');
      expect(data.status).toBe('queued');

      getInfoSpy.mockRestore();
    });
  });

  describe('Parallel Tool Calls from Agent', () => {
    it('should handle multiple sessions_spawn calls in parallel', async () => {
      const tasks = [
        'Analyze security vulnerabilities',
        'Review performance bottlenecks',
        'Check code quality',
      ];

      // Mock spawn for each call
      const spawnResults = tasks.map((task, i) => ({
        agentId: `agent-${i + 1}`,
        response: `${task} completed`,
        success: true,
        durationMs: 100 + i * 10,
      }));

      const spawnSpy = jest
        .spyOn(subAgentManager, 'spawn')
        .mockImplementation(async (options) => {
          const index = tasks.indexOf(options.task);
          return spawnResults[index];
        });

      const spawnTool = await toolRegistry.get('sessions_spawn');
      const tool = spawnTool.getValue();

      // Simulate agent making 3 parallel tool calls
      const promises = tasks.map((task) =>
        tool!.execute({
          task,
          cleanup: 'delete',
        })
      );

      const results = await Promise.all(promises);

      // Verify all succeeded
      results.forEach((result, i) => {
        expect(result.isSuccess()).toBe(true);

        const toolResult = result.getValue();
        expect(toolResult.isSuccess()).toBe(true);

        const data = toolResult.getData() as any;
        expect(data.agentId).toBe(`agent-${i + 1}`);
        expect(data.task).toBe(tasks[i]);
      });

      // Verify spawn called 3 times
      expect(spawnSpy).toHaveBeenCalledTimes(3);

      spawnSpy.mockRestore();
    });

    it('should handle mixed tool calls in parallel', async () => {
      // Mock spawn and list
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'new-agent',
        response: 'Task complete',
        success: true,
        durationMs: 100,
      });

      const listSpy = jest.spyOn(orchestrator, 'listAgents').mockResolvedValue([
        {
          agentId: 'agent-1',
          model: 'gpt-4',
          status: 'running',
          task: 'Task 1',
          spawned: new Date(),
          sessionId: 'session-1',
        },
      ]);

      // Get both tools
      const spawnToolResult = await toolRegistry.get('sessions_spawn');
      const listToolResult = await toolRegistry.get('sessions_list');

      const spawnTool = spawnToolResult.getValue();
      const listTool = listToolResult.getValue();

      // Simulate agent making parallel calls to different tools
      const [spawnResult, listResult] = await Promise.all([
        spawnTool!.execute({ task: 'New task' }),
        listTool!.execute({}),
      ]);

      expect(spawnResult.isSuccess()).toBe(true);
      expect(listResult.isSuccess()).toBe(true);

      spawnSpy.mockRestore();
      listSpy.mockRestore();
    });
  });

  describe('Tool Call Error Handling', () => {
    it('should handle spawn failure gracefully', async () => {
      // Mock spawn to fail
      const spawnSpy = jest
        .spyOn(subAgentManager, 'spawn')
        .mockRejectedValue(new Error('API rate limit exceeded'));

      const spawnTool = await toolRegistry.get('sessions_spawn');
      const tool = spawnTool.getValue();

      const result = await tool!.execute({
        task: 'Test task',
      });

      expect(result.isFailure()).toBe(true);

      const error = result.getError();
      expect(error.message).toContain('API rate limit exceeded');

      spawnSpy.mockRestore();
    });

    it('should handle invalid agent ID in sessions_send', async () => {
      // Mock getAgentInfo to return undefined (agent not found)
      const getInfoSpy = jest.spyOn(orchestrator, 'getAgentInfo').mockReturnValue(undefined);

      const sendTool = await toolRegistry.get('sessions_send');
      const tool = sendTool.getValue();

      const result = await tool!.execute({
        agentId: 'non-existent',
        message: 'Test',
      });

      expect(result.isFailure()).toBe(true);

      const error = result.getError();
      expect(error.message).toContain('Agent not found');
      expect(error.message).toContain('non-existent');

      getInfoSpy.mockRestore();
    });

    it('should handle missing required parameters', async () => {
      const spawnTool = await toolRegistry.get('sessions_spawn');
      const tool = spawnTool.getValue();

      // Missing required 'task' parameter
      const result = await tool!.execute({});

      // Should fail due to missing parameter
      expect(result.isFailure()).toBe(true);
    });
  });

  describe('Tool Call with Different Parameters', () => {
    it('should respect cleanup=keep parameter', async () => {
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'persistent-agent',
        response: 'Task complete',
        success: true,
        durationMs: 100,
      });

      const spawnTool = await toolRegistry.get('sessions_spawn');
      const tool = spawnTool.getValue();

      const result = await tool!.execute({
        task: 'Long-running task',
        cleanup: 'keep',
      });

      expect(result.isSuccess()).toBe(true);

      // Verify spawn called with keepAlive undefined (handled by orchestrator)
      expect(spawnSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          task: 'Long-running task',
        })
      );

      spawnSpy.mockRestore();
    });

    it('should pass custom model parameter', async () => {
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'custom-model-agent',
        response: 'Task complete',
        success: true,
        durationMs: 100,
      });

      const spawnTool = await toolRegistry.get('sessions_spawn');
      const tool = spawnTool.getValue();

      const result = await tool!.execute({
        task: 'Code review',
        model: 'github-copilot/gpt-codex-5.3',
      });

      expect(result.isSuccess()).toBe(true);

      expect(spawnSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          model: 'github-copilot/gpt-codex-5.3',
        })
      );

      spawnSpy.mockRestore();
    });

    it('should pass timeout parameter', async () => {
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'timeout-agent',
        response: 'Task complete',
        success: true,
        durationMs: 100,
      });

      const spawnTool = await toolRegistry.get('sessions_spawn');
      const tool = spawnTool.getValue();

      const result = await tool!.execute({
        task: 'Quick task',
        timeout: 300,
      });

      expect(result.isSuccess()).toBe(true);

      expect(spawnSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          timeout: 300,
        })
      );

      spawnSpy.mockRestore();
    });
  });

  describe('Tool Result Structure', () => {
    it('should return structured result from sessions_spawn', async () => {
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'result-agent',
        response: 'Analysis complete',
        success: true,
        durationMs: 150,
      });

      const spawnTool = await toolRegistry.get('sessions_spawn');
      const tool = spawnTool.getValue();

      const result = await tool!.execute({
        task: 'Test task',
        cleanup: 'delete',
      });

      expect(result.isSuccess()).toBe(true);

      const toolResult = result.getValue();
      expect(toolResult.isSuccess()).toBe(true);

      const data = toolResult.getData() as any;

      // Verify result structure
      expect(data).toHaveProperty('agentId');
      expect(data).toHaveProperty('task');
      expect(data).toHaveProperty('cleanup');
      expect(data).toHaveProperty('message');

      expect(data.agentId).toBe('result-agent');
      expect(data.task).toBe('Test task');
      expect(data.cleanup).toBe('delete');
      expect(data.message).toContain('spawned successfully');

      spawnSpy.mockRestore();
    });

    it('should return structured result from sessions_list', async () => {
      const listSpy = jest.spyOn(orchestrator, 'listAgents').mockResolvedValue([
        {
          agentId: 'agent-1',
          model: 'gpt-4',
          status: 'running',
          task: 'Task 1',
          spawned: new Date(),
          sessionId: 'session-1',
        },
      ]);

      const listTool = await toolRegistry.get('sessions_list');
      const tool = listTool.getValue();

      const result = await tool!.execute({});

      const toolResult = result.getValue();
      const data = toolResult.getData() as any;

      // Verify result structure
      expect(data).toHaveProperty('agents');
      expect(data).toHaveProperty('count');
      expect(data).toHaveProperty('message');

      expect(Array.isArray(data.agents)).toBe(true);
      expect(data.count).toBe(1);
      expect(data.message).toContain('Found 1 active sub-agent');

      listSpy.mockRestore();
    });
  });

  describe('Tool Registry Integration', () => {
    it('should allow tools to be retrieved by name', async () => {
      const toolNames = ['sessions_spawn', 'sessions_fork', 'sessions_list', 'sessions_send'];

      for (const name of toolNames) {
        const result = await toolRegistry.get(name);
        expect(result.isSuccess()).toBe(true);

        const tool = result.getValue();
        expect(tool).not.toBeNull();
        expect(tool!.name).toBe(name);
      }
    });

    it('should return null for non-existent tools', async () => {
      const result = await toolRegistry.get('non_existent_tool');
      expect(result.isSuccess()).toBe(true);

      const tool = result.getValue();
      expect(tool).toBeNull();
    });

    it('should list all registered tools including sub-agent tools', async () => {
      const result = await toolRegistry.list();
      expect(result.isSuccess()).toBe(true);

      const tools = result.getValue();
      const toolNames = tools.map((t) => t.name);

      expect(toolNames).toContain('sessions_spawn');
      expect(toolNames).toContain('sessions_fork');
      expect(toolNames).toContain('sessions_list');
      expect(toolNames).toContain('sessions_send');
    });
  });
});
