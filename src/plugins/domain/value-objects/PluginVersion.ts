import { Result } from '../../../core/types/Result.js';
import { ValidationError } from '../../../core/errors/ValidationError.js';

/**
 * Value object representing a semantic version (semver).
 * 
 * Supports parsing, validation, and comparison of version strings
 * following the semver specification (major.minor.patch).
 * 
 * @example
 * ```typescript
 * const v1 = PluginVersion.parse('1.2.3');
 * const v2 = PluginVersion.parse('2.0.0');
 * 
 * if (v1.isSuccess() && v2.isSuccess()) {
 *   const version1 = v1.getValue();
 *   const version2 = v2.getValue();
 *   
 *   console.log(version2.isGreaterThan(version1)); // true
 *   console.log(version1.toString()); // "1.2.3"
 * }
 * ```
 */
export class PluginVersion {
  private constructor(
    public readonly major: number,
    public readonly minor: number,
    public readonly patch: number
  ) {}

  /**
   * Parse a semver version string
   * 
   * @param versionString - Version string in format "major.minor.patch"
   * @returns Result containing PluginVersion or validation error
   */
  static parse(versionString: string): Result<PluginVersion, ValidationError> {
    const semverRegex = /^(\d+)\.(\d+)\.(\d+)$/;
    const match = versionString.match(semverRegex);

    if (!match) {
      return Result.fail(
        new ValidationError(
          'INVALID_VERSION_FORMAT',
          `Invalid version format: "${versionString}". Expected format: major.minor.patch (e.g., "1.0.0")`,
          { versionString }
        )
      );
    }

    const major = parseInt(match[1], 10);
    const minor = parseInt(match[2], 10);
    const patch = parseInt(match[3], 10);

    return Result.ok(new PluginVersion(major, minor, patch));
  }

  /**
   * Check if this version is greater than another
   * 
   * @param other - Version to compare with
   * @returns True if this version is greater
   */
  isGreaterThan(other: PluginVersion): boolean {
    if (this.major !== other.major) {
      return this.major > other.major;
    }
    if (this.minor !== other.minor) {
      return this.minor > other.minor;
    }
    return this.patch > other.patch;
  }

  /**
   * Check if this version is less than another
   * 
   * @param other - Version to compare with
   * @returns True if this version is less
   */
  isLessThan(other: PluginVersion): boolean {
    return !this.equals(other) && !this.isGreaterThan(other);
  }

  /**
   * Check if this version equals another
   * 
   * @param other - Version to compare with
   * @returns True if versions are equal
   */
  equals(other: PluginVersion): boolean {
    return (
      this.major === other.major &&
      this.minor === other.minor &&
      this.patch === other.patch
    );
  }

  /**
   * Get string representation in semver format
   * 
   * @returns Version string (e.g., "1.2.3")
   */
  toString(): string {
    return `${this.major}.${this.minor}.${this.patch}`;
  }
}
