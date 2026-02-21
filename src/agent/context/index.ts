/**
 * Context management system exports
 * 
 * PBI-2.2: Context Management & Compaction
 * Tasks 2.2.1, 2.2.2, 2.2.3, 2.2.4, 2.2.5, 2.2.6
 */

export { SmartCompactionSession } from './SmartCompactionSession.js';
export { MemoryExtractor } from './MemoryExtractor.js';
export { MemoryFileWriter } from './MemoryFileWriter.js';
export {
  ContextMonitor,
  ContextWarningEvent,
  ContextUrgentEvent,
  type ContextStats,
  type ContextWarningPayload,
  type ContextMonitorOptions,
} from './ContextMonitor.js';
export {
  CheckpointManager,
  CheckpointSavedEvent,
  CheckpointRestoredEvent,
  type SessionState,
  type CheckpointSavedPayload,
  type CheckpointRestoredPayload,
  type CheckpointOptions,
} from './CheckpointManager.js';

export {
  SessionConfig,
  SessionEvent,
  ContextEvents,
  Message,
  ExtractedMemory,
  CompactionResult,
} from './types.js';

export {
  CompactionStartedEvent,
  CompactionCompleteEvent,
  CompactionTriggeredEvent,
  MemoryExtractedEvent,
  MemoryWrittenEvent,
  SessionCreatedEvent,
  CompactionStartedPayload,
  CompactionCompletePayload,
  CompactionTriggeredPayload,
  MemoryExtractedPayload,
  MemoryWrittenPayload,
  SessionCreatedPayload,
} from './events.js';
