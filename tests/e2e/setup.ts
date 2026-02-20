/**
 * E2E Test Setup - Helpers and fixtures for end-to-end tests
 * 
 * These utilities provide:
 * - Application bootstrap for E2E scenarios
 * - Test plugin and tool fixtures
 * - Clean setup/teardown
 * - Real implementations (no mocks except Copilot SDK)
 */

import { Container, Tokens } from '../../src/composition/Container';
import { bootstrap, shutdown } from '../../src/composition/bootstrap';
import { AppConfig } from '../../src/core/config/AppConfig';
import { ITool } from '../../src/tools/domain/interfaces/ITool';
import { PluginId } from '../../src/plugins/domain/value-objects/PluginId';
import { Result } from '../../src/core/types/Result';
import { ToolResult } from '../../src/tools/domain/value-objects/ToolResult';
import { JSONSchema } from '../../src/tools/domain/types/JSONSchema';
import { MockSDKClient, MockCopilotSession } from '../helpers/MockCopilotSDK';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

/**
 * Test context for E2E tests
 * Contains references to key services and cleanup functions
 */
export interface E2ETestContext {
  /**
   * Temporary directory for test data (auto-cleaned)
   */
  tempDir: string;

  /**
   * Mock Copilot SDK client (for controlling responses)
   */
  mockCopilot: MockSDKClient;

  /**
   * Cleanup function - call in afterEach/afterAll
   */
  cleanup: () => Promise<void>;
}

/**
 * Setup E2E test environment
 * 
 * Creates temporary directories, bootstraps application with real services,
 * and provides cleanup function.
 * 
 * @param config - Optional custom configuration
 * @returns E2E test context
 * 
 * @example
 * ```typescript
 * describe('E2E Test', () => {
 *   let context: E2ETestContext;
 * 
 *   beforeEach(async () => {
 *     context = await setupE2ETest();
 *   });
 * 
 *   afterEach(async () => {
 *     await context.cleanup();
 *   });
 * 
 *   it('should test something', async () => {
 *     // Use real DI container, real services
 *     const registry = Container.resolve<IToolRegistry>(Tokens.IToolRegistry);
 *     // ...
 *   });
 * });
 * ```
 */
export async function setupE2ETest(
  config?: Partial<AppConfig>
): Promise<E2ETestContext> {
  // Create temporary directory for test data
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'openclaw-lite-e2e-'));

  // Create test configuration
  const testConfig: AppConfig = {
    logging: {
      level: 'error', // Reduce noise in tests
    },
    agent: {
      model: {
        defaultModel: 'gpt-5',
        temperature: 0.7,
        maxTokens: 4096,
        availableModels: ['gpt-5', 'claude-sonnet-4.5', 'claude-opus-4'],
      },
    },
    plugins: {
      searchPaths: [path.join(tempDir, 'plugins')],
      autoDiscover: true,
    },
    tracing: {
      enabled: false, // Disable tracing in tests for speed
      serviceName: 'openclaw-lite-e2e-test',
    },
    ...config,
  };

  // Create mock Copilot SDK client
  const mockCopilot = new MockSDKClient();

  // Bootstrap application with real services
  // Note: Copilot SDK is mocked via __mocks__
  await bootstrap(testConfig);

  // Create cleanup function
  const cleanup = async (): Promise<void> => {
    // Shutdown DI container
    shutdown();

    // Clean up temporary directory
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch (error) {
      // Ignore cleanup errors
    }
  };

  return {
    tempDir,
    mockCopilot,
    cleanup,
  };
}

/**
 * Create a test plugin directory with manifest
 * 
 * @param pluginDir - Directory to create plugin in
 * @param manifest - Plugin manifest data
 */
export async function createTestPlugin(
  pluginDir: string,
  manifest: {
    id: string;
    name: string;
    version: string;
    description: string;
    tools?: Array<{
      name: string;
      description: string;
      type: 'native' | 'script';
    }>;
  }
): Promise<void> {
  await fs.mkdir(pluginDir, { recursive: true });

  const skillJson = {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    description: manifest.description,
    tools: manifest.tools || [],
  };

  await fs.writeFile(
    path.join(pluginDir, 'skill.json'),
    JSON.stringify(skillJson, null, 2)
  );
}

/**
 * Create a test configuration file
 * 
 * @param configPath - Path to write config file
 * @param config - Configuration object
 */
export async function createTestConfig(
  configPath: string,
  config: Partial<AppConfig>
): Promise<void> {
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  await fs.writeFile(configPath, JSON.stringify(config, null, 2));
}

/**
 * Test tool: Echo tool
 * Simply returns the input message
 */
export class TestEchoTool implements ITool {
  readonly name = 'test_echo';
  readonly description = 'Echo the input message';
  readonly schema: JSONSchema = {
    type: 'object',
    properties: {
      message: { type: 'string', description: 'Message to echo' },
    },
    required: ['message'],
  };
  readonly pluginId: PluginId;

  constructor(pluginId: string = 'test-plugin') {
    this.pluginId = PluginId.create(pluginId);
  }

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    const { message } = parameters as { message: string };
    return Result.ok(
      ToolResult.success({
        echoed: message,
        timestamp: new Date().toISOString(),
      })
    );
  }
}

/**
 * Test tool: Weather tool
 * Returns fake weather data
 */
export class TestWeatherTool implements ITool {
  readonly name = 'get_weather';
  readonly description = 'Get current weather for a location';
  readonly schema: JSONSchema = {
    type: 'object',
    properties: {
      location: { type: 'string', description: 'City name' },
    },
    required: ['location'],
  };
  readonly pluginId: PluginId;

  // Track calls for testing
  public callHistory: Array<{ location: string }> = [];

  constructor(pluginId: string = 'weather-plugin') {
    this.pluginId = PluginId.create(pluginId);
  }

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    const { location } = parameters as { location: string };

    // Track call
    this.callHistory.push({ location });

    // Return fake weather data
    return Result.ok(
      ToolResult.success({
        location,
        temperature: 22,
        condition: 'sunny',
        humidity: 65,
      })
    );
  }
}

/**
 * Test tool: Calculator tool
 * Performs basic arithmetic
 */
export class TestCalculatorTool implements ITool {
  readonly name = 'calculate';
  readonly description = 'Perform basic arithmetic calculations';
  readonly schema: JSONSchema = {
    type: 'object',
    properties: {
      operation: {
        type: 'string',
        enum: ['add', 'subtract', 'multiply', 'divide'],
        description: 'Operation to perform',
      },
      a: { type: 'number', description: 'First operand' },
      b: { type: 'number', description: 'Second operand' },
    },
    required: ['operation', 'a', 'b'],
  };
  readonly pluginId: PluginId;

  constructor(pluginId: string = 'math-plugin') {
    this.pluginId = PluginId.create(pluginId);
  }

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    const { operation, a, b } = parameters as {
      operation: 'add' | 'subtract' | 'multiply' | 'divide';
      a: number;
      b: number;
    };

    let result: number;
    switch (operation) {
      case 'add':
        result = a + b;
        break;
      case 'subtract':
        result = a - b;
        break;
      case 'multiply':
        result = a * b;
        break;
      case 'divide':
        if (b === 0) {
          return Result.fail(new Error('Division by zero'));
        }
        result = a / b;
        break;
    }

    return Result.ok(
      ToolResult.success({
        operation,
        a,
        b,
        result,
      })
    );
  }
}

/**
 * Test tool: Error tool
 * Always fails (for testing error handling)
 */
export class TestErrorTool implements ITool {
  readonly name = 'test_error';
  readonly description = 'A tool that always fails (for testing)';
  readonly schema: JSONSchema = {
    type: 'object',
    properties: {},
  };
  readonly pluginId: PluginId;

  constructor(pluginId: string = 'test-plugin') {
    this.pluginId = PluginId.create(pluginId);
  }

  async execute(_parameters: unknown): Promise<Result<ToolResult, Error>> {
    return Result.fail(new Error('Test error: This tool always fails'));
  }
}

/**
 * Mock Copilot client response builder
 * Helps create realistic response sequences for testing
 */
export class MockResponseBuilder {
  private responses: Array<{
    content: string;
    toolCalls?: Array<{
      id: string;
      name: string;
      arguments: unknown;
    }>;
    finishReason?: string;
  }> = [];

  /**
   * Add a simple text response
   */
  addTextResponse(content: string): this {
    this.responses.push({
      content,
      finishReason: 'stop',
    });
    return this;
  }

  /**
   * Add a tool call response
   */
  addToolCallResponse(
    toolName: string,
    args: unknown,
    assistantMessage: string = ''
  ): this {
    this.responses.push({
      content: assistantMessage,
      toolCalls: [
        {
          id: `call_${Date.now()}_${Math.random()}`,
          name: toolName,
          arguments: args,
        },
      ],
      finishReason: 'tool_calls',
    });
    return this;
  }

  /**
   * Add a final response after tool calls
   */
  addFinalResponse(content: string): this {
    return this.addTextResponse(content);
  }

  /**
   * Get all responses
   */
  build(): Array<{
    content: string;
    toolCalls?: Array<{
      id: string;
      name: string;
      arguments: unknown;
    }>;
    finishReason?: string;
  }> {
    return [...this.responses];
  }
}
