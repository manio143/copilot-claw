/**
 * Mock tools for testing
 * 
 * These are real, functional tools used in tests.
 * Not just stubs - they have real implementations.
 */

import { ITool } from '../../src/tools/domain/interfaces/ITool';
import { Result } from '../../src/core/types/Result';
import { ToolResult } from '../../src/tools/domain/value-objects/ToolResult';
import { JSONSchema } from '../../src/tools/domain/types/JSONSchema';
import { PluginId } from '../../src/plugins/domain/value-objects/PluginId';

/**
 * Mock Add Tool - Adds two numbers
 * 
 * Simple calculator tool for testing basic invocation.
 */
export class MockAddTool implements ITool {
  readonly name = 'add';
  readonly description = 'Add two numbers together';
  readonly schema: JSONSchema = {
    type: 'object',
    properties: {
      a: { type: 'number', description: 'First number' },
      b: { type: 'number', description: 'Second number' },
    },
    required: ['a', 'b'],
  };
  readonly pluginId: PluginId;

  constructor(pluginId?: PluginId) {
    this.pluginId = pluginId || PluginId.create('test-plugin');
  }

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    const params = parameters as { a: number; b: number };
    const result = params.a + params.b;
    return Result.ok(ToolResult.success({ result }));
  }
}

/**
 * Mock Multiply Tool - Multiplies two numbers
 */
export class MockMultiplyTool implements ITool {
  readonly name = 'multiply';
  readonly description = 'Multiply two numbers';
  readonly schema: JSONSchema = {
    type: 'object',
    properties: {
      a: { type: 'number', description: 'First number' },
      b: { type: 'number', description: 'Second number' },
    },
    required: ['a', 'b'],
  };
  readonly pluginId: PluginId;

  constructor(pluginId?: PluginId) {
    this.pluginId = pluginId || PluginId.create('test-plugin');
  }

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    const params = parameters as { a: number; b: number };
    const result = params.a * params.b;
    return Result.ok(ToolResult.success({ result }));
  }
}

/**
 * Mock Echo Tool - Returns input parameters
 * 
 * Useful for testing parameter passing and complex types.
 */
export class MockEchoTool implements ITool {
  readonly name = 'echo';
  readonly description = 'Echo back the input parameters';
  readonly schema: JSONSchema = {
    type: 'object',
    properties: {},
  };
  readonly pluginId: PluginId;

  constructor(pluginId?: PluginId) {
    this.pluginId = pluginId || PluginId.create('test-plugin');
  }

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    return Result.ok(ToolResult.success(parameters));
  }
}

/**
 * Mock Error Tool - Always fails
 * 
 * Useful for testing error handling.
 */
export class MockErrorTool implements ITool {
  readonly name = 'error_tool';
  readonly description = 'A tool that always fails';
  readonly schema: JSONSchema = {
    type: 'object',
    properties: {},
  };
  readonly pluginId: PluginId;

  constructor(pluginId?: PluginId) {
    this.pluginId = pluginId || PluginId.create('test-plugin');
  }

  async execute(_parameters: unknown): Promise<Result<ToolResult, Error>> {
    return Result.fail(new Error('Tool execution failed'));
  }
}

/**
 * Mock Async Tool - Simulates async operation with delay
 * 
 * Useful for testing concurrent operations and timing.
 */
export class MockAsyncTool implements ITool {
  readonly name = 'async_tool';
  readonly description = 'A tool with async delay';
  readonly schema: JSONSchema = {
    type: 'object',
    properties: {
      delayMs: { type: 'number', description: 'Delay in milliseconds' },
    },
    required: ['delayMs'],
  };
  readonly pluginId: PluginId;

  constructor(pluginId?: PluginId) {
    this.pluginId = pluginId || PluginId.create('test-plugin');
  }

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    const params = parameters as { delayMs: number };
    await new Promise((resolve) => setTimeout(resolve, params.delayMs));
    return Result.ok(ToolResult.success({ completed: true }));
  }
}
