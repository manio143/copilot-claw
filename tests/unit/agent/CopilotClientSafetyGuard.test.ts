/**
 * Test: CopilotClient Safety Guard
 * 
 * Verifies that real CopilotClient blocks SDK usage in tests
 * without explicit ALLOW_REAL_SDK=true flag, preventing accidental token usage.
 * 
 * The guard is deferred: construction succeeds (so bootstrap works in E2E tests),
 * but createSession() returns a failure Result when blocked.
 */

import { CopilotClient } from '../../../src/agent/infrastructure/CopilotClient.js';
import { ILogger } from '../../../src/core/interfaces/ILogger.js';
import { ITracer, ISpan } from '../../../src/core/interfaces/ITracer.js';
import { IToolRegistry } from '../../../src/tools/domain/interfaces/IToolRegistry.js';
import { Result } from '../../../src/core/types/Result.js';

describe('CopilotClient Safety Guard', () => {
  let mockLogger: ILogger;
  let mockTracer: ITracer;
  let mockToolRegistry: IToolRegistry;

  beforeEach(() => {
    mockLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };

    mockTracer = {
      span: jest.fn(async (name, fn) => {
        const mockSpan: ISpan = {
          setAttribute: jest.fn(),
          addEvent: jest.fn(),
          setStatus: jest.fn(),
          end: jest.fn(),
        };
        return fn(mockSpan);
      }),
      childSpan: jest.fn(),
    };

    mockToolRegistry = {
      register: jest.fn(),
      unregister: jest.fn(),
      get: jest.fn(),
      list: jest.fn(() => Promise.resolve(Result.ok([]))),
    };
  });

  describe('Safety Guard - Prevent Real SDK in Tests', () => {
    it('should allow construction but block createSession in test environment', async () => {
      // Verify we're in test environment
      expect(process.env.NODE_ENV).toBe('test');
      expect(process.env.ALLOW_REAL_SDK).toBeUndefined();

      // Construction should succeed (deferred guard)
      const client = new CopilotClient(mockLogger, mockTracer, mockToolRegistry);
      expect(client).toBeDefined();

      // But createSession should return a failure
      const result = await client.createSession({
        model: 'gpt-5',
        temperature: 0.7,
        maxTokens: 4096,
      });
      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('BLOCKED');
    });

    it('should allow instantiation and usage with mock SDK (for dependency injection)', () => {
      // This is the correct pattern: inject mock SDK
      const mockSDK = {
        start: jest.fn(),
        stop: jest.fn(),
        createSession: jest.fn(),
      };

      // Should NOT throw when mock SDK is injected
      expect(() => {
        new CopilotClient(
          mockLogger,
          mockTracer,
          mockToolRegistry,
          undefined,
          undefined,
          undefined,
          mockSDK as any
        );
      }).not.toThrow();
    });

    it('should allow instantiation with ALLOW_REAL_SDK=true (for manual validation)', () => {
      const originalValue = process.env.ALLOW_REAL_SDK;

      try {
        process.env.ALLOW_REAL_SDK = 'true';

        // Should NOT throw when flag is set
        expect(() => {
          new CopilotClient(mockLogger, mockTracer, mockToolRegistry);
        }).not.toThrow();
      } finally {
        if (originalValue === undefined) {
          delete process.env.ALLOW_REAL_SDK;
        } else {
          process.env.ALLOW_REAL_SDK = originalValue;
        }
      }
    });
  });

  describe('Production Environment', () => {
    it('should allow real SDK instantiation outside test environment', () => {
      const originalEnv = process.env.NODE_ENV;

      try {
        process.env.NODE_ENV = 'production';

        expect(() => {
          new CopilotClient(mockLogger, mockTracer, mockToolRegistry);
        }).not.toThrow();
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });

    it('should allow real SDK instantiation in development', () => {
      const originalEnv = process.env.NODE_ENV;

      try {
        process.env.NODE_ENV = 'development';

        expect(() => {
          new CopilotClient(mockLogger, mockTracer, mockToolRegistry);
        }).not.toThrow();
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });
  });
});
