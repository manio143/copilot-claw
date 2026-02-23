/**
 * Tests for RedactingSpanExporter
 */

import { describe, it, expect, jest } from '@jest/globals';
import { RedactingSpanExporter } from '../../../src/tracing/infrastructure/RedactingSpanExporter.js';
import { SpanExporter, ReadableSpan } from '@opentelemetry/sdk-trace-base';
import { ExportResult, ExportResultCode } from '@opentelemetry/core';
import { SpanKind, SpanStatusCode } from '@opentelemetry/api';

function makeSpan(attributes: Record<string, string>): ReadableSpan {
  return {
    name: 'test-span',
    kind: SpanKind.INTERNAL,
    spanContext: () => ({ traceId: '1', spanId: '2', traceFlags: 1 }),
    parentSpanId: undefined,
    startTime: [0, 0],
    endTime: [1, 0],
    status: { code: SpanStatusCode.OK },
    attributes: { ...attributes },
    links: [],
    events: [],
    duration: [1, 0],
    ended: true,
    resource: { attributes: {} } as any,
    instrumentationLibrary: { name: 'test' },
    droppedAttributesCount: 0,
    droppedEventsCount: 0,
    droppedLinksCount: 0,
  } as unknown as ReadableSpan;
}

describe('RedactingSpanExporter', () => {
  it('redacts sensitive attribute values before passing to inner exporter', (done) => {
    let exportedSpans: ReadableSpan[] = [];
    const inner: SpanExporter = {
      export(spans, cb) {
        exportedSpans = spans;
        cb({ code: ExportResultCode.SUCCESS });
      },
      shutdown: async () => {},
    };

    const exporter = new RedactingSpanExporter(inner);
    const span = makeSpan({ 'auth.token': 'Bearer eyJabc123', 'user.name': 'Alice' });

    exporter.export([span], (result) => {
      expect(result.code).toBe(ExportResultCode.SUCCESS);
      expect(exportedSpans).toHaveLength(1);
      expect(exportedSpans[0].attributes['auth.token']).toBe('Bearer ***');
      expect(exportedSpans[0].attributes['user.name']).toBe('Alice');
      done();
    });
  });

  it('preserves non-string attribute values', (done) => {
    const inner: SpanExporter = {
      export(spans, cb) {
        expect(spans[0].attributes['count']).toBe(42);
        cb({ code: ExportResultCode.SUCCESS });
      },
      shutdown: async () => {},
    };

    const exporter = new RedactingSpanExporter(inner);
    const span = makeSpan({});
    (span as any).attributes.count = 42;

    exporter.export([span], () => done());
  });

  it('delegates shutdown to inner exporter', async () => {
    let shutdownCalled = false;
    const inner: SpanExporter = {
      export(_, cb) { cb({ code: ExportResultCode.SUCCESS }); },
      shutdown: async () => { shutdownCalled = true; },
    };

    const exporter = new RedactingSpanExporter(inner);
    await exporter.shutdown();
    expect(shutdownCalled).toBe(true);
  });

  it('delegates forceFlush to inner exporter', async () => {
    let flushCalled = false;
    const inner: SpanExporter = {
      export(_, cb) { cb({ code: ExportResultCode.SUCCESS }); },
      shutdown: async () => {},
      forceFlush: async () => { flushCalled = true; },
    };

    const exporter = new RedactingSpanExporter(inner);
    await exporter.forceFlush!();
    expect(flushCalled).toBe(true);
  });
});
