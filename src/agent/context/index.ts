/**
 * Context management system exports
 * 
 * PBI-2.2: Context Management & Compaction
 * Tasks 2.2.1, 2.2.2, 2.2.3
 */

export { SmartCompactionSession } from './SmartCompactionSession.js';
export { MemoryExtractor } from './MemoryExtractor.js';
export { MemoryFileWriter } from './MemoryFileWriter.js';

export {
  SessionConfig,
  SessionEvent,
  ContextEvents,
  Message,
  ExtractedMemory,
} from './types.js';

export {
  CompactionStartedEvent,
  CompactionCompleteEvent,
  MemoryExtractedEvent,
  MemoryWrittenEvent,
  SessionCreatedEvent,
  CompactionStartedPayload,
  CompactionCompletePayload,
  MemoryExtractedPayload,
  MemoryWrittenPayload,
  SessionCreatedPayload,
} from './events.js';
