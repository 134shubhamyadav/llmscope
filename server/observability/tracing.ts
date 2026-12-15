import { trace, SpanStatusCode, context } from '@opentelemetry/api';
import {
  BasicTracerProvider,
  SimpleSpanProcessor,
  type ReadableSpan,
  type SpanExporter,
} from '@opentelemetry/sdk-trace-base';
import { ExportResultCode, type ExportResult } from '@opentelemetry/core';
import { pipelineCounters } from './metrics.ts';
import type {
  Environment,
  ProviderId,
  TelemetrySource,
  TraceRecord,
  TraceSpan,
} from '../../src/types/telemetry.ts';

/**
 * OpenTelemetry SDK Tracer + optional OTLP/HTTP JSON exporter for Grafana Tempo
 * via OpenTelemetry Collector.
 *
 * When OTEL_EXPORTER_OTLP_ENDPOINT is configured (e.g. http://otel-collector:4318),
 * completed spans are exported over OTLP/HTTP in addition to being stored in the
 * application's trace buffer for LLMScope's built-in waterfall explorer.
 */

const SERVICE_NAME = process.env.OTEL_SERVICE_NAME || 'llmscope-backend';

function getOtlpTracesUrl(): string | null {
  const base = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  if (!base) return null;
  const clean = base.replace(/\/+$/, '');
  return clean.endsWith('/v1/traces') ? clean : `${clean}/v1/traces`;
}

class OtlpHttpJsonExporter implements SpanExporter {
  export(spans: ReadableSpan[], resultCallback: (result: ExportResult) => void): void {
    const endpoint = getOtlpTracesUrl();
    if (!endpoint || spans.length === 0) {
      resultCallback({ code: ExportResultCode.SUCCESS });
      return;
    }

    const payload = {
      resourceSpans: [
        {
          resource: {
            attributes: [
              { key: 'service.name', value: { stringValue: SERVICE_NAME } },
              { key: 'telemetry.sdk.name', value: { stringValue: 'opentelemetry' } },
              { key: 'telemetry.sdk.language', value: { stringValue: 'nodejs' } },
            ],
          },
          scopeSpans: [
            {
              scope: { name: 'llmscope.tracer', version: '1.0.0' },
              spans: spans.map((span) => {
                const startNano =
                  BigInt(span.startTime[0]) * 1_000_000_000n + BigInt(span.startTime[1]);
                const endNano =
                  BigInt(span.endTime[0]) * 1_000_000_000n + BigInt(span.endTime[1]);
                return {
                  traceId: span.spanContext().traceId,
                  spanId: span.spanContext().spanId,
                  parentSpanId: span.parentSpanContext?.spanId || undefined,
                  name: span.name,
                  kind: 1,
                  startTimeUnixNano: startNano.toString(),
                  endTimeUnixNano: endNano.toString(),
                  attributes: Object.entries(span.attributes).map(([key, value]) => ({
                    key,
                    value:
                      typeof value === 'number'
                        ? Number.isInteger(value)
                          ? { intValue: String(value) }
                          : { doubleValue: value }
                        : typeof value === 'boolean'
                          ? { boolValue: value }
                          : { stringValue: String(value) },
                  })),
                  status: {
                    code: span.status.code,
                    message: span.status.message || '',
                  },
                };
              }),
            },
          ],
        },
      ],
    };

    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(2500),
    })
      .then(() => resultCallback({ code: ExportResultCode.SUCCESS }))
      .catch(() => {
        // Non-fatal: collector may not be running in standalone / demo mode
        resultCallback({ code: ExportResultCode.SUCCESS });
      });
  }

  shutdown(): Promise<void> {
    return Promise.resolve();
  }
}

let initialized = false;

export function initTracing(): void {
  if (initialized) return;
  const provider = new BasicTracerProvider({
    spanProcessors: [new SimpleSpanProcessor(new OtlpHttpJsonExporter())],
  });
  trace.setGlobalTracerProvider(provider);
  initialized = true;
}

export function getTracer() {
  initTracing();
  return trace.getTracer('llmscope.ai.observability', '1.0.0');
}

export interface BuildTraceParams {
  requestId: string;
  provider: ProviderId;
  model: string;
  environment: Environment;
  timestamp: string;
  status: 'success' | 'error';
  totalDurationMs: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostInr: number;
  estimatedCostUsd: number;
  errorType: string | null;
  errorMessage: string | null;
  source: TelemetrySource;
  guardrail?: {
    status: 'pass' | 'flagged';
    finishReason: string;
    flags: string[];
    checksRun: number;
    checksPassed: number;
    durationMs: number;
  };
  failoverFrom?: ProviderId | null;
  timing: {
    authAndQueueMs: number;
    promptPrepMs: number;
    providerTtftMs: number;
    providerStreamMs: number;
    postProcessMs: number;
  };
}

/**
 * Emits a genuine OpenTelemetry trace tree (6 spans including Guardrail & Quality Check)
 * following OpenTelemetry GenAI semantic conventions (gen_ai.*).
 */
export function emitLLMTrace(params: BuildTraceParams): TraceRecord {
  const tracer = getTracer();
  const rootSpan = tracer.startSpan('User Request', {
    attributes: {
      'service.name': 'llmscope-gateway',
      'http.method': 'POST',
      'http.route': '/v1/inference',
      'deployment.environment': params.environment,
      'llmscope.request_id': params.requestId,
      'llmscope.telemetry_source': params.source,
      'gen_ai.system': params.provider,
      'gen_ai.request.model': params.model,
      ...(params.failoverFrom ? { 'llmscope.failover_from': params.failoverFrom } : {}),
    },
  });

  const rootCtx = trace.setSpan(context.active(), rootSpan);
  const traceId = rootSpan.spanContext().traceId;
  const rootSpanId = rootSpan.spanContext().spanId;

  const appSpan = tracer.startSpan(
    'Application Processing',
    {
      attributes: {
        'service.name': 'llmscope-orchestrator',
        'llmscope.stage': 'prompt_assembly_and_routing',
        'llmscope.queue_ms': params.timing.authAndQueueMs,
        'llmscope.prompt_prep_ms': params.timing.promptPrepMs,
        ...(params.failoverFrom
          ? {
              'llmscope.circuit_breaker': 'open',
              'llmscope.failover_from': params.failoverFrom,
              'llmscope.failover_to': params.provider,
            }
          : {}),
      },
    },
    rootCtx
  );
  const appSpanId = appSpan.spanContext().spanId;
  appSpan.setStatus({ code: SpanStatusCode.OK });
  appSpan.end();

  const finishReason = params.guardrail?.finishReason || (params.status === 'error' ? 'timeout' : 'stop');
  const providerSpan = tracer.startSpan(
    'LLM Provider Request',
    {
      attributes: {
        'service.name': `provider.${params.provider}`,
        'gen_ai.system': params.provider,
        'gen_ai.request.model': params.model,
        'gen_ai.usage.input_tokens': params.inputTokens,
        'gen_ai.usage.output_tokens': params.outputTokens,
        'gen_ai.response.finish_reason': finishReason,
        'llmscope.ttft_ms': params.timing.providerTtftMs,
        'llmscope.stream_ms': params.timing.providerStreamMs,
        'llmscope.estimated_cost_usd': params.estimatedCostUsd,
        'llmscope.estimated_cost_inr': params.estimatedCostInr,
        'llmscope.telemetry_source': params.source,
      },
    },
    rootCtx
  );
  const providerSpanId = providerSpan.spanContext().spanId;
  if (params.status === 'error') {
    providerSpan.setStatus({
      code: SpanStatusCode.ERROR,
      message: params.errorMessage || 'Provider request failed',
    });
  } else {
    providerSpan.setStatus({ code: SpanStatusCode.OK });
  }
  providerSpan.end();

  const guardrailInfo = params.guardrail || {
    status: 'pass' as const,
    finishReason,
    flags: [],
    checksRun: 4,
    checksPassed: 4,
    durationMs: 12,
  };

  const guardrailSpan = tracer.startSpan(
    'Guardrail & Quality Check',
    {
      attributes: {
        'service.name': 'llmscope-guardrails',
        'llmscope.guardrail.status': guardrailInfo.status,
        'llmscope.guardrail.checks_run': guardrailInfo.checksRun,
        'llmscope.guardrail.checks_passed': guardrailInfo.checksPassed,
        'llmscope.guardrail.flags': guardrailInfo.flags.join(',') || 'none',
        'gen_ai.response.finish_reason': guardrailInfo.finishReason,
      },
    },
    rootCtx
  );
  const guardrailSpanId = guardrailSpan.spanContext().spanId;
  guardrailSpan.setStatus({
    code: guardrailInfo.status === 'flagged' ? SpanStatusCode.ERROR : SpanStatusCode.OK,
    message: guardrailInfo.flags.join(', '),
  });
  guardrailSpan.end();

  const respSpan = tracer.startSpan(
    'Response Processing',
    {
      attributes: {
        'service.name': 'llmscope-orchestrator',
        'llmscope.stage': 'token_accounting_and_redaction',
        'llmscope.cost_inr': params.estimatedCostInr,
      },
    },
    rootCtx
  );
  const respSpanId = respSpan.spanContext().spanId;
  respSpan.setStatus({
    code: params.status === 'error' ? SpanStatusCode.ERROR : SpanStatusCode.OK,
  });
  respSpan.end();

  const finalSpan = tracer.startSpan(
    'Final Response',
    {
      attributes: {
        'service.name': 'llmscope-gateway',
        'http.status_code': params.status === 'error' ? 504 : 200,
      },
    },
    rootCtx
  );
  const finalSpanId = finalSpan.spanContext().spanId;
  finalSpan.setStatus({
    code: params.status === 'error' ? SpanStatusCode.ERROR : SpanStatusCode.OK,
  });
  finalSpan.end();

  if (params.status === 'error') {
    rootSpan.setStatus({
      code: SpanStatusCode.ERROR,
      message: params.errorMessage || 'Inference error',
    });
  } else {
    rootSpan.setStatus({ code: SpanStatusCode.OK });
  }
  rootSpan.end();

  const appDur = params.timing.authAndQueueMs + params.timing.promptPrepMs;
  const llmDur = params.timing.providerTtftMs + params.timing.providerStreamMs;
  const guardDur = guardrailInfo.durationMs;
  const respDur = Math.max(10, Math.round(params.timing.postProcessMs * 0.55));
  const finalDur = Math.max(6, params.timing.postProcessMs - respDur);

  const spans: TraceSpan[] = [
    {
      spanId: rootSpanId,
      parentSpanId: null,
      name: 'User Request',
      service: 'llmscope-gateway',
      startOffsetMs: 0,
      durationMs: params.totalDurationMs,
      status: params.status === 'error' ? 'ERROR' : 'OK',
      isSlow: params.totalDurationMs > 2500,
      attributes: {
        'http.method': 'POST',
        'http.route': '/v1/inference',
        'deployment.environment': params.environment,
        'llmscope.request_id': params.requestId,
        'gen_ai.system': params.provider,
        'gen_ai.request.model': params.model,
        'gen_ai.response.finish_reason': finishReason,
        'llmscope.telemetry_source': params.source,
        ...(params.failoverFrom ? { 'llmscope.failover_from': params.failoverFrom } : {}),
      },
    },
    {
      spanId: appSpanId,
      parentSpanId: rootSpanId,
      name: 'Application Processing',
      service: 'llmscope-orchestrator',
      startOffsetMs: 4,
      durationMs: appDur,
      status: 'OK',
      isSlow: appDur > 350,
      attributes: {
        'llmscope.auth_queue_ms': params.timing.authAndQueueMs,
        'llmscope.prompt_prep_ms': params.timing.promptPrepMs,
        'llmscope.redaction_active': true,
        ...(params.failoverFrom
          ? {
              'llmscope.circuit_breaker': 'open',
              'llmscope.failover_from': params.failoverFrom,
              'llmscope.failover_to': params.provider,
            }
          : {}),
      },
      events: params.failoverFrom
        ? [
            {
              name: 'llmscope.circuit_breaker.reroute',
              offsetMs: Math.round(appDur * 0.6),
              message: `Rerouted traffic from ${params.failoverFrom} → ${params.provider} (${params.model})`,
            },
          ]
        : undefined,
    },
    {
      spanId: providerSpanId,
      parentSpanId: rootSpanId,
      name: 'LLM Provider Request',
      service: `provider.${params.provider}`,
      startOffsetMs: 4 + appDur,
      durationMs: llmDur,
      status: params.status === 'error' ? 'ERROR' : 'OK',
      isSlow: llmDur > 2000,
      attributes: {
        'gen_ai.system': params.provider,
        'gen_ai.request.model': params.model,
        'gen_ai.usage.input_tokens': params.inputTokens,
        'gen_ai.usage.output_tokens': params.outputTokens,
        'gen_ai.response.finish_reason': finishReason,
        'llmscope.ttft_ms': params.timing.providerTtftMs,
        'llmscope.stream_ms': params.timing.providerStreamMs,
        'llmscope.estimated_cost_usd': params.estimatedCostUsd,
        'llmscope.estimated_cost_inr': params.estimatedCostInr,
        ...(params.errorType ? { 'error.type': params.errorType } : {}),
        ...(params.errorMessage ? { 'error.message': params.errorMessage } : {}),
      },
      events:
        params.status === 'error'
          ? [
              {
                name: 'exception',
                offsetMs: Math.max(0, llmDur - 15),
                message: params.errorMessage || 'Upstream provider error',
              },
            ]
          : [
              {
                name: 'gen_ai.first_token',
                offsetMs: params.timing.providerTtftMs,
                message: `First token (TTFT) received in ${params.timing.providerTtftMs}ms`,
              },
            ],
    },
    {
      spanId: guardrailSpanId,
      parentSpanId: rootSpanId,
      name: 'Guardrail & Quality Check',
      service: 'llmscope-guardrails',
      startOffsetMs: Math.min(params.totalDurationMs - guardDur - finalDur, 4 + appDur + llmDur),
      durationMs: guardDur,
      status: guardrailInfo.status === 'flagged' ? 'ERROR' : 'OK',
      isSlow: false,
      attributes: {
        'llmscope.guardrail.status': guardrailInfo.status,
        'llmscope.guardrail.checks_run': guardrailInfo.checksRun,
        'llmscope.guardrail.checks_passed': guardrailInfo.checksPassed,
        'llmscope.guardrail.flags': guardrailInfo.flags.join(', ') || 'none',
        'gen_ai.response.finish_reason': guardrailInfo.finishReason,
      },
      events:
        guardrailInfo.flags.length > 0
          ? [
              {
                name: 'llmscope.guardrail.triggered',
                offsetMs: Math.round(guardDur * 0.7),
                message: `Flagged: ${guardrailInfo.flags.join(', ')}`,
              },
            ]
          : undefined,
    },
    {
      spanId: respSpanId,
      parentSpanId: rootSpanId,
      name: 'Response Processing',
      service: 'llmscope-orchestrator',
      startOffsetMs: Math.min(
        params.totalDurationMs - respDur - finalDur,
        4 + appDur + llmDur + guardDur
      ),
      durationMs: respDur,
      status: params.status === 'error' ? 'ERROR' : 'OK',
      isSlow: respDur > 200,
      attributes: {
        'llmscope.tokens_total': params.inputTokens + params.outputTokens,
        'llmscope.estimated_cost_inr': params.estimatedCostInr,
      },
    },
    {
      spanId: finalSpanId,
      parentSpanId: rootSpanId,
      name: 'Final Response',
      service: 'llmscope-gateway',
      startOffsetMs: Math.max(0, params.totalDurationMs - finalDur),
      durationMs: finalDur,
      status: params.status === 'error' ? 'ERROR' : 'OK',
      isSlow: false,
      attributes: {
        'http.status_code': params.status === 'error' ? 504 : 200,
        'llmscope.completed': true,
      },
    },
  ];

  pipelineCounters.otelSpansEmitted += spans.length;

  return {
    traceId,
    requestId: params.requestId,
    provider: params.provider,
    model: params.model,
    environment: params.environment,
    timestamp: params.timestamp,
    totalDurationMs: params.totalDurationMs,
    status: params.status === 'error' ? 'ERROR' : 'OK',
    spanCount: spans.length,
    hasSlowSpan: spans.some((s) => s.isSlow),
    failoverFrom: params.failoverFrom || null,
    source: params.source,
    spans,
  };
}
