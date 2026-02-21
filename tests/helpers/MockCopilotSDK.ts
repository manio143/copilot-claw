/**
 * Mock Copilot SDK for testing
 * Provides fake implementations of CopilotClient and CopilotSession
 */

/**
 * Mock CopilotSession
 */
export class MockCopilotSession {
  sessionId: string;
  send: jest.Mock;
  sendAndWait: jest.Mock;
  destroy: jest.Mock;
  on: jest.Mock;
  registerTools: jest.Mock;

  constructor(sessionId: string) {
    this.sessionId = sessionId;
    this.send = jest.fn();
    this.sendAndWait = jest.fn();
    this.destroy = jest.fn().mockResolvedValue(undefined);
    this.on = jest.fn();
    this.registerTools = jest.fn();
  }
}

/**
 * Mock CopilotClient from @github/copilot-sdk
 */
export class MockSDKClient {
  start: jest.Mock;
  stop: jest.Mock;
  createSession: jest.Mock;
  sessions: Map<string, MockCopilotSession>;

  constructor() {
    this.start = jest.fn().mockResolvedValue(undefined);
    this.stop = jest.fn().mockResolvedValue([]);
    this.createSession = jest.fn();
    this.sessions = new Map();
  }

  /**
   * Helper to make createSession return a mock session
   */
  mockCreateSessionSuccess(sessionId = 'test-session-123'): MockCopilotSession {
    const mockSession = new MockCopilotSession(sessionId);
    this.sessions.set(sessionId, mockSession);
    this.createSession.mockResolvedValue(mockSession);
    return mockSession;
  }

  /**
   * Helper to make createSession fail
   */
  mockCreateSessionFailure(error: Error): void {
    this.createSession.mockRejectedValue(error);
  }

  /**
   * Helper to make createSession fail then succeed (for retry testing)
   */
  mockCreateSessionRetry(
    failCount: number,
    sessionId = 'test-session-123'
  ): MockCopilotSession {
    const mockSession = new MockCopilotSession(sessionId);

    // Fail failCount times, then succeed
    for (let i = 0; i < failCount; i++) {
      this.createSession.mockRejectedValueOnce(new Error('Temporary failure'));
    }
    this.createSession.mockResolvedValueOnce(mockSession);

    return mockSession;
  }
}

/**
 * Create a mock assistant message event
 */
export function createMockAssistantMessage(
  content: string,
  options?: {
    toolCalls?: Array<{ id: string; name: string; arguments: unknown }>;
    finishReason?: string;
  }
): unknown {
  return {
    data: {
      content,
      toolCalls: options?.toolCalls,
    },
    finishReason: options?.finishReason ?? 'stop',
  };
}
