/**
 * Memory Profiler Helper
 * 
 * Tracks heap memory usage to detect memory leaks in tests.
 * Used primarily for plugin hot-reload testing to ensure old
 * plugin instances are properly garbage collected.
 * 
 * @example
 * ```typescript
 * const profiler = new MemoryProfiler();
 * 
 * const snapshot1 = profiler.takeSnapshot();
 * // ... do some work ...
 * const snapshot2 = profiler.takeSnapshot();
 * 
 * const leakDetected = profiler.detectLeak(snapshot1, snapshot2);
 * ```
 */

export interface MemorySnapshot {
  heapUsed: number;
  heapTotal: number;
  external: number;
  arrayBuffers: number;
  timestamp: number;
}

export interface MemoryLeakReport {
  leaked: boolean;
  growthBytes: number;
  growthPercent: number;
  snapshot1: MemorySnapshot;
  snapshot2: MemorySnapshot;
}

export class MemoryProfiler {
  private readonly leakThresholdPercent = 10; // 10% growth considered a leak

  /**
   * Take a snapshot of current memory usage
   * 
   * Forces garbage collection if exposed (--expose-gc flag)
   * to get accurate baseline measurements.
   */
  takeSnapshot(): MemorySnapshot {
    // Force GC if available
    if (global.gc) {
      global.gc();
    }

    const memUsage = process.memoryUsage();

    return {
      heapUsed: memUsage.heapUsed,
      heapTotal: memUsage.heapTotal,
      external: memUsage.external,
      arrayBuffers: memUsage.arrayBuffers,
      timestamp: Date.now()
    };
  }

  /**
   * Detect memory leak between two snapshots
   * 
   * Returns true if heap usage grew by more than threshold percentage
   * after garbage collection.
   * 
   * @param before - Snapshot taken before operation
   * @param after - Snapshot taken after operation
   * @param customThreshold - Custom leak threshold percentage (default: 10%)
   */
  detectLeak(
    before: MemorySnapshot,
    after: MemorySnapshot,
    customThreshold?: number
  ): MemoryLeakReport {
    const threshold = customThreshold ?? this.leakThresholdPercent;
    const growthBytes = after.heapUsed - before.heapUsed;
    const growthPercent = (growthBytes / before.heapUsed) * 100;

    return {
      leaked: growthPercent > threshold,
      growthBytes,
      growthPercent,
      snapshot1: before,
      snapshot2: after
    };
  }

  /**
   * Format memory snapshot for logging
   */
  formatSnapshot(snapshot: MemorySnapshot): string {
    const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(2);

    return `Heap: ${mb(snapshot.heapUsed)}MB / ${mb(snapshot.heapTotal)}MB | External: ${mb(snapshot.external)}MB`;
  }

  /**
   * Format leak report for logging
   */
  formatLeakReport(report: MemoryLeakReport): string {
    const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(2);

    return [
      `Memory Leak ${report.leaked ? 'DETECTED' : 'NOT DETECTED'}`,
      `Growth: ${mb(report.growthBytes)}MB (${report.growthPercent.toFixed(2)}%)`,
      `Before: ${this.formatSnapshot(report.snapshot1)}`,
      `After: ${this.formatSnapshot(report.snapshot2)}`
    ].join('\n');
  }

  /**
   * Run operation multiple times and check for memory leaks
   * 
   * Useful for detecting leaks in operations that should be idempotent
   * (e.g., plugin reload).
   * 
   * @param operation - Async operation to test
   * @param iterations - Number of times to run operation (default: 100)
   * @param warmupRuns - Number of warmup runs to skip (default: 5)
   */
  async profileOperation(
    operation: () => Promise<void>,
    iterations = 100,
    warmupRuns = 5
  ): Promise<MemoryLeakReport> {
    // Warmup phase (allow JIT optimization)
    for (let i = 0; i < warmupRuns; i++) {
      await operation();
    }

    // Take baseline snapshot
    const baseline = this.takeSnapshot();

    // Run operation multiple times
    for (let i = 0; i < iterations; i++) {
      await operation();
    }

    // Take final snapshot
    const final = this.takeSnapshot();

    return this.detectLeak(baseline, final);
  }
}
