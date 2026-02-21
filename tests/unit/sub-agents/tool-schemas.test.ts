/**
 * Unit tests for sub-agent tool schemas
 *
 * Validates that all tool schemas are properly defined with required
 * fields, valid parameter types, and complete documentation.
 */

import {
  SubAgentToolSchemas,
  SessionsSpawnToolSchema,
  SessionsForkToolSchema,
  SessionsListToolSchema,
  SessionsSendToolSchema,
  isSubAgentToolName,
  type SubAgentToolName,
} from '../../../src/agent/sub-agents/tool-schemas.js';

describe('SubAgentToolSchemas', () => {
  describe('Schema Collection', () => {
    it('should have all 5 tool schemas defined', () => {
      expect(SubAgentToolSchemas.sessions_spawn).toBeDefined();
      expect(SubAgentToolSchemas.sessions_fork).toBeDefined();
      expect(SubAgentToolSchemas.sessions_list).toBeDefined();
      expect(SubAgentToolSchemas.sessions_send).toBeDefined();
      expect(SubAgentToolSchemas.sessions_status).toBeDefined();
    });

    it('should export individual schema constants', () => {
      expect(SessionsSpawnToolSchema).toBeDefined();
      expect(SessionsForkToolSchema).toBeDefined();
      expect(SessionsListToolSchema).toBeDefined();
      expect(SessionsSendToolSchema).toBeDefined();
    });

    it('should have exactly 5 schemas', () => {
      const schemaNames = Object.keys(SubAgentToolSchemas);
      expect(schemaNames).toHaveLength(5);
      expect(schemaNames).toEqual([
        'sessions_spawn',
        'sessions_fork',
        'sessions_list',
        'sessions_send',
        'sessions_status',
      ]);
    });
  });

  describe('SessionsSpawnToolSchema', () => {
    const schema = SessionsSpawnToolSchema;

    it('should have correct name', () => {
      expect(schema.name).toBe('sessions_spawn');
    });

    it('should have description', () => {
      expect(schema.description).toBeDefined();
      expect(typeof schema.description).toBe('string');
      expect(schema.description.length).toBeGreaterThan(20);
    });

    it('should have parameters object', () => {
      expect(schema.parameters).toBeDefined();
      expect(schema.parameters.type).toBe('object');
      expect(schema.parameters.properties).toBeDefined();
    });

    it('should require task parameter', () => {
      expect(schema.parameters.required).toBeDefined();
      expect(schema.parameters.required).toContain('task');
      expect(schema.parameters.required).toHaveLength(1);
    });

    it('should define task parameter correctly', () => {
      const taskParam = schema.parameters.properties.task;
      expect(taskParam).toBeDefined();
      expect(taskParam.type).toBe('string');
      expect(taskParam.description).toBeDefined();
      expect(taskParam.description.length).toBeGreaterThan(20);
    });

    it('should define agentId as optional parameter', () => {
      const agentIdParam = schema.parameters.properties.agentId;
      expect(agentIdParam).toBeDefined();
      expect(agentIdParam.type).toBe('string');
      expect(agentIdParam.description).toBeDefined();
      expect(schema.parameters.required).not.toContain('agentId');
    });

    it('should define cleanup parameter with enum', () => {
      const cleanupParam = schema.parameters.properties.cleanup;
      expect(cleanupParam).toBeDefined();
      expect(cleanupParam.type).toBe('string');
      expect(cleanupParam.enum).toEqual(['delete', 'keep']);
      expect(cleanupParam.default).toBe('delete');
      expect(cleanupParam.description).toBeDefined();
    });

    it('should define model as optional parameter', () => {
      const modelParam = schema.parameters.properties.model;
      expect(modelParam).toBeDefined();
      expect(modelParam.type).toBe('string');
      expect(modelParam.description).toBeDefined();
      expect(schema.parameters.required).not.toContain('model');
    });

    it('should define timeout parameter with default', () => {
      const timeoutParam = schema.parameters.properties.timeout;
      expect(timeoutParam).toBeDefined();
      expect(timeoutParam.type).toBe('number');
      expect(timeoutParam.default).toBe(600);
      expect(timeoutParam.description).toBeDefined();
    });

    it('should have all expected properties', () => {
      const properties = Object.keys(schema.parameters.properties);
      expect(properties).toContain('task');
      expect(properties).toContain('agentId');
      expect(properties).toContain('cleanup');
      expect(properties).toContain('model');
      expect(properties).toContain('timeout');
      expect(properties).toHaveLength(5);
    });
  });

  describe('SessionsForkToolSchema', () => {
    const schema = SessionsForkToolSchema;

    it('should have correct name', () => {
      expect(schema.name).toBe('sessions_fork');
    });

    it('should have description', () => {
      expect(schema.description).toBeDefined();
      expect(typeof schema.description).toBe('string');
      expect(schema.description.length).toBeGreaterThan(20);
    });

    it('should require task parameter', () => {
      expect(schema.parameters.required).toBeDefined();
      expect(schema.parameters.required).toContain('task');
      expect(schema.parameters.required).toHaveLength(1);
    });

    it('should define task parameter', () => {
      const taskParam = schema.parameters.properties.task;
      expect(taskParam).toBeDefined();
      expect(taskParam.type).toBe('string');
      expect(taskParam.description).toBeDefined();
    });

    it('should define contextStrategy with enum and default', () => {
      const strategyParam = schema.parameters.properties.contextStrategy;
      expect(strategyParam).toBeDefined();
      expect(strategyParam.type).toBe('string');
      expect(strategyParam.enum).toEqual(['full', 'recent', 'summary']);
      expect(strategyParam.default).toBe('recent');
      expect(strategyParam.description).toBeDefined();
    });

    it('should define recentMessages with default', () => {
      const recentParam = schema.parameters.properties.recentMessages;
      expect(recentParam).toBeDefined();
      expect(recentParam.type).toBe('number');
      expect(recentParam.default).toBe(10);
      expect(recentParam.description).toBeDefined();
    });

    it('should have all expected properties', () => {
      const properties = Object.keys(schema.parameters.properties);
      expect(properties).toContain('task');
      expect(properties).toContain('contextStrategy');
      expect(properties).toContain('recentMessages');
      expect(properties).toHaveLength(3);
    });
  });

  describe('SessionsListToolSchema', () => {
    const schema = SessionsListToolSchema;

    it('should have correct name', () => {
      expect(schema.name).toBe('sessions_list');
    });

    it('should have description', () => {
      expect(schema.description).toBeDefined();
      expect(typeof schema.description).toBe('string');
      expect(schema.description.length).toBeGreaterThan(20);
    });

    it('should have no parameters', () => {
      expect(schema.parameters).toBeDefined();
      expect(schema.parameters.type).toBe('object');
      expect(schema.parameters.properties).toBeDefined();
      expect(Object.keys(schema.parameters.properties)).toHaveLength(0);
    });

    it('should have no required parameters', () => {
      expect(
        !('required' in schema.parameters) ||
          (schema.parameters as any).required === undefined ||
          (schema.parameters as any).required.length === 0
      ).toBe(true);
    });
  });

  describe('SessionsSendToolSchema', () => {
    const schema = SessionsSendToolSchema;

    it('should have correct name', () => {
      expect(schema.name).toBe('sessions_send');
    });

    it('should have description', () => {
      expect(schema.description).toBeDefined();
      expect(typeof schema.description).toBe('string');
      expect(schema.description.length).toBeGreaterThan(20);
    });

    it('should require both agentId and message parameters', () => {
      expect(schema.parameters.required).toBeDefined();
      expect(schema.parameters.required).toContain('agentId');
      expect(schema.parameters.required).toContain('message');
      expect(schema.parameters.required).toHaveLength(2);
    });

    it('should define agentId parameter', () => {
      const agentIdParam = schema.parameters.properties.agentId;
      expect(agentIdParam).toBeDefined();
      expect(agentIdParam.type).toBe('string');
      expect(agentIdParam.description).toBeDefined();
    });

    it('should define message parameter', () => {
      const messageParam = schema.parameters.properties.message;
      expect(messageParam).toBeDefined();
      expect(messageParam.type).toBe('string');
      expect(messageParam.description).toBeDefined();
    });

    it('should have all expected properties', () => {
      const properties = Object.keys(schema.parameters.properties);
      expect(properties).toContain('agentId');
      expect(properties).toContain('message');
      expect(properties).toHaveLength(2);
    });
  });

  describe('Type Guards', () => {
    it('should validate valid tool names', () => {
      expect(isSubAgentToolName('sessions_spawn')).toBe(true);
      expect(isSubAgentToolName('sessions_fork')).toBe(true);
      expect(isSubAgentToolName('sessions_list')).toBe(true);
      expect(isSubAgentToolName('sessions_send')).toBe(true);
      expect(isSubAgentToolName('sessions_status')).toBe(true);
    });

    it('should reject invalid tool names', () => {
      expect(isSubAgentToolName('invalid_tool')).toBe(false);
      expect(isSubAgentToolName('sessions_destroy')).toBe(false);
      expect(isSubAgentToolName('')).toBe(false);
      expect(isSubAgentToolName('sessions_')).toBe(false);
    });

    it('should work with type narrowing', () => {
      const name: string = 'sessions_spawn';

      if (isSubAgentToolName(name)) {
        // Type should be narrowed to SubAgentToolName
        const schema = SubAgentToolSchemas[name];
        expect(schema).toBeDefined();
      }
    });
  });

  describe('Schema Consistency', () => {
    it('should have consistent structure across all schemas', () => {
      const schemas = Object.values(SubAgentToolSchemas);

      schemas.forEach((schema) => {
        // All schemas must have these fields
        expect(schema.name).toBeDefined();
        expect(typeof schema.name).toBe('string');
        expect(schema.description).toBeDefined();
        expect(typeof schema.description).toBe('string');
        expect(schema.parameters).toBeDefined();
        expect(schema.parameters.type).toBe('object');
        expect(schema.parameters.properties).toBeDefined();
      });
    });

    it('should have unique names', () => {
      const schemas = Object.values(SubAgentToolSchemas);
      const names = schemas.map((s) => s.name);
      const uniqueNames = new Set(names);
      expect(uniqueNames.size).toBe(names.length);
    });

    it('should have matching keys and names', () => {
      Object.entries(SubAgentToolSchemas).forEach(([key, schema]) => {
        expect(schema.name).toBe(key);
      });
    });
  });

  describe('Documentation Quality', () => {
    it('should have meaningful descriptions for all schemas', () => {
      Object.values(SubAgentToolSchemas).forEach((schema) => {
        expect(schema.description.length).toBeGreaterThan(50);
        expect(schema.description).not.toContain('TODO');
        expect(schema.description).not.toContain('FIXME');
      });
    });

    it('should have descriptions for all parameters', () => {
      Object.values(SubAgentToolSchemas).forEach((schema) => {
        const properties = schema.parameters.properties;

        Object.entries(properties).forEach(([paramName, paramDef]) => {
          expect(paramDef.description).toBeDefined();
          expect(paramDef.description.length).toBeGreaterThan(10);
        });
      });
    });

    it('should document enums clearly', () => {
      // cleanup enum
      const cleanupParam = SessionsSpawnToolSchema.parameters.properties.cleanup;
      expect(cleanupParam.description).toContain('delete');
      expect(cleanupParam.description).toContain('keep');

      // contextStrategy enum
      const strategyParam =
        SessionsForkToolSchema.parameters.properties.contextStrategy;
      expect(strategyParam.description).toContain('full');
      expect(strategyParam.description).toContain('recent');
      expect(strategyParam.description).toContain('summary');
    });

    it('should document default values', () => {
      const cleanupParam = SessionsSpawnToolSchema.parameters.properties.cleanup;
      expect(cleanupParam.description.toLowerCase()).toContain('default');

      const timeoutParam = SessionsSpawnToolSchema.parameters.properties.timeout;
      expect(timeoutParam.description.toLowerCase()).toContain('default');

      const strategyParam =
        SessionsForkToolSchema.parameters.properties.contextStrategy;
      expect(strategyParam.description.toLowerCase()).toContain('default');
    });
  });
});
