import { SpanExporter, ReadableSpan } from '@opentelemetry/sdk-trace-base';
import { ExportResult, ExportResultCode } from '@opentelemetry/core';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Custom span exporter that writes traces to a JSONL file
 * 
 * Each span is written as a single line of JSON, making it easy to:
 * - Stream large trace files
 * - Parse incrementally
 * - Grep/search with standard tools
 * 
 * File format: One JSON object per line (JSONL)
 * ```jsonl
 * {"traceId":"abc123","spanId":"span1","name":"operation",...}
 * {"traceId":"abc123","spanId":"span2","name":"sub-operation",...}
 * ```
 * 
 * @example
 * ```typescript
 * const exporter = new FileSpanExporter('/traces/traces.jsonl');
 * const provider = new NodeTracerProvider();
 * provider.addSpanProcessor(new SimpleSpanProcessor(exporter));
 * ```
 */
export class FileSpanExporter implements SpanExporter {
  constructor(private readonly filePath: string) {
    this.initialize();
  }

  /**
   * Initialize the file path
   * Creates parent directories if needed
   */
  private initialize(): void {
    const dir = path.dirname(this.filePath);
    
    // Ensure directory exists
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  /**
   * Export spans to file
   * 
   * Converts each span to JSON and writes one per line (JSONL format).
   * Uses synchronous writes to ensure spans are written immediately.
   * 
   * @param spans - Spans to export
   * @param resultCallback - Callback to report export result
   */
  export(
    spans: ReadableSpan[],
    resultCallback: (result: ExportResult) => void
  ): void {
    try {
      const lines: string[] = [];
      
      for (const span of spans) {
        const spanData = this.spanToJSON(span);
        lines.push(JSON.stringify(spanData));
      }

      // Write synchronously to ensure immediate export
      const content = lines.join('\n') + '\n';
      fs.appendFileSync(this.filePath, content, { encoding: 'utf-8' });

      resultCallback({ code: ExportResultCode.SUCCESS });
    } catch (error) {
      resultCallback({
        code: ExportResultCode.FAILED,
        error: error instanceof Error ? error : new Error(String(error)),
      });
    }
  }

  /**
   * Convert OpenTelemetry span to JSON-serializable object
   * 
   * @param span - OpenTelemetry span
   * @returns JSON-serializable span data
   */
  private spanToJSON(span: ReadableSpan): any {
    const spanContext = span.spanContext();
    
    // Calculate duration in milliseconds
    const startTimeMs = span.startTime[0] * 1000 + span.startTime[1] / 1000000;
    const endTimeMs = span.endTime[0] * 1000 + span.endTime[1] / 1000000;
    const duration = endTimeMs - startTimeMs;

    return {
      traceId: spanContext.traceId,
      spanId: spanContext.spanId,
      parentSpanId: span.parentSpanId,
      name: span.name,
      kind: span.kind,
      startTime: span.startTime,
      endTime: span.endTime,
      duration: duration,
      attributes: span.attributes,
      events: span.events.map(e => ({
        time: e.time,
        name: e.name,
        attributes: e.attributes || {},
      })),
      status: span.status,
      resource: span.resource.attributes,
    };
  }

  /**
   * Shutdown the exporter
   * No cleanup needed for synchronous file writes
   */
  async shutdown(): Promise<void> {
    return Promise.resolve();
  }

  /**
   * Force flush (no-op for file exporter, writes are synchronous)
   */
  async forceFlush(): Promise<void> {
    // File writes are synchronous, no need to flush
    return Promise.resolve();
  }
}
