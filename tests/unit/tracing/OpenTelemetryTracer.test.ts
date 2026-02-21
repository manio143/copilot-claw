import { OpenTelemetryTracer } from '../../../src/tracing/infrastructure/OpenTelemetryTracer.js';
import { FileSpanExporter } from '../../../src/tracing/infrastructure/FileSpanExporter.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('OpenTelemetryTracer', () => {
  let tempDir: string;
  let traceFile: string;
  let tracer: OpenTelemetryTracer;

  beforeEach(() => {
    // Create temp directory for trace files
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openclaw-traces-'));
    traceFile = path.join(tempDir, 'traces.jsonl');

    const exporter = new FileSpanExporter(traceFile);
    tracer = new OpenTelemetryTracer('test-service', exporter);
  });

  afterEach(async () => {
    // Shutdown tracer to clean up OpenTelemetry state
    if (tracer) {
      await tracer.shutdown();
    }
    
    // Clean up temp directory
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('Basic Span Creation', () => {
    it('should create span and execute function', async () => {
      let executed = false;

      await tracer.span('test-operation', async () => {
        executed = true;
      });

      expect(executed).toBe(true);
    });

    it('should return function result', async () => {
      const result = await tracer.span('test-operation', async () => {
        return 42;
      });

      expect(result).toBe(42);
    });

    it('should work with synchronous functions', async () => {
      const result = await tracer.span('sync-operation', () => {
        return 'sync-result';
      });

      expect(result).toBe('sync-result');
    });
  });

  describe('Span Attributes', () => {
    it('should record string attributes', async () => {
      await tracer.span('test-span', async (span) => {
        span.setAttribute('key', 'value');
      });

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      expect(spans.length).toBeGreaterThan(0);
      expect(spans[0].attributes.key).toBe('value');
    });

    it('should record number attributes', async () => {
      await tracer.span('test-span', async (span) => {
        span.setAttribute('count', 123);
        span.setAttribute('ratio', 0.5);
      });

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      expect(spans[0].attributes.count).toBe(123);
      expect(spans[0].attributes.ratio).toBe(0.5);
    });

    it('should record boolean attributes', async () => {
      await tracer.span('test-span', async (span) => {
        span.setAttribute('success', true);
        span.setAttribute('failed', false);
      });

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      expect(spans[0].attributes.success).toBe(true);
      expect(spans[0].attributes.failed).toBe(false);
    });

    it('should record multiple attributes', async () => {
      await tracer.span('test-span', async (span) => {
        span.setAttribute('attr1', 'value1');
        span.setAttribute('attr2', 'value2');
        span.setAttribute('attr3', 'value3');
      });

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      expect(spans[0].attributes.attr1).toBe('value1');
      expect(spans[0].attributes.attr2).toBe('value2');
      expect(spans[0].attributes.attr3).toBe('value3');
    });
  });

  describe('Span Events', () => {
    it('should record events without attributes', async () => {
      await tracer.span('test-span', async (span) => {
        span.addEvent('event-1');
      });

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      expect(spans[0].events).toHaveLength(1);
      expect(spans[0].events[0].name).toBe('event-1');
    });

    it('should record events with attributes', async () => {
      await tracer.span('test-span', async (span) => {
        span.addEvent('event-1', { detail: 'test-detail', count: 5 });
      });

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      expect(spans[0].events[0].attributes.detail).toBe('test-detail');
      expect(spans[0].events[0].attributes.count).toBe(5);
    });

    it('should record multiple events', async () => {
      await tracer.span('test-span', async (span) => {
        span.addEvent('event-1');
        span.addEvent('event-2');
        span.addEvent('event-3');
      });

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      expect(spans[0].events).toHaveLength(3);
      expect(spans[0].events[0].name).toBe('event-1');
      expect(spans[0].events[1].name).toBe('event-2');
      expect(spans[0].events[2].name).toBe('event-3');
    });
  });

  describe('Span Status', () => {
    it('should set status to ok on success', async () => {
      await tracer.span('test-span', async (span) => {
        span.setStatus('ok');
      });

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      expect(spans[0].status.code).toBe(1); // SpanStatusCode.OK
    });

    it('should set status to error with message', async () => {
      await tracer.span('test-span', async (span) => {
        span.setStatus('error', 'Something went wrong');
      });

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      expect(spans[0].status.code).toBe(2); // SpanStatusCode.ERROR
      expect(spans[0].status.message).toBe('Something went wrong');
    });

    it('should automatically set error status when function throws', async () => {
      try {
        await tracer.span('test-span', async () => {
          throw new Error('Test error');
        });
      } catch (e) {
        // Expected
      }

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      expect(spans[0].status.code).toBe(2); // SpanStatusCode.ERROR
    });

    it('should re-throw errors after recording', async () => {
      const testError = new Error('Test error');

      await expect(
        tracer.span('test-span', async () => {
          throw testError;
        })
      ).rejects.toThrow('Test error');
    });
  });

  describe('Nested Spans (Child Spans)', () => {
    it('should create child span within parent span', async () => {
      await tracer.span('parent-span', async (parentSpan) => {
        parentSpan.setAttribute('level', 'parent');

        await tracer.childSpan('child-span', async (childSpan) => {
          childSpan.setAttribute('level', 'child');
        });
      });

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      
      // Should have 2 spans (parent and child)
      expect(spans.length).toBe(2);

      const parentSpan = spans.find(s => s.attributes.level === 'parent');
      const childSpan = spans.find(s => s.attributes.level === 'child');

      expect(parentSpan).toBeDefined();
      expect(childSpan).toBeDefined();
    });

    it('should support multiple levels of nesting', async () => {
      await tracer.span('level-1', async () => {
        await tracer.childSpan('level-2', async () => {
          await tracer.childSpan('level-3', async (span) => {
            span.setAttribute('depth', 3);
          });
        });
      });

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      expect(spans.length).toBe(3);
    });
  });

  describe('Multiple Sequential Spans', () => {
    it('should create independent spans', async () => {
      await tracer.span('span-1', async (span) => {
        span.setAttribute('id', 1);
      });

      await tracer.span('span-2', async (span) => {
        span.setAttribute('id', 2);
      });

      await tracer.span('span-3', async (span) => {
        span.setAttribute('id', 3);
      });

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      expect(spans.length).toBe(3);

      const ids = spans.map(s => s.attributes.id);
      expect(ids).toContain(1);
      expect(ids).toContain(2);
      expect(ids).toContain(3);
    });
  });

  describe('Span Lifecycle', () => {
    it('should record span start and end times', async () => {
      await tracer.span('test-span', async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      expect(spans[0].startTime).toBeDefined();
      expect(spans[0].endTime).toBeDefined();
      expect(spans[0].duration).toBeGreaterThan(0);
    });

    it('should end span even if function throws', async () => {
      try {
        await tracer.span('test-span', async () => {
          throw new Error('Test');
        });
      } catch (e) {
        // Expected
      }

      await tracer.forceFlush();

      const spans = readSpansFromFile(traceFile);
      expect(spans[0].endTime).toBeDefined();
    });
  });
});

// Helper function to read spans from JSONL file
function readSpansFromFile(filePath: string): any[] {
  if (!fs.existsSync(filePath)) {
    return [];
  }

  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.trim().split('\n').filter(line => line.length > 0);
  return lines.map(line => JSON.parse(line));
}
