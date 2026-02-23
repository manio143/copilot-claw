// Export infrastructure implementations
export { OpenTelemetryTracer } from './infrastructure/OpenTelemetryTracer.js';
export { FileSpanExporter } from './infrastructure/FileSpanExporter.js';
export { RedactingSpanExporter } from './infrastructure/RedactingSpanExporter.js';
export { FileLogger } from './infrastructure/FileLogger.js';
export { CompositeLogger } from './infrastructure/CompositeLogger.js';

// Export application services
export { SensitiveDataRedactor } from './application/SensitiveDataRedactor.js';
export { SessionCleaner } from './application/SessionCleaner.js';
export type { SessionCleanerConfig, CleanupResult } from './application/SessionCleaner.js';

// Export domain
export { SessionDirectory } from './domain/SessionDirectory.js';
export { SessionMetadata } from './domain/entities/SessionMetadata.js';
export type { SessionMetadataJSON, SessionStatus } from './domain/entities/SessionMetadata.js';
