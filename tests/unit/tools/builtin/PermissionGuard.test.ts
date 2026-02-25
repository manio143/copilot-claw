import { PermissionGuard } from '../../../../src/tools/builtin/CommandSafetyGuard.js';
import { ILogger } from '../../../../src/core/interfaces/ILogger.js';
import { SDKPermissionRequest } from '../../../../src/tools/builtin/IPermissionGuard.js';

const mockLogger: ILogger = {
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
};

describe('PermissionGuard.evaluateSDKRequest', () => {
  const workspacePath = '/home/user/workspace';
  const guard = new PermissionGuard(
    mockLogger,
    undefined,
    { workingDirectory: workspacePath, workspacePath },
    ['trusted']
  );

  it('should allow safe shell commands via command rules', async () => {
    const result = await guard.evaluateSDKRequest({
      kind: 'shell',
      command: 'ls -la',
    } as SDKPermissionRequest);

    expect(result.action).toBe('allow');
  });

  it('should allow read within workspace', async () => {
    const result = await guard.evaluateSDKRequest({
      kind: 'read',
      path: '/home/user/workspace/README.md',
    } as SDKPermissionRequest);

    expect(result.action).toBe('allow');
  });

  it('should block read for sensitive paths', async () => {
    const result = await guard.evaluateSDKRequest({
      kind: 'read',
      path: '/etc/shadow',
    } as SDKPermissionRequest);

    expect(result.action).toBe('block');
  });

  it('should approve read outside workspace', async () => {
    const result = await guard.evaluateSDKRequest({
      kind: 'read',
      path: '/var/log/system.log',
    } as SDKPermissionRequest);

    expect(result.action).toBe('approve');
  });

  it('should allow write within workspace', async () => {
    const result = await guard.evaluateSDKRequest({
      kind: 'write',
      path: '/home/user/workspace/tmp/out.txt',
    } as SDKPermissionRequest);

    expect(result.action).toBe('allow');
  });

  it('should block write to system paths', async () => {
    const result = await guard.evaluateSDKRequest({
      kind: 'write',
      path: '/etc/hosts',
    } as SDKPermissionRequest);

    expect(result.action).toBe('block');
  });

  it('should approve write outside workspace', async () => {
    const result = await guard.evaluateSDKRequest({
      kind: 'write',
      path: '/home/other/data.txt',
    } as SDKPermissionRequest);

    expect(result.action).toBe('approve');
  });

  it('should require approval for URLs', async () => {
    const result = await guard.evaluateSDKRequest({
      kind: 'url',
      url: 'https://example.com',
    } as SDKPermissionRequest);

    expect(result.action).toBe('approve');
  });

  it('should allow configured MCP servers', async () => {
    const result = await guard.evaluateSDKRequest({
      kind: 'mcp',
      serverName: 'trusted',
      toolName: 'search',
    } as SDKPermissionRequest);

    expect(result.action).toBe('allow');
  });

  it('should approve unknown MCP servers', async () => {
    const result = await guard.evaluateSDKRequest({
      kind: 'mcp',
      serverName: 'unknown',
      toolName: 'search',
    } as SDKPermissionRequest);

    expect(result.action).toBe('approve');
  });
});
