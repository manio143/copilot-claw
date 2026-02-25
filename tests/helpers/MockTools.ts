/**
 * Mock tool implementations for testing
 */

import { Result } from '../../src/core/types/Result.js';
import { ITool } from '../../src/tools/domain/interfaces/ITool.js';
import { ToolResult } from '../../src/tools/domain/value-objects/ToolResult.js';

export class MockTool implements ITool {
  readonly name: string;
  readonly description: string;
  readonly schema: any;

  constructor(name = 'mock_tool', description = 'Mock tool', schema: any = {}) {
    this.name = name;
    this.description = description;
    this.schema = schema;
  }

  async execute(): Promise<Result<ToolResult, Error>> {
    return Result.ok(ToolResult.success({ result: 'ok' }));
  }
}

export class MockToolWithArgs implements ITool {
  readonly name: string;
  readonly description: string;
  readonly schema: any;

  constructor(name = 'mock_tool_args', description = 'Mock tool with args', schema: any = {}) {
    this.name = name;
    this.description = description;
    this.schema = schema;
  }

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    return Result.ok(ToolResult.success({ result: 'ok', parameters }));
  }
}

export class MockFailingTool implements ITool {
  readonly name: string;
  readonly description: string;
  readonly schema: any;

  constructor(name = 'mock_tool_fail', description = 'Mock tool fail', schema: any = {}) {
    this.name = name;
    this.description = description;
    this.schema = schema;
  }

  async execute(): Promise<Result<ToolResult, Error>> {
    return Result.fail(new Error('Mock failure'));
  }
}

export class MockAddTool implements ITool {
  readonly name = 'add';
  readonly description = 'Add two numbers together';
  readonly schema: any = {
    type: 'object',
    properties: {
      a: { type: 'number' },
      b: { type: 'number' },
    },
    required: ['a', 'b'],
  };

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    const { a, b } = parameters as { a: number; b: number };
    return Result.ok(ToolResult.success({ result: a + b }));
  }
}

export class MockMultiplyTool implements ITool {
  readonly name = 'multiply';
  readonly description = 'Multiply two numbers together';
  readonly schema: any = {
    type: 'object',
    properties: {
      a: { type: 'number' },
      b: { type: 'number' },
    },
    required: ['a', 'b'],
  };

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    const { a, b } = parameters as { a: number; b: number };
    return Result.ok(ToolResult.success({ result: a * b }));
  }
}

export class MockEchoTool implements ITool {
  readonly name = 'echo';
  readonly description = 'Echo input parameters';
  readonly schema: any = {
    type: 'object',
    properties: {},
  };

  async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
    return Result.ok(ToolResult.success(parameters ?? {}));
  }
}

export class MockErrorTool implements ITool {
  readonly name: string;
  readonly description: string;
  readonly schema: any;

  constructor(name = 'error_tool', description = 'Mock tool error', schema: any = {}) {
    this.name = name;
    this.description = description;
    this.schema = schema;
  }

  async execute(): Promise<Result<ToolResult, Error>> {
    return Result.fail(new Error('Tool execution failed'));
  }
}
