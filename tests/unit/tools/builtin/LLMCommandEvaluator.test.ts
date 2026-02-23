import { LLMCommandEvaluator } from '../../../../src/tools/builtin/LLMCommandEvaluator.js';
import { CommandContext } from '../../../../src/tools/builtin/CommandSafetyGuard.js';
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
        systemPrompt: expect.stringContaining('shell command safety evaluator'),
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
