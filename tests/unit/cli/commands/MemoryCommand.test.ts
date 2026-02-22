/**
 * Tests for MemoryCommand CLI
 */

import { MemoryCommand } from '../../../../src/cli/commands/MemoryCommand.js';

describe('MemoryCommand', () => {
  it('should have correct name and description', () => {
    const cmd = new MemoryCommand(
      jest.fn(), jest.fn(), jest.fn()
    );
    expect(cmd.name).toBe('memory');
    expect(cmd.description).toBeTruthy();
  });

  it('should configure subcommands', () => {
    const cmd = new MemoryCommand(
      jest.fn(), jest.fn(), jest.fn()
    );
    const { Command } = require('commander');
    const program = new Command('memory');
    const configured = cmd.configure(program);

    // Check subcommands were registered
    const subcommands = configured.commands.map((c: any) => c.name());
    expect(subcommands).toContain('reindex');
    expect(subcommands).toContain('search');
    expect(subcommands).toContain('stats');
    expect(subcommands).toContain('recent');
  });

  it('should execute returns ok', async () => {
    const cmd = new MemoryCommand(
      jest.fn(), jest.fn(), jest.fn()
    );
    const result = await cmd.execute({});
    expect(result.isSuccess()).toBe(true);
  });
});
