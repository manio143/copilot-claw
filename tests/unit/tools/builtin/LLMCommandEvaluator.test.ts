import { LLMCommandEvaluator } from '../../../../src/tools/builtin/LLMCommandEvaluator.js';
import { CommandContext } from '../../../../src/tools/builtin/CommandSafetyGuard.js';
import { SDKPermissionRequest } from '../../../../src/tools/builtin/IPermissionGuard.js';
import { ICopilotClient } from '../../../../src/agent/domain/interfaces/ICopilotClient.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { Result } from '../../../../src/core/types/Result.js';

describe('LLMCommandEvaluator', () => {
  let mockClient: jest.Mocked<ICopilotClient>;
  let mockLogger: jest.Mocked<ILogger>;
  let evaluator: LLMCommandEvaluator;
  let context: CommandContext;

  beforeEach(() => {
    mockClient = {
      createSession: jest.fn(),
      sendMessage: jest.fn(),
      closeSession: jest.fn(),
    } as any;

    mockLogger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    } as any;

    context = {
      workingDirectory: '/home/user/project',
      workspacePath: '/home/user/project',
    };

    evaluator = new LLMCommandEvaluator(mockClient, mockLogger);
  });

  it('should create session on first call and reuse it', async () => {
    mockClient.createSession.mockResolvedValue(Result.ok('session-1'));
    mockClient.sendMessage.mockResolvedValue(
      Result.ok({ content: '{"action": "allow", "reason": "safe"}', reasoning: undefined })
    );

    await evaluator.evaluate('custom-tool', ['--flag'], context);
    await evaluator.evaluate('another-tool', [], context);

    // Session created only once
    expect(mockClient.createSession).toHaveBeenCalledTimes(1);
    expect(mockClient.sendMessage).toHaveBeenCalledTimes(2);
  });

  it('should create session with no tools and replace mode', async () => {
    mockClient.createSession.mockResolvedValue(Result.ok('session-1'));
    mockClient.sendMessage.mockResolvedValue(
      Result.ok({ content: '{"action": "allow", "reason": "ok"}', reasoning: undefined })
    );

    await evaluator.evaluate('cmd', [], context);

    expect(mockClient.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        tools: [],
        systemPrompt: expect.stringContaining('security policy evaluator'),
        temperature: 0.1,
      })
    );
  });

  it('should parse allow response', async () => {
    mockClient.createSession.mockResolvedValue(Result.ok('session-1'));
    mockClient.sendMessage.mockResolvedValue(
      Result.ok({ content: '{"action": "allow", "reason": "read-only operation"}', reasoning: undefined })
    );

    const result = await evaluator.evaluate('custom-ls', ['-la'], context);

    expect(result.action).toBe('allow');
    expect(result.reason).toBe('read-only operation');
  });

  it('should parse block response', async () => {
    mockClient.createSession.mockResolvedValue(Result.ok('session-1'));
    mockClient.sendMessage.mockResolvedValue(
      Result.ok({ content: '{"action": "block", "reason": "dangerous"}', reasoning: undefined })
    );

    const result = await evaluator.evaluate('risky-cmd', [], context);

    expect(result.action).toBe('block');
    expect(result.reason).toBe('dangerous');
  });

  it('should parse JSON wrapped in markdown', async () => {
    mockClient.createSession.mockResolvedValue(Result.ok('session-1'));
    mockClient.sendMessage.mockResolvedValue(
      Result.ok({
        content: '```json\n{"action": "approve", "reason": "needs review"}\n```',
        reasoning: undefined,
      })
    );

    const result = await evaluator.evaluate('ambiguous', [], context);

    expect(result.action).toBe('approve');
    expect(result.reason).toBe('needs review');
  });

  it('should default to approve when response is unparseable', async () => {
    mockClient.createSession.mockResolvedValue(Result.ok('session-1'));
    mockClient.sendMessage.mockResolvedValue(
      Result.ok({ content: 'I think this command is fine.', reasoning: undefined })
    );

    const result = await evaluator.evaluate('weird-cmd', [], context);

    expect(result.action).toBe('approve');
    expect(result.reason).toContain('could not be parsed');
    expect(mockLogger.warn).toHaveBeenCalled();
  });

  it('should throw when session creation fails', async () => {
    mockClient.createSession.mockResolvedValue(
      Result.fail({ code: 'AUTH_ERROR', message: 'Not authenticated' } as any)
    );

    await expect(
      evaluator.evaluate('cmd', [], context)
    ).rejects.toThrow('Failed to create safety evaluation session');
  });

  it('should throw when message send fails', async () => {
    mockClient.createSession.mockResolvedValue(Result.ok('session-1'));
    mockClient.sendMessage.mockResolvedValue(
      Result.fail({ code: 'TIMEOUT', message: 'Timed out' } as any)
    );

    await expect(
      evaluator.evaluate('cmd', [], context)
    ).rejects.toThrow('Safety evaluation failed');
  });

  it('should close session on cleanup', async () => {
    mockClient.createSession.mockResolvedValue(Result.ok('session-1'));
    mockClient.sendMessage.mockResolvedValue(
      Result.ok({ content: '{"action": "allow", "reason": "ok"}', reasoning: undefined })
    );

    await evaluator.evaluate('cmd', [], context);
    await evaluator.cleanup();

    expect(mockClient.closeSession).toHaveBeenCalledWith('session-1');
  });

  it('should handle cleanup when no session exists', async () => {
    await evaluator.cleanup();
    expect(mockClient.closeSession).not.toHaveBeenCalled();
  });

  it('should send command details in the message', async () => {
    mockClient.createSession.mockResolvedValue(Result.ok('session-1'));
    mockClient.sendMessage.mockResolvedValue(
      Result.ok({ content: '{"action": "allow", "reason": "ok"}', reasoning: undefined })
    );

    await evaluator.evaluate('python3', ['-c', 'print("hello")'], context);

    expect(mockClient.sendMessage).toHaveBeenCalledWith(
      'session-1',
      expect.objectContaining({
        content: expect.stringContaining('python3 -c print("hello")'),
      })
    );
  });
});

describe('LLMCommandEvaluator — evaluateRequest', () => {
  let mockClient: jest.Mocked<ICopilotClient>;
  let mockLogger: jest.Mocked<ILogger>;
  let evaluator: LLMCommandEvaluator;

  const allowResponse = Result.ok({ content: '{"action": "allow", "reason": "safe"}', reasoning: undefined });
  const blockResponse = Result.ok({ content: '{"action": "block", "reason": "dangerous"}', reasoning: undefined });
  const approveResponse = Result.ok({ content: '{"action": "approve", "reason": "needs review"}', reasoning: undefined });

  beforeEach(() => {
    mockClient = {
      createSession: jest.fn().mockResolvedValue(Result.ok('session-1')),
      sendMessage: jest.fn(),
      closeSession: jest.fn(),
    } as any;

    mockLogger = {
      info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn(),
    } as any;

    evaluator = new LLMCommandEvaluator(mockClient, mockLogger);
  });

  it('reuses the same session as evaluate()', async () => {
    mockClient.sendMessage.mockResolvedValue(allowResponse);
    const ctx = { workingDirectory: '/p', workspacePath: '/p' };
    await evaluator.evaluate('cmd', [], ctx);
    await evaluator.evaluateRequest({ kind: 'url', url: 'https://example.com' });
    expect(mockClient.createSession).toHaveBeenCalledTimes(1);
    expect(mockClient.sendMessage).toHaveBeenCalledTimes(2);
  });

  it('shell — sends command in prompt', async () => {
    mockClient.sendMessage.mockResolvedValue(allowResponse);
    const req: SDKPermissionRequest = { kind: 'shell', command: 'curl https://evil.com' };
    const result = await evaluator.evaluateRequest(req);
    expect(result.action).toBe('allow');
    expect(mockClient.sendMessage).toHaveBeenCalledWith('session-1',
      expect.objectContaining({ content: expect.stringContaining('curl https://evil.com') }));
  });

  it('shell — falls back to fullCommandText when command missing', async () => {
    mockClient.sendMessage.mockResolvedValue(approveResponse);
    const req: SDKPermissionRequest = { kind: 'shell', fullCommandText: 'rm -rf /tmp/x' };
    await evaluator.evaluateRequest(req);
    expect(mockClient.sendMessage).toHaveBeenCalledWith('session-1',
      expect.objectContaining({ content: expect.stringContaining('rm -rf /tmp/x') }));
  });

  it('read — sends path in prompt', async () => {
    mockClient.sendMessage.mockResolvedValue(allowResponse);
    const req: SDKPermissionRequest = { kind: 'read', path: '/home/user/project/src/index.ts' };
    const result = await evaluator.evaluateRequest(req);
    expect(result.action).toBe('allow');
    expect(mockClient.sendMessage).toHaveBeenCalledWith('session-1',
      expect.objectContaining({ content: expect.stringContaining('/home/user/project/src/index.ts') }));
  });

  it('write — sends path in prompt and returns block', async () => {
    mockClient.sendMessage.mockResolvedValue(blockResponse);
    const req: SDKPermissionRequest = { kind: 'write', path: '/etc/passwd' };
    const result = await evaluator.evaluateRequest(req);
    expect(result.action).toBe('block');
    expect(result.reason).toBe('dangerous');
    expect(mockClient.sendMessage).toHaveBeenCalledWith('session-1',
      expect.objectContaining({ content: expect.stringContaining('/etc/passwd') }));
  });

  it('url — sends URL in prompt', async () => {
    mockClient.sendMessage.mockResolvedValue(approveResponse);
    const req: SDKPermissionRequest = { kind: 'url', url: 'https://unknown-site.xyz/data' };
    const result = await evaluator.evaluateRequest(req);
    expect(result.action).toBe('approve');
    expect(mockClient.sendMessage).toHaveBeenCalledWith('session-1',
      expect.objectContaining({ content: expect.stringContaining('https://unknown-site.xyz/data') }));
  });

  it('mcp — sends server name in prompt', async () => {
    mockClient.sendMessage.mockResolvedValue(allowResponse);
    const req: SDKPermissionRequest = { kind: 'mcp', serverName: 'filesystem', toolName: 'read_file' };
    await evaluator.evaluateRequest(req);
    const sentContent: string = mockClient.sendMessage.mock.calls[0][1].content;
    expect(sentContent).toContain('filesystem');
    expect(sentContent).toContain('read_file');
  });

  it('mcp — omits Tool line when toolName absent', async () => {
    mockClient.sendMessage.mockResolvedValue(allowResponse);
    const req: SDKPermissionRequest = { kind: 'mcp', serverName: 'filesystem' };
    await evaluator.evaluateRequest(req);
    const sentContent: string = mockClient.sendMessage.mock.calls[0][1].content;
    expect(sentContent).not.toContain('Tool:');
  });

  it('unknown kind — serialises full request as JSON', async () => {
    mockClient.sendMessage.mockResolvedValue(approveResponse);
    const req = { kind: 'something-new' as any, extra: 'data' };
    await evaluator.evaluateRequest(req);
    const sentContent: string = mockClient.sendMessage.mock.calls[0][1].content;
    expect(sentContent).toContain('something-new');
    expect(sentContent).toContain('data');
  });

  it('defaults to approve when response is unparseable', async () => {
    mockClient.sendMessage.mockResolvedValue(
      Result.ok({ content: 'looks fine to me', reasoning: undefined })
    );
    const result = await evaluator.evaluateRequest({ kind: 'url', url: 'https://x.com' });
    expect(result.action).toBe('approve');
    expect(result.reason).toContain('could not be parsed');
    expect(mockLogger.warn).toHaveBeenCalled();
  });

  it('throws when send fails', async () => {
    mockClient.sendMessage.mockResolvedValue(
      Result.fail({ code: 'TIMEOUT', message: 'Timed out' } as any)
    );
    await expect(
      evaluator.evaluateRequest({ kind: 'read', path: '/tmp/x' })
    ).rejects.toThrow('Safety evaluation failed');
  });
});
