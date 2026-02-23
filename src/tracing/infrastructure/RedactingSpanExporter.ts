/**
 * RedactingSpanExporter — wraps a SpanExporter and redacts all string attribute values.
 */

import { SpanExporter, ReadableSpan } from '@opentelemetry/sdk-trace-base';
import { ExportResult } from '@opentelemetry/core';
import { SensitiveDataRedactor } from '../application/SensitiveDataRedactor.js';

export class RedactingSpanExporter implements SpanExporter {
  constructor(private readonly inner: SpanExporter) {}

  export(spans: ReadableSpan[], resultCallback: (result: ExportResult) => void): void {
    const redacted = spans.map(span => this.redactSpan(span));
    this.inner.export(redacted, resultCallback);
  }

  async shutdown(): Promise<void> {
    return this.inner.shutdown();
  }

  async forceFlush?(): Promise<void> {
    if (this.inner.forceFlush) {
      return this.inner.forceFlush();
    }
  }

  private redactSpan(span: ReadableSpan): ReadableSpan {
    const redactedAttributes: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(span.attributes)) {
      redactedAttributes[key] = typeof value === 'string'
        ? SensitiveDataRedactor.redact(value)
        : value;
    }

    // Create a proxy that overrides attributes
    return new Proxy(span, {
      get(target, prop, receiver) {
        if (prop === 'attributes') return redactedAttributes;
        // eslint-disable-next-line @typescript-eslint/no-unsafe-return
        return Reflect.get(target, prop, receiver);
      },
    });
  }
}
