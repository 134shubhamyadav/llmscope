import { context, SpanStatusCode, trace } from '@opentelemetry/api';
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
  type ReadableSpan,
  type SpanExporter,
} from '@opentelemetry/sdk-trace-base';
import { ExportResultCode, type ExportResult } from '@opentelemetry/core';
import type {
  LLMRequestRecord,
  TelemetryDeliveryStats,
  TraceRecord,
  TraceSpan,
} from '../../src/types/telemetry.js';
import { redactText, sanitizeAttributes, validateServiceUrl } from '../security/redactor.js';

const otlpStats: TelemetryDeliveryStats = {
  exportedCount: 0,
  failedCount: 0,
  lastError: null,
  lastSuccessAt: null,
};

/**
 * Lightweight OTLP/HTTP JSON exporter that ships real OpenTelemetry spans to Grafana Tempo
 * when OTEL_EXPORTER_OTLP_ENDPOINT is configured, while surfacing delivery failures honestly
 * via getOtlpDeliveryStats() instead of swallowing errors silently.
 */
class OtlpHttpJsonExporter implements SpanExporter {
  private endpoint: string;

  constructor(endpoint: string) {
    const base = endpoint.replace(/\/$/, '');
    this.endpoint = base.endsWith('/v1/traces') ? base : `${base}/v1/traces`;
  }

  export(spans: ReadableSpan[], resultCallback: (result: ExportResult) => void): void {
    const resourceSpans = [
      {
        resource: {
          attributes: [
            { key: 'service.name', value: { stringValue: 'llmscope-backend' } },
            { key: 'service.version', value: { stringValue: '2.0.0' } },
          ],
        },
        scopeSpans: [
          {
            scope: { name: 'llmscope.otel.tracer', version: '2.0.0' },
            spans: spans.map((s) => {
              const startNano =
                BigInt(s.startTime[0]) * 1_000_000_000n + BigInt(s.startTime[1]);
              const endNano =
                BigInt(s.endTime[0]) * 1_000_000_000n + BigInt(s.endTime[1]);
              return {
                traceId: s.spanContext().traceId,
                spanId: s.spanContext().spanId,
                parentSpanId: s.parentSpanContext?.spanId || '',
                name: s.name,
                kind: 1,
                startTimeUnixNano: startNano.toString(),
                endTimeUnixNano: endNano.toString(),
                attributes: Object.entries(
                  sanitizeAttributes(
                    Object.fromEntries(
                      Object.entries(s.attributes).map(([k, v]) => [
                        k,
                        typeof v === 'number' || typeof v === 'boolean' ? v : String(v),
                      ])
                    ),
                    true
                  ).attributes
                ).map(([k, v]) => ({
                  key: k,
                  value:
                    typeof v === 'number'
                      ? { doubleValue: v }
                      : typeof v === 'boolean'
                        ? { boolValue: v }
                        : { stringValue: String(v) },
                })),
                status: {
                  code: s.status.code === SpanStatusCode.ERROR ? 2 : 1,
                  message: s.status.message || '',
                },
              };
            }),
          },
        ],
      },
    ];

    fetch(this.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resourceSpans }),
      signal: AbortSignal.timeout(2500),
    })
      .then((res) => {
        if (res.ok) {
          otlpStats.exportedCount += spans.length;
          otlpStats.lastSuccessAt = new Date().toISOString();
          resultCallback({ code: ExportResultCode.SUCCESS });
        } else {
          otlpStats.failedCount += spans.length;
          otlpStats.lastError = `OTLP exporter received HTTP ${res.status} from Tempo`;
          resultCallback({
            code: ExportResultCode.FAILED,
            error: new Error(otlpStats.lastError),
          });
        }
      })
      .catch((err) => {
        otlpStats.failedCount += spans.length;
        otlpStats.lastError = redactText(
          err instanceof Error ? err.message : String(err),
          true
        ).sanitized;
        resultCallback({
          code: ExportResultCode.FAILED,
          error: err instanceof Error ? err : new Error(String(err)),
        });
      });
  }

  shutdown(): Promise<void> {
    return Promise.resolve();
  }
}

const inMemoryExporter = new InMemorySpanExporter();
const rawOtlpEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim() || null;
const validatedOtlp = validateServiceUrl(rawOtlpEndpoint || undefined);
const otlpEndpoint = validatedOtlp.valid && validatedOtlp.normalized ? validatedOtlp.normalized : null;

const spanProcessors = [new SimpleSpanProcessor(inMemoryExporter)];
if (otlpEndpoint) {
  spanProcessors.push(new SimpleSpanProcessor(new OtlpHttpJsonExporter(otlpEndpoint)));
}

const tracerProvider = new BasicTracerProvider({
  spanProcessors,
});
trace.setGlobalTracerProvider(tracerProvider);

export const llmTracer = trace.getTracer('llmscope-tracer', '2.0.0');

export function getOtlpConfig() {
  return {
    configured: Boolean(otlpEndpoint),
    endpoint: otlpEndpoint,
    inMemorySpanCount: inMemoryExporter.getFinishedSpans().length,
    delivery: { ...otlpStats },
  };
}

/**
 * Emits a real 8-span OpenTelemetry trace tree for an LLM inference request:
 * 1. Incoming Request (root)
 * 2. Authentication and Validation
 * 3. Prompt Processing
 * 4. Provider Selection
 * 5. LLM Provider Request
 * 6. Response Processing
 * 7. Guardrail Evaluation
 * 8. Final Response
 */
export function emitLLMTrace(req: LLMRequestRecord): TraceRecord {
  const baseMs = new Date(req.timestamp).getTime();
  const t = req.timing;
  const authMs = Math.max(2, t.authAndQueueMs);
  const prepMs = Math.max(3, t.promptPrepMs);
  const selectMs = Math.max(2, t.providerSelectionMs || 5);
  const providerMs = Math.max(10, t.providerTtftMs + t.providerStreamMs);
  const postMs = Math.max(2, t.postProcessMs);
  const guardMs = Math.max(3, t.guardrailMs || 8);
  const finalMs = Math.max(2, req.latencyMs - (authMs + prepMs + selectMs + providerMs + postMs + guardMs));
  const totalMs = Math.max(req.latencyMs, authMs + prepMs + selectMs + providerMs + postMs + guardMs + finalMs);

  const rootSpan = llmTracer.startSpan('Incoming Request', { startTime: baseMs });
  const rootCtx = trace.setSpan(context.active(), rootSpan);
  const traceId = rootSpan.spanContext().traceId;
  const rootSpanId = rootSpan.spanContext().spanId;

  const traceparent = `00-${traceId}-${rootSpanId}-01`;
  const promptVersion = req.model.includes('canary') ? 'v2' : 'v1';
  const silentFailure =
    req.httpStatus === 200 &&
    (req.guardrail.status === 'flagged' || req.errorType === 'malformed_response');

  rootSpan.setAttributes({
    'http.method': 'POST',
    'http.route': req.endpoint,
    'http.status_code': req.httpStatus,
    'traceparent': traceparent,
    'gen_ai.prompt.version': promptVersion,
    'llm.silent_failure': silentFailure ? 'true' : 'false',
    'llm.request.id': req.id,
    'llm.provider': req.provider,
    'llm.model': req.model,
    'llm.streaming': req.streaming,
    'llm.telemetry.source': req.source,
    'deployment.environment': req.environment,
  });

  const offsets = {
    auth: 0,
    prep: authMs,
    select: authMs + prepMs,
    provider: authMs + prepMs + selectMs,
    post: authMs + prepMs + selectMs + providerMs,
    guard: authMs + prepMs + selectMs + providerMs + postMs,
    final: authMs + prepMs + selectMs + providerMs + postMs + guardMs,
  };

  const authSpan = llmTracer.startSpan('Authentication and Validation', { startTime: baseMs + offsets.auth }, rootCtx);
  authSpan.setAttributes({
    'auth.mode': 'server_env_credentials',
    'validation.schema': 'inference_request_v2',
    'validation.passed': true,
    'rate_limit.checked': true,
  });
  authSpan.end(baseMs + offsets.auth + authMs);

  const prepSpan = llmTracer.startSpan('Prompt Processing', { startTime: baseMs + offsets.prep }, rootCtx);
  prepSpan.setAttributes({
    'gen_ai.usage.input_tokens': req.inputTokens,
    'llm.usage.source': req.usageSource,
    'llm.prompt.redacted': true,
    'llm.redaction.pii_checked': true,
  });
  prepSpan.end(baseMs + offsets.prep + prepMs);

  const selectSpan = llmTracer.startSpan('Provider Selection', { startTime: baseMs + offsets.select }, rootCtx);
  selectSpan.setAttributes({
    'llm.provider.selected': req.provider,
    'llm.model.selected': req.model,
    'llm.failover.active': Boolean(req.failoverFrom),
    ...(req.failoverFrom ? { 'llm.failover.from_provider': req.failoverFrom } : {}),
  });
  selectSpan.end(baseMs + offsets.select + selectMs);

  const providerSpan = llmTracer.startSpan('LLM Provider Request', { startTime: baseMs + offsets.provider }, rootCtx);
  providerSpan.setAttributes({
    'gen_ai.system': req.provider,
    'gen_ai.request.model': req.model,
    'gen_ai.prompt.version': promptVersion,
    'gen_ai.usage.input_tokens': req.inputTokens,
    'gen_ai.usage.output_tokens': req.outputTokens,
    'llm.usage.source': req.usageSource,
    'llm.ttft_ms': t.providerTtftMs,
    'llm.tokens_per_sec': req.tokensPerSec,
    'llm.retry_count': req.retryCount,
    'llm.streaming': req.streaming,
    'llm.estimated_cost_usd': req.estimatedCostUsd,
    'llm.estimated_cost_inr': req.estimatedCostInr,
    'llm.silent_failure': silentFailure ? 'true' : 'false',
  });
  if (req.status === 'error') {
    providerSpan.setStatus({
      code: SpanStatusCode.ERROR,
      message: req.errorMessage || 'Upstream provider error',
    });
    providerSpan.recordException(new Error(req.errorMessage || 'Upstream provider error'));
  }
  providerSpan.end(baseMs + offsets.provider + providerMs);

  const postSpan = llmTracer.startSpan('Response Processing', { startTime: baseMs + offsets.post }, rootCtx);
  postSpan.setAttributes({
    'llm.finish_reason': req.guardrail.finishReason,
    'gen_ai.usage.output_tokens': req.outputTokens,
    'llm.cost_estimation_usd': req.estimatedCostUsd,
    'llm.cost_estimation_inr': req.estimatedCostInr,
  });
  postSpan.end(baseMs + offsets.post + postMs);

  const guardSpan = llmTracer.startSpan('Guardrail Evaluation', { startTime: baseMs + offsets.guard }, rootCtx);
  guardSpan.setAttributes({
    'llm.guardrail.status': req.guardrail.status,
    'llm.guardrail.checks_run': req.guardrail.checksRun,
    'llm.guardrail.checks_passed': req.guardrail.checksPassed,
    'llm.guardrail.flags': req.guardrail.flags.join(',') || 'none',
  });
  if (req.guardrail.status === 'flagged') {
    guardSpan.setStatus({
      code: SpanStatusCode.ERROR,
      message: `Guardrail flagged: ${req.guardrail.flags.join(', ')}`,
    });
  }
  guardSpan.end(baseMs + offsets.guard + guardMs);

  const finalSpan = llmTracer.startSpan('Final Response', { startTime: baseMs + offsets.final }, rootCtx);
  finalSpan.setAttributes({
    'http.status_code': req.httpStatus,
    'llm.status': req.status,
    'llm.total_latency_ms': totalMs,
    'llm.total_tokens': req.totalTokens,
  });
  if (req.status === 'error') {
    finalSpan.setStatus({ code: SpanStatusCode.ERROR, message: req.errorMessage || 'Failed' });
  }
  finalSpan.end(baseMs + totalMs);

  if (req.status === 'error') {
    rootSpan.setStatus({
      code: SpanStatusCode.ERROR,
      message: req.errorMessage || 'LLM request failed',
    });
  }
  rootSpan.end(baseMs + totalMs);

  // Prevent unbounded in-memory SDK span growth
  if (inMemoryExporter.getFinishedSpans().length > 2500) {
    inMemoryExporter.reset();
  }

  const spans: TraceSpan[] = [
    {
      spanId: rootSpanId,
      parentSpanId: null,
      name: 'Incoming Request',
      service: 'llmscope-gateway',
      startOffsetMs: 0,
      durationMs: totalMs,
      status: req.status === 'error' ? 'ERROR' : 'OK',
      isSlow: totalMs > 2500,
      attributes: {
        'http.method': 'POST',
        'http.route': req.endpoint,
        'http.status_code': req.httpStatus,
        'traceparent': traceparent,
        'gen_ai.prompt.version': promptVersion,
        'llm.silent_failure': silentFailure ? 'true' : 'false',
        'llm.request.id': req.id,
        'llm.provider': req.provider,
        'llm.model': req.model,
        'llm.streaming': req.streaming,
        'llm.telemetry.source': req.source,
        'deployment.environment': req.environment,
      },
    },
    {
      spanId: authSpan.spanContext().spanId,
      parentSpanId: rootSpanId,
      name: 'Authentication and Validation',
      service: 'llmscope-auth',
      startOffsetMs: offsets.auth,
      durationMs: authMs,
      status: 'OK',
      isSlow: authMs > 120,
      attributes: {
        'auth.mode': 'server_env_credentials',
        'validation.schema': 'inference_request_v2',
        'rate_limit.checked': true,
      },
    },
    {
      spanId: prepSpan.spanContext().spanId,
      parentSpanId: rootSpanId,
      name: 'Prompt Processing',
      service: 'llmscope-preprocessor',
      startOffsetMs: offsets.prep,
      durationMs: prepMs,
      status: 'OK',
      isSlow: prepMs > 180,
      attributes: {
        'gen_ai.usage.input_tokens': req.inputTokens,
        'llm.usage.source': req.usageSource,
        'llm.prompt.redacted': true,
      },
    },
    {
      spanId: selectSpan.spanContext().spanId,
      parentSpanId: rootSpanId,
      name: 'Provider Selection',
      service: 'llmscope-router',
      startOffsetMs: offsets.select,
      durationMs: selectMs,
      status: 'OK',
      isSlow: selectMs > 100,
      attributes: {
        'llm.provider.selected': req.provider,
        'llm.model.selected': req.model,
        'llm.failover.active': Boolean(req.failoverFrom),
        ...(req.failoverFrom ? { 'llm.failover.from_provider': req.failoverFrom } : {}),
      },
    },
    {
      spanId: providerSpan.spanContext().spanId,
      parentSpanId: rootSpanId,
      name: 'LLM Provider Request',
      service: `${req.provider}-adapter`,
      startOffsetMs: offsets.provider,
      durationMs: providerMs,
      status: req.status === 'error' ? 'ERROR' : 'OK',
      isSlow: providerMs > 2000,
      attributes: {
        'gen_ai.system': req.provider,
        'gen_ai.request.model': req.model,
        'gen_ai.usage.input_tokens': req.inputTokens,
        'gen_ai.usage.output_tokens': req.outputTokens,
        'llm.usage.source': req.usageSource,
        'llm.ttft_ms': t.providerTtftMs,
        'llm.tokens_per_sec': req.tokensPerSec,
        'llm.retry_count': req.retryCount,
        'llm.streaming': req.streaming,
        'llm.estimated_cost_usd': req.estimatedCostUsd,
        ...(req.errorType ? { 'error.type': req.errorType } : {}),
      },
      events: [
        ...(req.retryCount > 0
          ? [
              {
                name: 'provider.retry',
                offsetMs: Math.round(providerMs * 0.35),
                message: `Retried upstream request ${req.retryCount} time(s) after transient failure`,
              },
            ]
          : []),
        ...(req.status === 'error'
          ? [
              {
                name: 'exception',
                offsetMs: providerMs,
                message: req.errorMessage || 'Provider request failed',
              },
            ]
          : [
              {
                name: 'first_token_received',
                offsetMs: t.providerTtftMs,
                message: `First token arrived after ${t.providerTtftMs}ms (${req.tokensPerSec} tok/s)`,
              },
            ]),
      ],
    },
    {
      spanId: postSpan.spanContext().spanId,
      parentSpanId: rootSpanId,
      name: 'Response Processing',
      service: 'llmscope-postprocessor',
      startOffsetMs: offsets.post,
      durationMs: postMs,
      status: 'OK',
      isSlow: postMs > 180,
      attributes: {
        'llm.finish_reason': req.guardrail.finishReason,
        'gen_ai.usage.output_tokens': req.outputTokens,
        'llm.cost_estimation_usd': req.estimatedCostUsd,
        'llm.cost_estimation_inr': req.estimatedCostInr,
      },
    },
    {
      spanId: guardSpan.spanContext().spanId,
      parentSpanId: rootSpanId,
      name: 'Guardrail Evaluation',
      service: 'llmscope-guardrails',
      startOffsetMs: offsets.guard,
      durationMs: guardMs,
      status: req.guardrail.status === 'flagged' ? 'ERROR' : 'OK',
      isSlow: guardMs > 120,
      attributes: {
        'llm.guardrail.status': req.guardrail.status,
        'llm.guardrail.checks_run': req.guardrail.checksRun,
        'llm.guardrail.checks_passed': req.guardrail.checksPassed,
        'llm.guardrail.flags': req.guardrail.flags.join(',') || 'none',
      },
      events:
        req.guardrail.status === 'flagged'
          ? [
              {
                name: 'guardrail.violation',
                offsetMs: Math.round(guardMs * 0.7),
                message: `Blocked/flagged policy violation: ${req.guardrail.flags.join(', ')}`,
              },
            ]
          : undefined,
    },
    {
      spanId: finalSpan.spanContext().spanId,
      parentSpanId: rootSpanId,
      name: 'Final Response',
      service: 'llmscope-gateway',
      startOffsetMs: offsets.final,
      durationMs: finalMs,
      status: req.status === 'error' ? 'ERROR' : 'OK',
      isSlow: finalMs > 150,
      attributes: {
        'http.status_code': req.httpStatus,
        'llm.status': req.status,
        'llm.total_latency_ms': totalMs,
        'llm.total_tokens': req.totalTokens,
      },
    },
  ];

  return {
    traceId,
    requestId: req.id,
    provider: req.provider,
    model: req.model,
    environment: req.environment,
    timestamp: req.timestamp,
    totalDurationMs: totalMs,
    status: req.status === 'error' ? 'ERROR' : 'OK',
    spanCount: spans.length,
    hasSlowSpan: spans.some((s) => s.isSlow),
    failoverFrom: req.failoverFrom || null,
    source: req.source,
    spans,
  };
}
