import { Span as OTelSpan, SpanStatusCode } from '@opentelemetry/api';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { Resource } from '@opentelemetry/resources';
import { SimpleSpanProcessor, SpanExporter } from '@opentelemetry/sdk-trace-base';
import { ITracer, ISpan } from '../../core/interfaces/ITracer';

/**
 * Wrapper for OpenTelemetry Span
 * Implements our ISpan interface for abstraction
 */
class SpanWrapper implements ISpan {
  constructor(private readonly otelSpan: OTelSpan) {}

  setAttribute(key: string, value: string | number | boolean): void {
    this.otelSpan.setAttribute(key, value);
  }

  addEvent(name: string, attributes?: Record<string, unknown>): void {
    // Cast to any to work around OpenTelemetry type strictness
    this.otelSpan.addEvent(name, attributes as any);
  }

  setStatus(status: 'ok' | 'error', message?: string): void {
    const code = status === 'ok' ? SpanStatusCode.OK : SpanStatusCode.ERROR;
    this.otelSpan.setStatus({ code, message });
  }

  end(): void {
    this.otelSpan.end();
  }
}

/**
 * OpenTelemetry-based tracer implementation
 * 
 * Wraps the OpenTelemetry SDK to provide distributed tracing with:
 * - Span creation and nesting
 * - Attribute and event recording
 * - Automatic error handling
 * - File-based trace export
 * 
 * This implementation provides production-ready observability for debugging
 * complex agent operations (tool calls, sub-agents, memory operations, etc).
 * 
 * @example
 * ```typescript
 * const exporter = new FileSpanExporter('/traces/traces.jsonl');
 * const tracer = new OpenTelemetryTracer('openclaw-lite', exporter);
 * 
 * await tracer.span('plugin.load', async (span) => {
 *   span.setAttribute('plugin.name', 'weather');
 *   const plugin = await loadPlugin(path);
 *   span.setStatus('ok');
 *   return plugin;
 * });
 * ```
 */
export class OpenTelemetryTracer implements ITracer {
  private readonly provider: NodeTracerProvider;
  private readonly tracer: any;

  /**
   * Create a new OpenTelemetry tracer
   * 
   * @param serviceName - Service name for trace attribution
   * @param exporter - Span exporter (e.g., FileSpanExporter)
   */
  constructor(serviceName: string, exporter: SpanExporter) {
    // Create provider with resource attributes
    this.provider = new NodeTracerProvider({
      resource: new Resource({
        'service.name': serviceName,
        'service.version': '0.1.0',
      }),
    });

    // Add span processor with exporter
    this.provider.addSpanProcessor(new SimpleSpanProcessor(exporter));

    // Note: We don't call provider.register() to avoid global state issues in tests
    // Instead, we use the provider's tracer directly
    this.tracer = this.provider.getTracer(serviceName, '0.1.0');
  }

  /**
   * Create a new span and execute a function within its context
   * 
   * The span automatically:
   * - Ends when the function completes
   * - Sets error status if function throws (unless manually set)
   * - Re-throws errors after recording
   * 
   * @param name - Span name describing the operation
   * @param fn - Function to execute within the span
   * @returns The function's return value
   */
  async span<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
    return await this.tracer.startActiveSpan(name, async (otelSpan: OTelSpan) => {
      const span = new SpanWrapper(otelSpan);
      let statusSetManually = false;

      // Wrap setStatus to track manual status setting
      const originalSetStatus = span.setStatus.bind(span);
      span.setStatus = (status: 'ok' | 'error', message?: string) => {
        statusSetManually = true;
        originalSetStatus(status, message);
      };

      try {
        const result = await fn(span);
        
        // Only set ok status if not already set manually
        if (!statusSetManually) {
          originalSetStatus('ok');
        }
        
        return result;
      } catch (error) {
        // Only set error status if not already set manually
        if (!statusSetManually) {
          originalSetStatus(
            'error',
            error instanceof Error ? error.message : 'Unknown error'
          );
        }
        throw error;
      } finally {
        span.end();
      }
    });
  }

  /**
   * Create a child span within the current active span context
   * 
   * Child spans inherit the trace context from their parent, enabling
   * distributed tracing across nested operations.
   * 
   * @param name - Span name describing the operation
   * @param fn - Function to execute within the child span
   * @returns The function's return value
   */
  async childSpan<T>(name: string, fn: (span: ISpan) => T | Promise<T>): Promise<T> {
    // Create span within current context (automatically becomes child)
    return this.span(name, fn);
  }

  /**
   * Force flush all pending spans
   * Ensures all spans are exported before continuing
   */
  async forceFlush(): Promise<void> {
    await this.provider.forceFlush();
  }

  /**
   * Shutdown the tracer
   * Flushes pending spans and closes exporters
   */
  async shutdown(): Promise<void> {
    await this.provider.shutdown();
  }
}
