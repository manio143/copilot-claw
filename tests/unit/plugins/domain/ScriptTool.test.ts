import { ScriptTool } from '../../../../src/plugins/domain/ScriptTool.js';
import { PluginId } from '../../../../src/plugins/domain/value-objects/PluginId.js';

describe('ScriptTool approval gating', () => {
  it('should require approval when no approval provider is configured', async () => {
    const tool = new ScriptTool(
      'echo',
      'Echo a message',
      ['echo', 'hello'],
      { type: 'object', properties: {} },
      PluginId.create('test-plugin')
    );

    const result = await tool.execute({});

    expect(result.isSuccess()).toBe(true);
    const toolResult = result.getValue();
    expect(toolResult.isSuccess()).toBe(true);

    const data = toolResult.getData() as { approvalRequired?: boolean; exitCode?: number };
    expect(data.approvalRequired).toBe(true);
    expect(data.exitCode).toBe(126);
  });
});
