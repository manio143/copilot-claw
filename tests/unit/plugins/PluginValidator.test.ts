/**
 * PluginValidator Tests
 * 
 * Comprehensive tests for pure validation logic with 100% coverage goal.
 * Tests all validation rules and edge cases.
 */

import {
  validateManifest,
  isValidSemver,
  isValidPluginType,
  isValidToolType,
} from '../../../src/plugins/infrastructure/PluginValidator.js';

describe('PluginValidator', () => {
  describe('validateManifest', () => {
    describe('Valid Manifests', () => {
      it('should pass validation with all required fields', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(true);
        expect(result.issues).toHaveLength(0);
      });

      it('should pass validation with type field', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
          type: 'skill',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(true);
        expect(result.issues).toHaveLength(0);
      });

      it('should pass validation with optional fields', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
          description: 'Weather plugin',
          author: 'John Doe',
          license: 'MIT',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(true);
        expect(result.issues).toHaveLength(0);
      });

      it('should pass validation with valid tools', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
          tools: [
            {
              type: 'native',
              name: 'get_weather',
            },
          ],
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(true);
        expect(result.issues).toHaveLength(0);
      });

      it('should pass validation with multiple tools', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
          tools: [
            {
              type: 'native',
              name: 'get_weather',
            },
            {
              type: 'script',
              name: 'fetch_forecast',
            },
          ],
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(true);
        expect(result.issues).toHaveLength(0);
      });

      it('should pass validation with version prerelease', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0-alpha.1',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(true);
        expect(result.issues).toHaveLength(0);
      });

      it('should pass validation with version build metadata', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0+20130313144700',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(true);
        expect(result.issues).toHaveLength(0);
      });
    });

    describe('Invalid Manifests - Root Level', () => {
      it('should fail when manifest is null', () => {
        const result = validateManifest(null);

        expect(result.valid).toBe(false);
        expect(result.issues).toHaveLength(1);
        expect(result.issues[0].field).toBe('root');
        expect(result.issues[0].message).toContain('Manifest must be an object');
      });

      it('should fail when manifest is undefined', () => {
        const result = validateManifest(undefined);

        expect(result.valid).toBe(false);
        expect(result.issues).toHaveLength(1);
        expect(result.issues[0].field).toBe('root');
        expect(result.issues[0].message).toContain('Manifest must be an object');
      });

      it('should fail when manifest is an array', () => {
        const result = validateManifest([]);

        expect(result.valid).toBe(false);
        expect(result.issues).toHaveLength(1);
        expect(result.issues[0].field).toBe('root');
        expect(result.issues[0].message).toContain('Manifest must be an object');
        expect(result.issues[0].context?.isArray).toBe(true);
      });

      it('should fail when manifest is a string', () => {
        const result = validateManifest('invalid');

        expect(result.valid).toBe(false);
        expect(result.issues).toHaveLength(1);
        expect(result.issues[0].field).toBe('root');
        expect(result.issues[0].message).toContain('Manifest must be an object');
      });

      it('should fail when manifest is a number', () => {
        const result = validateManifest(123);

        expect(result.valid).toBe(false);
        expect(result.issues).toHaveLength(1);
        expect(result.issues[0].field).toBe('root');
      });
    });

    describe('Invalid Manifests - Missing Required Fields', () => {
      it('should fail when name is missing', () => {
        const manifest = {
          version: '1.0.0',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'name',
            message: expect.stringContaining('required'),
          })
        );
      });

      it('should fail when version is missing', () => {
        const manifest = {
          name: 'weather',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'version',
            message: expect.stringContaining('required'),
          })
        );
      });

      it('should fail with multiple missing fields', () => {
        const manifest = {};

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toHaveLength(2);
        
        const fields = result.issues.map(issue => issue.field);
        expect(fields).toContain('name');
        expect(fields).toContain('version');
      });
    });

    describe('Invalid Manifests - Wrong Field Types', () => {
      it('should fail when name is not a string', () => {
        const manifest = {
          name: 123,
          version: '1.0.0',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'name',
            message: expect.stringContaining('must be a string'),
          })
        );
      });

      it('should fail when version is not a string', () => {
        const manifest = {
          name: 'weather',
          version: 1.0,
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'version',
            message: expect.stringContaining('must be a string'),
          })
        );
      });

      it('should fail when type is not a string', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
          type: 123,
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'type',
            message: expect.stringContaining('must be a string'),
          })
        );
      });
    });

    describe('Invalid Manifests - Invalid Version Format', () => {
      it('should fail when version is not semver - single number', () => {
        const manifest = {
          name: 'weather',
          version: '1',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'version',
            message: expect.stringContaining('valid semantic version'),
          })
        );
      });

      it('should fail when version is not semver - letters', () => {
        const manifest = {
          name: 'weather',
          version: 'abc',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'version',
            message: expect.stringContaining('valid semantic version'),
          })
        );
      });

      it('should fail when version has leading v', () => {
        const manifest = {
          name: 'weather',
          version: 'v1.0.0',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'version',
            message: expect.stringContaining('valid semantic version'),
          })
        );
      });

      it('should fail when version is incomplete', () => {
        const manifest = {
          name: 'weather',
          version: '1.0',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'version',
            message: expect.stringContaining('valid semantic version'),
          })
        );
      });
    });

    describe('Invalid Manifests - Invalid Type', () => {
      it('should fail when type is invalid', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
          type: 'invalid',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'type',
            message: expect.stringContaining('must be one of'),
          })
        );
        expect(result.issues[0].context?.validTypes).toEqual([
          'skill',
          'tool',
          'mcp',
          'hybrid',
        ]);
      });
    });

    describe('Invalid Manifests - Tools', () => {
      it('should fail when tools is not an array', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
          tools: 'invalid',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'tools',
            message: expect.stringContaining('must be an array'),
          })
        );
      });

      it('should fail when tool is missing type', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
          tools: [
            {
              name: 'get_weather',
            },
          ],
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'tools[0].type',
            message: expect.stringContaining('required'),
          })
        );
      });

      it('should fail when tool is missing name', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
          tools: [
            {
              type: 'native',
            },
          ],
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'tools[0].name',
            message: expect.stringContaining('required'),
          })
        );
      });

      it('should fail when tool type is invalid', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
          tools: [
            {
              type: 'invalid',
              name: 'get_weather',
            },
          ],
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'tools[0].type',
            message: expect.stringContaining('must be one of'),
          })
        );
      });

      it('should fail when tool type is not a string', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
          tools: [
            {
              type: 123,
              name: 'get_weather',
            },
          ],
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'tools[0].type',
            message: expect.stringContaining('must be a string'),
          })
        );
      });

      it('should fail when tool name is not a string', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
          tools: [
            {
              type: 'native',
              name: 123,
            },
          ],
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'tools[0].name',
            message: expect.stringContaining('must be a string'),
          })
        );
      });

      it('should fail when tool is not an object', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
          tools: ['invalid'],
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues).toContainEqual(
          expect.objectContaining({
            field: 'tools[0]',
            message: expect.stringContaining('must be an object'),
          })
        );
      });

      it('should validate multiple tools and collect all issues', () => {
        const manifest = {
          name: 'weather',
          version: '1.0.0',
          tools: [
            {
              // Missing both type and name
            },
            {
              type: 'invalid',
              // Missing name
            },
          ],
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues.length).toBeGreaterThanOrEqual(3);
        
        const fields = result.issues.map(issue => issue.field);
        expect(fields).toContain('tools[0].type');
        expect(fields).toContain('tools[0].name');
        expect(fields).toContain('tools[1].name');
      });
    });

    describe('Multiple Validation Errors', () => {
      it('should collect all validation issues', () => {
        const manifest = {
          version: 'invalid',
          type: 'invalid',
        };

        const result = validateManifest(manifest);

        expect(result.valid).toBe(false);
        expect(result.issues.length).toBeGreaterThanOrEqual(2);
        
        const fields = result.issues.map(issue => issue.field);
        expect(fields).toContain('name');
        expect(fields).toContain('version');
      });
    });
  });

  describe('isValidSemver', () => {
    it('should return true for valid semver versions', () => {
      expect(isValidSemver('1.0.0')).toBe(true);
      expect(isValidSemver('0.0.1')).toBe(true);
      expect(isValidSemver('1.2.3')).toBe(true);
      expect(isValidSemver('10.20.30')).toBe(true);
      expect(isValidSemver('1.0.0-alpha')).toBe(true);
      expect(isValidSemver('1.0.0-alpha.1')).toBe(true);
      expect(isValidSemver('1.0.0+20130313144700')).toBe(true);
      expect(isValidSemver('1.0.0-beta+exp.sha.5114f85')).toBe(true);
    });

    it('should return false for invalid semver versions', () => {
      expect(isValidSemver('1')).toBe(false);
      expect(isValidSemver('1.0')).toBe(false);
      expect(isValidSemver('v1.0.0')).toBe(false);
      expect(isValidSemver('abc')).toBe(false);
      expect(isValidSemver('1.0.0.0')).toBe(false);
    });
  });

  describe('isValidPluginType', () => {
    it('should return true for valid plugin types', () => {
      expect(isValidPluginType('skill')).toBe(true);
      expect(isValidPluginType('tool')).toBe(true);
      expect(isValidPluginType('mcp')).toBe(true);
      expect(isValidPluginType('hybrid')).toBe(true);
    });

    it('should return false for invalid plugin types', () => {
      expect(isValidPluginType('invalid')).toBe(false);
      expect(isValidPluginType('SKILL')).toBe(false);
      expect(isValidPluginType('')).toBe(false);
    });
  });

  describe('isValidToolType', () => {
    it('should return true for valid tool types', () => {
      expect(isValidToolType('native')).toBe(true);
      expect(isValidToolType('script')).toBe(true);
    });

    it('should return false for invalid tool types', () => {
      expect(isValidToolType('invalid')).toBe(false);
      expect(isValidToolType('NATIVE')).toBe(false);
      expect(isValidToolType('')).toBe(false);
    });
  });
});
