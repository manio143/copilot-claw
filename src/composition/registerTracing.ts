/**
 * Register tracing services (OpenTelemetry tracer with file exporter)
 * 
 * Creates a per-session directory containing:
 * - spans.jsonl — OTel trace spans
 * - log.jsonl — structured JSON logs (added by registerLogging)
 * - session.json — session metadata
 */

import { randomUUID } from 'crypto';
import { Container, Tokens } from './Container.js';
import { ITracer } from '../core/interfaces/ITracer.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { IPlatformPaths } from '../core/interfaces/IPlatformPaths.js';
import { AppConfig } from '../core/config/AppConfig.js';
import { OpenTelemetryTracer } from '../tracing/infrastructure/OpenTelemetryTracer.js';
import { FileSpanExporter } from '../tracing/infrastructure/FileSpanExporter.js';
import { RedactingSpanExporter } from '../tracing/infrastructure/RedactingSpanExporter.js';
import { FileLogger } from '../tracing/infrastructure/FileLogger.js';
import { CompositeLogger } from '../tracing/infrastructure/CompositeLogger.js';
import { SessionDirectory } from '../tracing/domain/SessionDirectory.js';
import { SessionMetadata } from '../tracing/domain/entities/SessionMetadata.js';

/**
 * Register tracing services in DI container
 * 
 * @param customSessionsDir - Optional custom sessions directory (for test isolation)
 */
export async function registerTracing(customSessionsDir?: string): Promise<void> {
  const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
  
  let samplingRate = 1.0;
  try {
    const appConfig = Container.resolve<AppConfig>(Tokens.AppConfig);
    samplingRate = appConfig.tracing?.samplingRate ?? 1.0;
  } catch {
    samplingRate = 1.0;
  }
  
  // Create per-session directory
  const sessionsDir = customSessionsDir || platformPaths.getSessionsDir();
  const sessionId = randomUUID();
  const sessionDir = await SessionDirectory.create(sessionsDir, sessionId, new Date());

  // Create file exporter with redaction, pointing at session's spans.jsonl
  const fileExporter = new FileSpanExporter(sessionDir.spansFile);
  const exporter = new RedactingSpanExporter(fileExporter);
  const tracer = new OpenTelemetryTracer('openclaw-lite', exporter, samplingRate);

  // Create session metadata (written to session.json at start and end)
  let model = 'unknown';
  try {
    const appConfig = Container.resolve<AppConfig>(Tokens.AppConfig);
    model = appConfig.agent?.model?.defaultModel ?? 'unknown';
  } catch { /* not registered yet */ }
  
  const metadata = SessionMetadata.start(sessionId, model);
  await metadata.writeTo(sessionDir.metadataFile);

  // Register in container
  Container.registerInstance<ITracer>(Tokens.ITracer, tracer);
  Container.registerInstance<SessionDirectory>(Tokens.SessionDirectory, sessionDir);
  Container.registerInstance<SessionMetadata>(Tokens.SessionMetadata, metadata);

  // Upgrade ILogger to composite (console + file) — console logger was registered in registerCore()
  const consoleLogger = Container.resolve<ILogger>(Tokens.ILogger);
  const fileLogger = new FileLogger(sessionDir.logFile);
  const compositeLogger = new CompositeLogger([consoleLogger, fileLogger]);
  Container.registerInstance<ILogger>(Tokens.ILogger, compositeLogger);
}
