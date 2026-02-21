import 'reflect-metadata';
import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap } from '../../../src/composition/bootstrap.js';
import { IAgentSessionManager } from '../../../src/agent/domain/interfaces/IAgentSessionManager.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

/**
 * Supplementary E2E tests for agent session lifecycle.
 * 
 * Note: The main E2E integration tests are in:
 * - AgentSession.test.ts (full conversation flow)
 * - hot-reload.test.ts (hot-reload during operation)
 * - AgentSessionWithTools.test.ts (tool execution)
 */
describe('Agent Session - E2E Supplementary', () => {
  let testDir: string;

  beforeEach(async () => {
    Container.reset();

    // Create test directory
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-e2e-'));

    // Bootstrap application
    await bootstrap({
      logging: { level: 'error' as const },
      agent: {
        model: {
          defaultModel: 'gpt-5',
          temperature: 0.7,
          maxTokens: 4096,
          availableModels: ['gpt-5']
        }
      },
      plugins: {
        searchPaths: [testDir],
        autoDiscover: true
      },
      tracing: {
        enabled: false,
        serviceName: 'test-agent'
      }
    });
  });

  afterEach(async () => {
    const manager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);

    if (manager.isRunning()) {
      await manager.stop();
    }

    Container.reset();

    // Clean up
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  it('should complete full init-start-stop lifecycle', async () => {
    const manager = Container.resolve<IAgentSessionManager>(Tokens.IAgentSessionManager);

    // Initialize
    const initResult = await manager.initialize({
      model: 'gpt-4',
      enableHotReload: false
    });

    expect(initResult.isSuccess()).toBe(true);
    expect(manager.isRunning()).toBe(false);

    // Start
    const startResult = await manager.start();

    expect(startResult.isSuccess()).toBe(true);
    expect(manager.isRunning()).toBe(true);

    // Stop
    const stopResult = await manager.stop();

    expect(stopResult.isSuccess()).toBe(true);
    expect(manager.isRunning()).toBe(false);
  }, 10000);
});
