/**
 * Mock for @github/copilot-sdk
 * Used in Jest tests to avoid importing the real SDK
 */

export class CopilotClient {
  start = jest.fn();
  stop = jest.fn();
  createSession = jest.fn();
}

export class CopilotSession {
  sessionId: string;
  send = jest.fn();
  sendAndWait = jest.fn();
  destroy = jest.fn();
  on = jest.fn();

  constructor(sessionId: string) {
    this.sessionId = sessionId;
  }
}
