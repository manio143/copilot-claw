/**
 * Register tracing services (OpenTelemetry tracer with file exporter)
 */

import path from 'path';
import { Container, Tokens } from './Container.js';
import { ITracer } from '../core/interfaces/ITracer.js';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths.js';
import { AppConfig } from '../core/config/AppConfig.js';
import { OpenTelemetryTracer } from '../tracing/infrastructure/OpenTelemetryTracer.js';
import { FileSpanExporter } from '../tracing/infrastructure/FileSpanExporter.js';

/**
 * Register tracing services in DI container
 * 
 * @param customTracesDir - Optional custom traces directory (for test isolation)
 *                          If not provided, uses default platform traces directory
 */
export function registerTracing(customTracesDir?: string): void {
  // Get platform paths to determine trace file location
  const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
  
  // Get app config to read sampling rate (fallback to 1.0 if not registered, e.g., in tests)
  let samplingRate = 1.0;
  try {
    const appConfig = Container.resolve<AppConfig>(Tokens.AppConfig);
    samplingRate = appConfig.tracing?.samplingRate ?? 1.0;
  } catch (error) {
    // AppConfig not registered yet (e.g., in unit tests) - use default
    samplingRate = 1.0;
  }
  
  // Use custom directory if provided, otherwise default
  const tracesDir = customTracesDir || platformPaths.getTracesDir();
  
  // Create isolated trace file with unique timestamp
  const traceFile = path.join(tracesDir, `traces-${Date.now()}.jsonl`);

  // Create file exporter
  const exporter = new FileSpanExporter(traceFile);

  // Create tracer with OpenTelemetry and configured sampling rate
  const tracer = new OpenTelemetryTracer('openclaw-lite', exporter, samplingRate);

  // Register as singleton
  Container.registerInstance<ITracer>(Tokens.ITracer, tracer);
}
