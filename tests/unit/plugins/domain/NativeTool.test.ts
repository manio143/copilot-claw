import { NativeTool } from '../../../../src/plugins/domain/NativeTool.js';
import { PluginId } from '../../../../src/plugins/domain/value-objects/PluginId.js';
import { IUserApprovalProvider } from '../../../../src/tools/builtin/IUserApprovalProvider.js';

describe('NativeTool approval gating', () => {
  it('should deny execution when approval is rejected', async () => {
    const approvalProvider: IUserApprovalProvider = {
      requestApproval: jest.fn().mockResolvedValue(false),
    };

    const tool = new NativeTool(
      'calc',
      'Calculate',
      'missing.js',
      'default',
      { type: 'object', properties: {} },
      PluginId.create('test-plugin'),
      '/tmp/plugin-root',
      approvalProvider
    );

    const result = await tool.execute({ expression: '2+2' });

    expect(result.isSuccess()).toBe(true);
    const toolResult = result.getValue();
    expect(toolResult.isSuccess()).toBe(true);

    const data = toolResult.getData() as { denied?: boolean; exitCode?: number };
    expect(data.denied).toBe(true);
    expect(data.exitCode).toBe(126);
    expect(approvalProvider.requestApproval).toHaveBeenCalled();
  });
});
