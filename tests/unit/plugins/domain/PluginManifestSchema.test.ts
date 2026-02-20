import { PluginManifestValidator } from '../../../../src/plugins/domain/PluginManifestSchema';

describe('PluginManifestValidator', () => {
  let validator: PluginManifestValidator;

  beforeEach(() => {
    validator = new PluginManifestValidator();
  });

  describe('validate', () => {
    it('should validate a valid minimal manifest', () => {
      const manifest = {
        name: 'test-plugin',
        version: '1.0.0',
      };

      const result = validator.validate(manifest);

      expect(result.isSuccess()).toBe(true);
      const validated = result.getValue();
      expect(validated.name).toBe('test-plugin');
      expect(validated.version).toBe('1.0.0');
    });

    it('should validate a complete manifest', () => {
      const manifest = {
        name: 'complete-plugin',
        version: '2.1.3',
        type: 'hybrid',
        description: 'A complete plugin',
        author: 'Test Author',
        license: 'MIT',
        skill: {
          instructions: 'SKILL.md',
          references: ['ref1.md', 'ref2.md'],
        },
        tools: [
          {
            type: 'native',
            name: 'tool1',
            description: 'Test tool',
            module: './tool.ts',
            export: 'testTool',
          },
        ],
        mcpServers: [
          {
            name: 'test-mcp',
            transport: 'stdio',
            command: ['node', 'server.js'],
            env: { KEY: 'value' },
          },
        ],
        dependencies: {
          axios: '^1.0.0',
        },
        configuration: {
          apiKey: 'test-key',
        },
      };

      const result = validator.validate(manifest);

      expect(result.isSuccess()).toBe(true);
      const validated = result.getValue();
      expect(validated.name).toBe('complete-plugin');
      expect(validated.tools).toHaveLength(1);
      expect(validated.mcpServers).toHaveLength(1);
    });

    it('should fail when name is missing', () => {
      const manifest = {
        version: '1.0.0',
      };

      const result = validator.validate(manifest);

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error.code).toBe('INVALID_PLUGIN_MANIFEST');
      expect(error.message).toContain('validation failed');
    });

    it('should fail when name is empty', () => {
      const manifest = {
        name: '',
        version: '1.0.0',
      };

      const result = validator.validate(manifest);

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error.context?.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: 'name',
            message: expect.stringContaining('empty'),
          }),
        ])
      );
    });

    it('should fail when version is missing', () => {
      const manifest = {
        name: 'test',
      };

      const result = validator.validate(manifest);

      expect(result.isFailure()).toBe(true);
    });

    it('should fail when version format is invalid', () => {
      const invalidVersions = [
        '1.0',       // Missing patch version
        '1',         // Missing minor and patch
        'v1.0.0',    // Prefix not allowed
        '1.0.0-beta', // Pre-release not supported in basic schema
        'latest',    // Not a version number
      ];

      for (const version of invalidVersions) {
        const manifest = {
          name: 'test',
          version,
        };

        const result = validator.validate(manifest);

        expect(result.isFailure()).toBe(true);
        const error = result.getError();
        expect(error.context?.errors).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              path: 'version',
            }),
          ])
        );
      }
    });

    it('should fail when type is invalid', () => {
      const manifest = {
        name: 'test',
        version: '1.0.0',
        type: 'invalid-type',
      };

      const result = validator.validate(manifest);

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error.context?.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: 'type',
          }),
        ])
      );
    });

    it('should accept valid plugin types', () => {
      const types = ['skill', 'native', 'mcp', 'hybrid'];

      for (const type of types) {
        const manifest = {
          name: 'test',
          version: '1.0.0',
          type,
        };

        const result = validator.validate(manifest);

        expect(result.isSuccess()).toBe(true);
      }
    });

    it('should fail when tool type is invalid', () => {
      const manifest = {
        name: 'test',
        version: '1.0.0',
        tools: [
          {
            type: 'invalid',
            name: 'tool1',
          },
        ],
      };

      const result = validator.validate(manifest);

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error.context?.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: expect.stringContaining('tools'),
          }),
        ])
      );
    });

    it('should fail when tool name is missing', () => {
      const manifest = {
        name: 'test',
        version: '1.0.0',
        tools: [
          {
            type: 'native',
          },
        ],
      };

      const result = validator.validate(manifest);

      expect(result.isFailure()).toBe(true);
    });

    it('should fail when MCP transport is invalid', () => {
      const manifest = {
        name: 'test',
        version: '1.0.0',
        mcpServers: [
          {
            name: 'mcp1',
            transport: 'invalid',
          },
        ],
      };

      const result = validator.validate(manifest);

      expect(result.isFailure()).toBe(true);
    });

    it('should allow extra fields (forward compatibility)', () => {
      const manifest = {
        name: 'test',
        version: '1.0.0',
        futureField: 'some value', // Extra field
        anotherField: { nested: 'data' },
      };

      const result = validator.validate(manifest);

      // Zod's .passthrough() mode allows extra fields
      // If using .strict(), this would fail
      expect(result.isSuccess()).toBe(true);
    });

    it('should provide clear error messages', () => {
      const manifest = {
        name: '',
        version: 'invalid',
        type: 'wrong',
      };

      const result = validator.validate(manifest);

      expect(result.isFailure()).toBe(true);
      const error = result.getError();
      expect(error.context?.errors).toBeDefined();
      const errors = error.context?.errors as any[];
      expect(errors.length).toBeGreaterThan(0);
      
      // Check that errors include path and message
      errors.forEach((err: any) => {
        expect(err).toHaveProperty('path');
        expect(err).toHaveProperty('message');
      });
    });
  });

  describe('isValid', () => {
    it('should return true for valid manifest', () => {
      const manifest = {
        name: 'test',
        version: '1.0.0',
      };

      expect(validator.isValid(manifest)).toBe(true);
    });

    it('should return false for invalid manifest', () => {
      const manifest = {
        name: '',
        version: '1.0.0',
      };

      expect(validator.isValid(manifest)).toBe(false);
    });
  });

  describe('validateOrThrow', () => {
    it('should return validated manifest for valid input', () => {
      const manifest = {
        name: 'test',
        version: '1.0.0',
      };

      const validated = validator.validateOrThrow(manifest);

      expect(validated.name).toBe('test');
      expect(validated.version).toBe('1.0.0');
    });

    it('should throw ValidationError for invalid input', () => {
      const manifest = {
        name: '',
        version: '1.0.0',
      };

      expect(() => validator.validateOrThrow(manifest)).toThrow();
    });
  });

  describe('edge cases', () => {
    it('should handle null input', () => {
      const result = validator.validate(null);

      expect(result.isFailure()).toBe(true);
    });

    it('should handle undefined input', () => {
      const result = validator.validate(undefined);

      expect(result.isFailure()).toBe(true);
    });

    it('should handle non-object input', () => {
      const result = validator.validate('not an object');

      expect(result.isFailure()).toBe(true);
    });

    it('should handle array input', () => {
      const result = validator.validate([]);

      expect(result.isFailure()).toBe(true);
    });
  });
});
