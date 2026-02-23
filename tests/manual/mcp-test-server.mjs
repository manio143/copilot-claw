/**
 * Minimal MCP server for manual testing.
 * Exposes a "greet" tool that returns a greeting, and a "add" tool for math.
 * 
 * Usage: node tests/manual/mcp-test-server.mjs
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const server = new McpServer({
  name: 'test-server',
  version: '1.0.0',
});

server.tool('greet', 'Greet someone by name', { name: z.string() }, async ({ name }) => {
  return { content: [{ type: 'text', text: `Hello, ${name}! 👋` }] };
});

server.tool('add', 'Add two numbers', { a: z.number(), b: z.number() }, async ({ a, b }) => {
  return { content: [{ type: 'text', text: `${a} + ${b} = ${a + b}` }] };
});

const transport = new StdioServerTransport();
await server.connect(transport);
