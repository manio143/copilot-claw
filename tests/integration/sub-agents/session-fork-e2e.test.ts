/**
 * End-to-end integration test for session forking (both modes).
 *
 * Validates the full flow:
 *   1. SubAgentManager.spawn() with cloneFromSessionId → exact fork
 *   2. SubAgentManager.spawn() without it → summary/regular fork
 *   3. Completion events (assistant.message → session.idle) → parent notification
 *
 * Manually wires components with a mock CopilotClient to test real behavior
 * without hitting the SDK boundary.
 */

import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';
import { SubAgentManager } from '../../../src/agent/sub-agents/SubAgentManager.js';
import { SmartCompactionSession } from '../../../src/agent/context/SmartCompactionSession.js';
import { ForkableSession } from '../../../src/agent/sub-agents/ForkableSession.js';
import { ModelSelector } from '../../../src/agent/model-selection/ModelSelector.js';
import { MessageBroker } from '../../../src/communication/infrastructure/MessageBroker.js';
import { AgentStateManager } from '../../../src/communication/infrastructure/AgentStateManager.js';
import { ICopilotClient, SessionConfig, CopilotError } from '../../../src/agent/domain/interfaces/ICopilotClient.js';
import { Result } from '../../../src/core/types/Result.js';
import { ConsoleLogger, LogLevel } from '../../../src/core/infrastructure/ConsoleLogger.js';
import { InMemoryEventBus } from '../../../src/core/infrastructure/InMemoryEventBus.js';
import type { Message } from '../../../src/communication/domain/Message.js';

// Simulated session state directory
let tempStateDir: string;

const logger = new ConsoleLogger(LogLevel.WARN);

/**
 * Mock CopilotClient that simulates session lifecycle + auto-completion.
 */
function createMockClient(eventBus: InMemoryEventBus) {
  const sessions = new Map<string, { config: SessionConfig; messages: Array<{role: string; content: string}> }>();
  let nextId = 1;

  const client: ICopilotClient = {
    async createSession(config: SessionConfig): Promise<Result<string, CopilotError>> {
      const id = `session-${nextId++}`;
      sessions.set(id, { config, messages: [] });
      return Result.ok(id);
    },

    async sendMessage(sessionId: string, message: any): Promise<Result<any, CopilotError>> {
      const session = sessions.get(sessionId);
      if (!session) {
        return Result.fail(new CopilotError('SESSION_NOT_FOUND', `Session not found: ${sessionId}`));
      }

      // Store the user message
      session.messages.push({ role: 'user', content: message.content || '' });

      // Check if this is an extraction request (contains "Extract structured information")
      let responseContent: string;
      if (message.content && message.content.includes('Extract structured information')) {
        // Return structured extraction JSON
        responseContent = JSON.stringify({
          decisions: [],
          constraints: [],
          assumptions: [],
          tasks: { open: [], completed: [] },
          technical: {},
          facts: [],
        });
      } else {
        responseContent = `Result for ${sessionId}: Done with "${message.content?.substring(0, 60)}"`;
      }

      // Store the assistant response
      session.messages.push({ role: 'assistant', content: responseContent });

      // Simulate async SDK events
      setTimeout(async () => {
        await eventBus.publish({
          eventName: 'assistant.message',
          occurredAt: new Date(),
          payload: { sessionId, content: responseContent },
        });
        setTimeout(async () => {
          await eventBus.publish({
            eventName: 'session.idle',
            occurredAt: new Date(),
            payload: { sessionId },
          });
        }, 30);
      }, 30);

      return Result.ok({
        content: responseContent,
        toolCalls: [],
        finishReason: 'stop',
      });
    },

    async closeSession(sessionId: string): Promise<Result<void, CopilotError>> {
      sessions.delete(sessionId);
      return Result.ok(undefined);
    },

    async getMessages(sessionId: string): Promise<Result<any[], CopilotError>> {
      const session = sessions.get(sessionId);
      if (!session) {
        return Result.fail(new CopilotError('SESSION_NOT_FOUND', `Session not found: ${sessionId}`));
      }
      return Result.ok(session.messages);
    },

    async cloneSession(
      sourceSessionId: string,
      config: SessionConfig
    ): Promise<Result<string, CopilotError>> {
      const sourceDir = path.join(tempStateDir, sourceSessionId);
      if (!fs.existsSync(sourceDir)) {
        return Result.fail(new CopilotError(
          'SESSION_NOT_FOUND',
          `Source session state not found: ${sourceSessionId}`
        ));
      }

      const newId = `clone-${nextId++}`;
      const destDir = path.join(tempStateDir, newId);

      // Copy directory
      fs.mkdirSync(destDir, { recursive: true });
      for (const file of fs.readdirSync(sourceDir)) {
        fs.copyFileSync(path.join(sourceDir, file), path.join(destDir, file));
      }

      // Update workspace.yaml with new ID
      const wsFile = path.join(destDir, 'workspace.yaml');
      if (fs.existsSync(wsFile)) {
        let yaml = fs.readFileSync(wsFile, 'utf-8');
        yaml = yaml.replace(sourceSessionId, newId);
        fs.writeFileSync(wsFile, yaml, 'utf-8');
      }

      sessions.set(newId, { config, messages: [] });
      return Result.ok(newId);
    },
  };

  return { client, sessions };
}

// Minimal no-op tracer
const noopSpan = {
  setAttribute: jest.fn(),
  addEvent: jest.fn(),
  setStatus: jest.fn(),
  end: jest.fn(),
};
const noopTracer = {
  span: async (_name: string, fn: any) => fn(noopSpan),
  startSpan: () => noopSpan,
};

// Minimal WorkspaceInstructionLoader mock
const mockWorkspaceInstructionLoader = {
  loadInstructions: async () => 'Workspace instructions',
};

describe('Session Fork End-to-End', () => {
  let eventBus: InMemoryEventBus;
  let client: ICopilotClient;
  let contextManager: SmartCompactionSession;
  let subAgentManager: SubAgentManager;
  let messageBroker: MessageBroker;
  let agentStateManager: AgentStateManager;

  beforeEach(() => {
    tempStateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fork-e2e-'));

    eventBus = new InMemoryEventBus(logger);
    const mock = createMockClient(eventBus);
    client = mock.client;

    // Wire SmartCompactionSession with mock client
    contextManager = new SmartCompactionSession(
      client,
      noopTracer as any,
      eventBus,
    );

    // Wire communication layer
    messageBroker = new MessageBroker(logger, { queueSize: 100, deliveryTimeout: 5000, retryAttempts: 3 });
    agentStateManager = new AgentStateManager(logger);

    // Wire SubAgentManager
    const modelSelector = new ModelSelector();
    subAgentManager = new SubAgentManager(
      client,
      noopTracer as any,
      eventBus,
      modelSelector,
      contextManager,
      mockWorkspaceInstructionLoader as any,
      '/workspace',
      ['SOUL.md'],
      [],
      [],
      undefined,
      messageBroker,
      agentStateManager,
    );
  });

  afterEach(() => {
    fs.rmSync(tempStateDir, { recursive: true, force: true });
  });

  describe('Regular Spawn (no clone)', () => {
    it('should create a new session and run task', async () => {
      const result = await subAgentManager.spawn(
        { task: 'What is 2+2?' },
        'main'
      );

      expect(result.status).toBe('running');
      expect(result.sessionId).toMatch(/^session-/);
      expect(result.agentId).toBeDefined();

      await subAgentManager.waitForCompletion(result.agentId, 2000);
    });

    it('should complete and capture response via events', async () => {
      const result = await subAgentManager.spawn(
        { task: 'Calculate something' },
        'main'
      );

      const agent = await subAgentManager.waitForCompletion(result.agentId, 2000);

      expect(agent).toBeDefined();
      expect(agent!.status).toBe('completed');
      expect(agent!.response).toContain('Calculate something');
    });
  });

  describe('Exact Fork (cloneFromSessionId)', () => {
    it('should clone session state directory', async () => {
      // Create fake parent session state
      const parentId = 'parent-session-abc';
      const parentDir = path.join(tempStateDir, parentId);
      fs.mkdirSync(parentDir);
      fs.writeFileSync(
        path.join(parentDir, 'workspace.yaml'),
        `id: ${parentId}\nworkspace: /tmp/test\n`
      );
      fs.writeFileSync(
        path.join(parentDir, 'events.jsonl'),
        [
          `{"type":"session.start","sessionId":"${parentId}"}`,
          '{"type":"user.message","content":"explain quantum computing"}',
          '{"type":"assistant.message","content":"Quantum computing uses qubits..."}',
        ].join('\n') + '\n'
      );

      const result = await subAgentManager.spawn(
        { task: 'Continue the discussion about quantum computing', cloneFromSessionId: parentId },
        'main'
      );

      expect(result.status).toBe('running');
      expect(result.sessionId).toMatch(/^clone-/);

      // Verify clone directory was created
      const cloneDirs = fs.readdirSync(tempStateDir).filter(d => d.startsWith('clone-'));
      expect(cloneDirs.length).toBe(1);

      // Verify workspace.yaml was updated
      const cloneDir = path.join(tempStateDir, cloneDirs[0]);
      const clonedYaml = fs.readFileSync(path.join(cloneDir, 'workspace.yaml'), 'utf-8');
      expect(clonedYaml).toContain(cloneDirs[0]);
      expect(clonedYaml).not.toContain(parentId);

      // Verify events.jsonl preserved (conversation history intact)
      const clonedEvents = fs.readFileSync(path.join(cloneDir, 'events.jsonl'), 'utf-8');
      expect(clonedEvents).toContain('quantum computing');
      expect(clonedEvents).toContain('user.message');

      await subAgentManager.waitForCompletion(result.agentId, 2000);
    });

    it('should fail gracefully if source session state missing', async () => {
      await expect(
        subAgentManager.spawn(
          { task: 'Clone missing', cloneFromSessionId: 'nonexistent-session' },
          'main'
        )
      ).rejects.toThrow('Failed to create session');
    });
  });

  describe('Completion Notification via MessageBroker', () => {
    it('should notify parent when sub-agent completes', async () => {
      const receivedMessages: Message[] = [];
      messageBroker.subscribe('main', (msg: Message) => {
        receivedMessages.push(msg);
      });

      const result = await subAgentManager.spawn(
        { task: 'Quick analysis' },
        'main'
      );

      // Wait for: sendMessage → assistant.message → session.idle → broker notify
      await subAgentManager.waitForCompletion(result.agentId, 2000);

      // Sub-agent should have sent completion to parent
      expect(receivedMessages.length).toBeGreaterThanOrEqual(1);
      const completion = receivedMessages.find(m =>
        m.content?.includes('Result for') || m.type === 'completion'
      );
      expect(completion).toBeDefined();
    });

    it('should notify parent when exact-forked agent completes', async () => {
      const receivedMessages: Message[] = [];
      messageBroker.subscribe('main', (msg: Message) => {
        receivedMessages.push(msg);
      });

      // Set up parent session state
      const parentId = 'notify-parent';
      const parentDir = path.join(tempStateDir, parentId);
      fs.mkdirSync(parentDir);
      fs.writeFileSync(path.join(parentDir, 'workspace.yaml'), `id: ${parentId}\n`);
      fs.writeFileSync(path.join(parentDir, 'events.jsonl'), '');

      const result = await subAgentManager.spawn(
        { task: 'Cloned task', cloneFromSessionId: parentId },
        'main'
      );

      await subAgentManager.waitForCompletion(result.agentId, 2000);

      expect(receivedMessages.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Both Modes Side by Side', () => {
    it('should produce different session ID patterns', async () => {
      // Regular spawn
      const regular = await subAgentManager.spawn(
        { task: 'Regular task' },
        'main'
      );

      // Exact fork
      const parentId = 'side-by-side-parent';
      const parentDir = path.join(tempStateDir, parentId);
      fs.mkdirSync(parentDir);
      fs.writeFileSync(path.join(parentDir, 'workspace.yaml'), `id: ${parentId}\n`);
      fs.writeFileSync(path.join(parentDir, 'events.jsonl'), '');

      const exact = await subAgentManager.spawn(
        { task: 'Exact fork task', cloneFromSessionId: parentId },
        'main'
      );

      expect(regular.sessionId).toMatch(/^session-/);
      expect(exact.sessionId).toMatch(/^clone-/);
      expect(regular.agentId).not.toBe(exact.agentId);

      // Both complete successfully
      const regularAgent = await subAgentManager.waitForCompletion(regular.agentId, 2000);
      const exactAgent = await subAgentManager.waitForCompletion(exact.agentId, 2000);

      expect(regularAgent?.status).toBe('completed');
      expect(exactAgent?.status).toBe('completed');
    });
  });

  describe('ForkableSession integration', () => {
    it('should fork with exact mode through ForkableSession', async () => {
      const forkable = new ForkableSession(
        subAgentManager,
        new ModelSelector(),
        noopTracer as any,
        client,
        logger
      );

      // Set up parent session state
      const parentSdkId = 'forkable-parent';
      const parentDir = path.join(tempStateDir, parentSdkId);
      fs.mkdirSync(parentDir);
      fs.writeFileSync(path.join(parentDir, 'workspace.yaml'), `id: ${parentSdkId}\n`);
      fs.writeFileSync(
        path.join(parentDir, 'events.jsonl'),
        '{"type":"user.message","content":"context"}\n'
      );

      const result = await forkable.fork({
        task: 'Analyze the context',
        parentSessionId: 'main',
        contextMode: 'exact',
        sourceSessionId: parentSdkId,
      });

      expect(result.success).toBe(true);
      expect(result.contextMode).toBe('exact');
      expect(result.forkId).toBeDefined();

      await subAgentManager.waitForCompletion(result.forkId, 2000);
    });

    it('should fork with summary mode through ForkableSession', async () => {
      const forkable = new ForkableSession(
        subAgentManager,
        new ModelSelector(),
        noopTracer as any,
        client,
        logger
      );

      const result = await forkable.fork({
        task: 'Summarize findings',
        parentSessionId: 'main',
        contextMode: 'summary',
      });

      expect(result.success).toBe(true);
      expect(result.contextMode).toBe('summary');
      expect(result.forkId).toBeDefined();

      await subAgentManager.waitForCompletion(result.forkId, 2000);
    });

    it('should fail exact fork without sourceSessionId', async () => {
      const forkable = new ForkableSession(
        subAgentManager,
        new ModelSelector(),
        noopTracer as any,
        client,
        logger
      );

      await expect(
        forkable.fork({
          task: 'No source',
          parentSessionId: 'main',
          contextMode: 'exact',
          // sourceSessionId intentionally missing
        })
      ).rejects.toThrow('sourceSessionId is required');
    });
  });
});
