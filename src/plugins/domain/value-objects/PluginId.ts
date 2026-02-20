import { randomUUID } from 'crypto';

/**
 * Value object representing a unique plugin identifier.
 * 
 * Can be created from a string name or generated as a UUID.
 * Immutable and comparable for equality.
 * 
 * @example
 * ```typescript
 * // Create from name
 * const id1 = PluginId.create('weather-plugin');
 * 
 * // Generate UUID
 * const id2 = PluginId.generate();
 * 
 * // Check equality
 * if (id1.equals(id2)) {
 *   console.log('Same plugin');
 * }
 * ```
 */
export class PluginId {
  private constructor(public readonly value: string) {}

  /**
   * Create a PluginId from a string value
   * 
   * @param value - The plugin identifier string
   * @returns A new PluginId instance
   */
  static create(value: string): PluginId {
    return new PluginId(value);
  }

  /**
   * Generate a new random UUID-based PluginId
   * 
   * @returns A new PluginId with a UUID value
   */
  static generate(): PluginId {
    return new PluginId(randomUUID());
  }

  /**
   * Check if this PluginId equals another
   * 
   * @param other - The PluginId to compare with
   * @returns True if the values are equal
   */
  equals(other: PluginId): boolean {
    return this.value === other.value;
  }

  /**
   * Get string representation
   */
  toString(): string {
    return this.value;
  }
}
