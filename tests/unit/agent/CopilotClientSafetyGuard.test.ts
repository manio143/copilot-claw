/**
 * Test: CopilotClient Safety Guard
 * 
 * Verifies that real CopilotClient cannot be instantiated in tests
 * without explicit ALLOW_REAL_SDK=true flag, preventing accidental token usage.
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
      listByPlugin: jest.fn(),
    };
  });

  describe('Safety Guard - Prevent Real SDK in Tests', () => {
    it('should throw error when instantiated without mock SDK in test environment', () => {
      // Verify we're in test environment
      expect(process.env.NODE_ENV).toBe('test');
      expect(process.env.ALLOW_REAL_SDK).toBeUndefined();

      // Attempt to create real CopilotClient (without mock SDK)
      expect(() => {
        new CopilotClient(mockLogger, mockTracer, mockToolRegistry);
      }).toThrow('Real CopilotClient cannot be instantiated in tests');

      expect(() => {
        new CopilotClient(mockLogger, mockTracer, mockToolRegistry);
      }).toThrow('Use MockCopilotClient');

      expect(() => {
        new CopilotClient(mockLogger, mockTracer, mockToolRegistry);
      }).toThrow('ALLOW_REAL_SDK=true');
    });

    it('should allow instantiation with mock SDK (for dependency injection)', () => {
      // This is the correct pattern: inject mock SDK
      const mockSDK = {
        start: jest.fn(),
        stop: jest.fn(),
        createSession: jest.fn(),
      };

      // Should NOT throw when mock SDK is injected
      expect(() => {
        new CopilotClient(mockLogger, mockTracer, mockToolRegistry, mockSDK);
      }).not.toThrow();
    });

    it('should allow instantiation with ALLOW_REAL_SDK=true (for manual validation)', () => {
      // Save original value
      const originalValue = process.env.ALLOW_REAL_SDK;

      try {
        // Set flag
        process.env.ALLOW_REAL_SDK = 'true';

        // Should NOT throw when flag is set
        expect(() => {
          new CopilotClient(mockLogger, mockTracer, mockToolRegistry);
        }).not.toThrow();
      } finally {
        // Restore original value
        if (originalValue === undefined) {
          delete process.env.ALLOW_REAL_SDK;
        } else {
          process.env.ALLOW_REAL_SDK = originalValue;
        }
      }
    });

    it('should provide helpful error message explaining the safety mechanism', () => {
      try {
        new CopilotClient(mockLogger, mockTracer, mockToolRegistry);
        fail('Should have thrown error');
      } catch (error: any) {
        // Error message should be helpful
        expect(error.message).toContain('BLOCKED');
        expect(error.message).toContain('MockCopilotClient');
        expect(error.message).toContain('prevents accidental token usage');
        expect(error.message).toContain('tests/helpers/MockCopilotClient.ts');
      }
    });
  });

  describe('Production Environment', () => {
    it('should allow real SDK instantiation outside test environment', () => {
      // Save original NODE_ENV
      const originalEnv = process.env.NODE_ENV;

      try {
        // Simulate production environment
        process.env.NODE_ENV = 'production';

        // Should NOT throw in production
        expect(() => {
          new CopilotClient(mockLogger, mockTracer, mockToolRegistry);
        }).not.toThrow();
      } finally {
        // Restore test environment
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
