// Export infrastructure implementations
export { OpenTelemetryTracer } from './infrastructure/OpenTelemetryTracer.js';
export { FileSpanExporter } from './infrastructure/FileSpanExporter.js';

// Export domain
export { SessionDirectory } from './domain/SessionDirectory.js';
export { SessionMetadata } from './domain/entities/SessionMetadata.js';
export type { SessionMetadataJSON, SessionStatus } from './domain/entities/SessionMetadata.js';
