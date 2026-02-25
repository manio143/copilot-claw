import { WebApprovalProvider } from '../../../src/web/WebApprovalProvider.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';

class MockLogger implements ILogger {
  debug = jest.fn();
  info = jest.fn();
  warn = jest.fn();
  error = jest.fn();
}

describe('WebApprovalProvider', () => {
  let logger: MockLogger;

  beforeEach(() => {
    jest.useFakeTimers();
    logger = new MockLogger();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('broadcasts approval request and resolves on response', async () => {
    const provider = new WebApprovalProvider(logger, 60000);
    const messages: Array<{ id: string; kind: string }> = [];

    provider.onApprovalRequest((message) => {
      if (message.type === 'approval_request') {
        messages.push({ id: message.id, kind: message.kind });
      }
    });

    const approvalPromise = provider.requestApproval({
      command: 'rm -rf /tmp',
      args: ['-rf', '/tmp'],
      reason: 'dangerous',
      kind: 'exec',
    });

    expect(messages).toHaveLength(1);
    expect(messages[0].kind).toBe('exec');

    const handled = provider.handleApprovalResponse(messages[0].id, true);
    expect(handled).toBe(true);

    await expect(approvalPromise).resolves.toBe(true);
  });

  it('auto-denies approvals after timeout', async () => {
    const provider = new WebApprovalProvider(logger, 60000);

    const approvalPromise = provider.requestApproval({
      command: 'curl https://example.com',
      args: ['https://example.com'],
      reason: 'external url',
      kind: 'url',
    });

    jest.advanceTimersByTime(60000);

    await expect(approvalPromise).resolves.toBe(false);
  });
});
