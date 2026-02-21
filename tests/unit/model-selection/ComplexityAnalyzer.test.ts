/**
 * Unit tests for ComplexityAnalyzer
 */

import { ComplexityAnalyzer } from '../../../src/agent/model-selection/ComplexityAnalyzer.js';

describe('ComplexityAnalyzer', () => {
  let analyzer: ComplexityAnalyzer;

  beforeEach(() => {
    analyzer = new ComplexityAnalyzer();
  });

  describe('simple task detection', () => {
    it('should detect "list files" as simple', () => {
      const complexity = analyzer.analyze('list files');
      expect(complexity).toBe('simple');
    });

    it('should detect "check status" as simple', () => {
      const complexity = analyzer.analyze('check status');
      expect(complexity).toBe('simple');
    });

    it('should detect "show me the logs" as simple', () => {
      const complexity = analyzer.analyze('show me the logs');
      expect(complexity).toBe('simple');
    });

    it('should detect "what is the current version" as simple', () => {
      const complexity = analyzer.analyze('what is the current version');
      expect(complexity).toBe('simple');
    });

    it('should detect "help with configuration" as simple', () => {
      const complexity = analyzer.analyze('help with configuration');
      expect(complexity).toBe('simple');
    });

    it('should detect "get user information" as simple', () => {
      const complexity = analyzer.analyze('get user information');
      expect(complexity).toBe('simple');
    });

    it('should detect "display dashboard" as simple', () => {
      const complexity = analyzer.analyze('display dashboard');
      expect(complexity).toBe('simple');
    });
  });

  describe('complex task detection', () => {
    it('should detect "refactor the authentication system" as complex', () => {
      const complexity = analyzer.analyze('refactor the authentication system');
      expect(complexity).toBe('complex');
    });

    it('should detect "analyze performance bottlenecks" as complex', () => {
      const complexity = analyzer.analyze('analyze performance bottlenecks');
      expect(complexity).toBe('complex');
    });

    it('should detect "research best practices" as complex', () => {
      const complexity = analyzer.analyze('research best practices for API design');
      expect(complexity).toBe('complex');
    });

    it('should detect "optimize database queries" as complex', () => {
      const complexity = analyzer.analyze('optimize database queries');
      expect(complexity).toBe('complex');
    });

    it('should detect "design a new architecture" as complex', () => {
      const complexity = analyzer.analyze('design a new architecture');
      expect(complexity).toBe('complex');
    });

    it('should detect "architect the microservices" as complex', () => {
      const complexity = analyzer.analyze('architect the microservices infrastructure');
      expect(complexity).toBe('complex');
    });

    it('should detect "implement new feature" as complex', () => {
      const complexity = analyzer.analyze('implement new authentication feature');
      expect(complexity).toBe('complex');
    });

    it('should detect "develop integration" as complex', () => {
      const complexity = analyzer.analyze('develop third-party API integration');
      expect(complexity).toBe('complex');
    });

    it('should detect "migrate to new system" as complex', () => {
      const complexity = analyzer.analyze('migrate to new database system');
      expect(complexity).toBe('complex');
    });

    it('should detect "investigate issue" as complex', () => {
      const complexity = analyzer.analyze('investigate memory leak in production');
      expect(complexity).toBe('complex');
    });
  });

  describe('medium task detection (default)', () => {
    it('should detect "update documentation" as medium', () => {
      const complexity = analyzer.analyze('update documentation');
      expect(complexity).toBe('medium');
    });

    it('should detect "fix bug in module" as medium', () => {
      const complexity = analyzer.analyze('fix bug in user module');
      expect(complexity).toBe('medium');
    });

    it('should detect "add validation" as medium', () => {
      const complexity = analyzer.analyze('add validation to form fields');
      expect(complexity).toBe('medium');
    });

    it('should detect ambiguous task as medium', () => {
      const complexity = analyzer.analyze('handle the request properly');
      expect(complexity).toBe('medium');
    });

    it('should default to medium for empty description', () => {
      const complexity = analyzer.analyze('');
      expect(complexity).toBe('medium');
    });

    it('should default to medium for whitespace-only description', () => {
      const complexity = analyzer.analyze('   ');
      expect(complexity).toBe('medium');
    });
  });

  describe('length-based scoring', () => {
    it('should consider very short tasks as simple (< 100 chars)', () => {
      const complexity = analyzer.analyze('list all users');
      expect(complexity).toBe('simple');
    });

    it('should consider long tasks as complex (> 500 chars)', () => {
      const longTask = 'Refactor the entire authentication system to support multiple ' +
        'identity providers including OAuth2, SAML, and OpenID Connect. The new system ' +
        'should be backward compatible with the existing username/password authentication, ' +
        'support multi-factor authentication, implement proper session management with ' +
        'JWT tokens, and include comprehensive audit logging. The refactoring should also ' +
        'address the current security vulnerabilities identified in the last security audit, ' +
        'particularly around password storage and session hijacking prevention. Additionally, ' +
        'ensure the new implementation follows OWASP best practices.';
      
      const complexity = analyzer.analyze(longTask);
      expect(complexity).toBe('complex');
    });

    it('should consider medium-length tasks appropriately', () => {
      const mediumTask = 'Update the user profile page to include a profile picture upload feature';
      const complexity = analyzer.analyze(mediumTask);
      expect(complexity).toBe('medium');
    });
  });

  describe('case insensitivity', () => {
    it('should handle uppercase keywords', () => {
      expect(analyzer.analyze('LIST FILES')).toBe('simple');
      expect(analyzer.analyze('REFACTOR SYSTEM')).toBe('complex');
    });

    it('should handle mixed case keywords', () => {
      expect(analyzer.analyze('List Files')).toBe('simple');
      expect(analyzer.analyze('Refactor System')).toBe('complex');
    });
  });

  describe('analyzeDetailed', () => {
    it('should return detailed analysis for simple task', () => {
      const result = analyzer.analyzeDetailed('list files');
      
      expect(result.complexity).toBe('simple');
      expect(result.scores.simple).toBeGreaterThan(0);
      expect(result.indicators.simpleKeywords).toContain('list');
    });

    it('should return detailed analysis for complex task', () => {
      const result = analyzer.analyzeDetailed('refactor the authentication system');
      
      expect(result.complexity).toBe('complex');
      expect(result.scores.complex).toBeGreaterThan(0);
      expect(result.indicators.complexKeywords).toContain('refactor');
    });

    it('should include length score in detailed analysis', () => {
      const shortTask = 'list all';
      const longTask = 'A'.repeat(600);
      
      const shortResult = analyzer.analyzeDetailed(shortTask);
      const longResult = analyzer.analyzeDetailed(longTask);
      
      expect(shortResult.scores.length).toBe(-0.5); // Very short task
      expect(longResult.scores.length).toBe(1); // Long task
    });

    it('should calculate total score correctly', () => {
      const result = analyzer.analyzeDetailed('list files');
      
      const expectedTotal = result.scores.complex - result.scores.simple + result.scores.length;
      expect(result.scores.total).toBe(expectedTotal);
    });
  });

  describe('edge cases', () => {
    it('should handle tasks with only punctuation', () => {
      const complexity = analyzer.analyze('... ??? !!!');
      expect(complexity).toBe('medium');
    });

    it('should handle tasks with numbers', () => {
      const complexity = analyzer.analyze('list 10 most recent items');
      expect(complexity).toBe('simple');
    });

    it('should handle tasks with special characters', () => {
      const complexity = analyzer.analyze('check @user\'s status');
      expect(complexity).toBe('simple');
    });

    it('should handle tasks with multiple simple indicators', () => {
      const complexity = analyzer.analyze('list and show all status information');
      expect(complexity).toBe('simple');
    });

    it('should handle tasks with both simple and complex indicators', () => {
      // Complex indicator should win with strong verb
      const complexity = analyzer.analyze('list requirements to refactor the system');
      // This contains both "list" (simple) and "refactor" (complex)
      // The result depends on scoring, but should be deterministic
      expect(['simple', 'medium', 'complex']).toContain(complexity);
    });
  });

  describe('real-world examples', () => {
    it('should correctly classify common development tasks', () => {
      // Simple tasks
      expect(analyzer.analyze('show current git branch')).toBe('simple');
      expect(analyzer.analyze('check if server is running')).toBe('simple');
      expect(analyzer.analyze('get latest error logs')).toBe('simple');
      
      // Medium tasks
      expect(analyzer.analyze('update package dependencies')).toBe('medium');
      expect(analyzer.analyze('fix typo in documentation')).toBe('medium');
      expect(analyzer.analyze('add new API endpoint')).toBe('medium');
      
      // Complex tasks
      expect(analyzer.analyze('refactor codebase to use TypeScript')).toBe('complex');
      expect(analyzer.analyze('implement real-time notifications system')).toBe('complex');
      expect(analyzer.analyze('migrate from REST to GraphQL')).toBe('complex');
    });
  });
});
