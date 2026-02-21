import { PluginVersion } from '../../../src/plugins/domain/value-objects/PluginVersion.js';

describe('PluginVersion', () => {
  describe('parse', () => {
    it('should parse valid semver version', () => {
      const result = PluginVersion.parse('1.2.3');

      expect(result.isSuccess()).toBe(true);

      const version = result.getValue();
      expect(version.major).toBe(1);
      expect(version.minor).toBe(2);
      expect(version.patch).toBe(3);
    });

    it('should parse version with zeros', () => {
      const result = PluginVersion.parse('0.0.1');

      expect(result.isSuccess()).toBe(true);

      const version = result.getValue();
      expect(version.major).toBe(0);
      expect(version.minor).toBe(0);
      expect(version.patch).toBe(1);
    });

    it('should reject invalid version format', () => {
      const result = PluginVersion.parse('invalid-version');

      expect(result.isFailure()).toBe(true);
      expect(result.getError().message).toContain('Invalid version format');
    });

    it('should reject version with missing patch', () => {
      const result = PluginVersion.parse('1.2');

      expect(result.isFailure()).toBe(true);
    });

    it('should reject version with extra segments', () => {
      const result = PluginVersion.parse('1.2.3.4');

      expect(result.isFailure()).toBe(true);
    });

    it('should reject empty string', () => {
      const result = PluginVersion.parse('');

      expect(result.isFailure()).toBe(true);
    });
  });

  describe('isGreaterThan', () => {
    it('should return true when major version is greater', () => {
      const v1Result = PluginVersion.parse('2.0.0');
      const v2Result = PluginVersion.parse('1.5.0');

      const v1 = v1Result.getValue();
      const v2 = v2Result.getValue();

      expect(v1.isGreaterThan(v2)).toBe(true);
    });

    it('should return true when minor version is greater', () => {
      const v1Result = PluginVersion.parse('1.5.0');
      const v2Result = PluginVersion.parse('1.3.0');

      const v1 = v1Result.getValue();
      const v2 = v2Result.getValue();

      expect(v1.isGreaterThan(v2)).toBe(true);
    });

    it('should return true when patch version is greater', () => {
      const v1Result = PluginVersion.parse('1.0.5');
      const v2Result = PluginVersion.parse('1.0.3');

      const v1 = v1Result.getValue();
      const v2 = v2Result.getValue();

      expect(v1.isGreaterThan(v2)).toBe(true);
    });

    it('should return false when versions are equal', () => {
      const v1Result = PluginVersion.parse('1.0.0');
      const v2Result = PluginVersion.parse('1.0.0');

      const v1 = v1Result.getValue();
      const v2 = v2Result.getValue();

      expect(v1.isGreaterThan(v2)).toBe(false);
    });

    it('should return false when version is less', () => {
      const v1Result = PluginVersion.parse('1.0.0');
      const v2Result = PluginVersion.parse('2.0.0');

      const v1 = v1Result.getValue();
      const v2 = v2Result.getValue();

      expect(v1.isGreaterThan(v2)).toBe(false);
    });
  });

  describe('isLessThan', () => {
    it('should return true when version is less', () => {
      const v1Result = PluginVersion.parse('1.0.0');
      const v2Result = PluginVersion.parse('2.0.0');

      const v1 = v1Result.getValue();
      const v2 = v2Result.getValue();

      expect(v1.isLessThan(v2)).toBe(true);
    });

    it('should return false when versions are equal', () => {
      const v1Result = PluginVersion.parse('1.0.0');
      const v2Result = PluginVersion.parse('1.0.0');

      const v1 = v1Result.getValue();
      const v2 = v2Result.getValue();

      expect(v1.isLessThan(v2)).toBe(false);
    });

    it('should return false when version is greater', () => {
      const v1Result = PluginVersion.parse('2.0.0');
      const v2Result = PluginVersion.parse('1.0.0');

      const v1 = v1Result.getValue();
      const v2 = v2Result.getValue();

      expect(v1.isLessThan(v2)).toBe(false);
    });
  });

  describe('equals', () => {
    it('should return true when versions are equal', () => {
      const v1Result = PluginVersion.parse('1.0.0');
      const v2Result = PluginVersion.parse('1.0.0');

      const v1 = v1Result.getValue();
      const v2 = v2Result.getValue();

      expect(v1.equals(v2)).toBe(true);
    });

    it('should return false when major differs', () => {
      const v1Result = PluginVersion.parse('2.0.0');
      const v2Result = PluginVersion.parse('1.0.0');

      const v1 = v1Result.getValue();
      const v2 = v2Result.getValue();

      expect(v1.equals(v2)).toBe(false);
    });

    it('should return false when minor differs', () => {
      const v1Result = PluginVersion.parse('1.1.0');
      const v2Result = PluginVersion.parse('1.0.0');

      const v1 = v1Result.getValue();
      const v2 = v2Result.getValue();

      expect(v1.equals(v2)).toBe(false);
    });

    it('should return false when patch differs', () => {
      const v1Result = PluginVersion.parse('1.0.1');
      const v2Result = PluginVersion.parse('1.0.0');

      const v1 = v1Result.getValue();
      const v2 = v2Result.getValue();

      expect(v1.equals(v2)).toBe(false);
    });
  });

  describe('toString', () => {
    it('should return version string in semver format', () => {
      const result = PluginVersion.parse('1.2.3');
      const version = result.getValue();

      expect(version.toString()).toBe('1.2.3');
    });

    it('should handle zeros correctly', () => {
      const result = PluginVersion.parse('0.0.1');
      const version = result.getValue();

      expect(version.toString()).toBe('0.0.1');
    });
  });
});
