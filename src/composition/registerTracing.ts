/**
 * Register tracing services (OpenTelemetry tracer with file exporter)
 */

import path from 'path';
import { Container, Tokens } from './Container';
import { ITracer } from '../core/interfaces/ITracer';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths';
import { OpenTelemetryTracer } from '../tracing/infrastructure/OpenTelemetryTracer';
import { FileSpanExporter } from '../tracing/infrastructure/FileSpanExporter';

/**
 * Register tracing services in DI container
 */
export function registerTracing(): void {
  // Get platform paths to determine trace file location
  const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
  const tracesDir = platformPaths.getTracesDir();
  const traceFile = path.join(tracesDir, `traces-${Date.now()}.jsonl`);

  // Create file exporter
  const exporter = new FileSpanExporter(traceFile);

  // Create tracer with OpenTelemetry
  const tracer = new OpenTelemetryTracer('openclaw-lite', exporter);

  // Register as singleton
  Container.registerInstance<ITracer>(Tokens.ITracer, tracer);
}
