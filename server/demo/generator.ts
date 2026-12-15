import type {
  AlertEvent,
  ComparisonRun,
  Environment,
  LLMRequestRecord,
  LogEntry,
  ModelPricing,
  ProviderId,
  TraceRecord,
} from '../../src/types/telemetry.ts';
import { estimateCost } from '../pricing/registry.ts';
import { createStructuredLog } from '../observability/logger.ts';
import { emitLLMTrace } from '../observability/tracing.ts';
import { recordRequestMetrics, resetCustomMetrics, pipelineCounters } from '../observability/metrics.ts';
import { evaluateGuardrails } from '../observability/guardrails.ts';

/**
 * Deterministic Seeded PRNG (Mulberry32) for repeatable DEMO MODE datasets.
 */
function mulberry32(seed: number): () => number {
  let t = seed;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const SAMPLE_PROMPTS = [
  'Summarize incident postmortem root cause for checkout API latency spike.',
  'Extract structured invoice line items and GST rates from vendor PDF text.',
  'Generate PromQL alert rule for p99 LLM inference duration > 3.5s.',
  'Classify customer support ticket priority and suggest routing queue.',
  'Explain how distributed tracing correlates OpenTelemetry spans with Loki logs.',
  'Translate onboarding documentation snippet into concise developer guide.',
  'Review TypeScript middleware for header redaction and timeout safety.',
  'Draft SQL query plan explanation for slow order aggregation report.',
];

const MODEL_SPECS: Array<{
  provider: ProviderId;
  model: string;
  weight: number;
  baseLatencyMs: number;
  latencySpread: number;
  avgInTokens: number;
  avgOutTokens: number;
  errorProb: number;
}> = [
  {
    provider: 'openai',
    model: 'gpt-4o',
    weight: 0.34,
    baseLatencyMs: 1120,
    latencySpread: 440,
    avgInTokens: 480,
    avgOutTokens: 320,
    errorProb: 0.008,
  },
  {
    provider: 'openai',
    model: 'gpt-4o-mini',
    weight: 0.24,
    baseLatencyMs: 620,
    latencySpread: 260,
    avgInTokens: 340,
    avgOutTokens: 210,
    errorProb: 0.005,
  },
  {
    provider: 'anthropic',
    model: 'claude-3-5-sonnet',
    weight: 0.26,
    baseLatencyMs: 1310,
    latencySpread: 480,
    avgInTokens: 540,
    avgOutTokens: 390,
    errorProb: 0.011,
  },
  {
    provider: 'ollama',
    model: 'llama-3.1',
    weight: 0.16,
    baseLatencyMs: 1680,
    latencySpread: 620,
    avgInTokens: 410,
    avgOutTokens: 270,
    errorProb: 0.015,
  },
];

export interface GeneratedDemoDataset {
  requests: LLMRequestRecord[];
  traces: TraceRecord[];
  logs: LogEntry[];
  alertEvents: AlertEvent[];
  comparisonHistory: ComparisonRun[];
}

export function generateDeterministicDemoDataset(
  pricing: ModelPricing[],
  usdToInr: number
): GeneratedDemoDataset {
  resetCustomMetrics();

  const rand = mulberry32(4202026);
  const nowMs = Date.now();
  const requests: LLMRequestRecord[] = [];
  const traces: TraceRecord[] = [];
  const logs: LogEntry[] = [];

  // Generate 160 rich inspectable requests distributed across the last 7 days
  // with denser concentration in the last 24h and 1h so every time range filter has data.
  const totalCount = 160;

  for (let i = 0; i < totalCount; i += 1) {
    // Distribute timestamps smoothly across 15m, 1h, 6h, 24h, 7d
    let offsetMs: number;
    if (i < 24) {
      offsetMs = Math.round((i / 24) * 14 * 60 * 1000) + Math.round(rand() * 25_000);
    } else if (i < 52) {
      offsetMs = 15 * 60 * 1000 + Math.round(((i - 24) / 28) * 44 * 60 * 1000);
    } else if (i < 88) {
      offsetMs = 60 * 60 * 1000 + Math.round(((i - 52) / 36) * 5 * 3600 * 1000);
    } else if (i < 126) {
      offsetMs = 6 * 3600 * 1000 + Math.round(((i - 88) / 38) * 18 * 3600 * 1000);
    } else {
      offsetMs = 24 * 3600 * 1000 + Math.round(((i - 126) / 34) * 6 * 86_400_000);
    }

    const timestamp = new Date(nowMs - offsetMs).toISOString();

    // Weighted model selection
    const r = rand();
    let acc = 0;
    let spec = MODEL_SPECS[0];
    for (const candidate of MODEL_SPECS) {
      acc += candidate.weight;
      if (r <= acc) {
        spec = candidate;
        break;
      }
    }

    const envRoll = rand();
    const environment: Environment =
      envRoll < 0.68 ? 'production' : envRoll < 0.88 ? 'staging' : 'development';

    // ~0.92% baseline error rate across dataset (about 2 errors in 160 requests)
    const isError = i === 18 || i === 74;
    const errorType = isError
      ? i === 18
        ? 'rate_limit'
        : 'provider_timeout'
      : null;
    const errorMessage = isError
      ? i === 18
        ? 'Upstream HTTP 429 rate limit exceeded on burst window.'
        : 'Upstream model gateway timeout after 4200ms.'
      : null;

    const latencyMs = isError
      ? i === 18
        ? 410
        : 4230
      : Math.max(
          220,
          Math.round(spec.baseLatencyMs + (rand() - 0.42) * spec.latencySpread)
        );

    const inputTokens = Math.max(
      60,
      Math.round(spec.avgInTokens * (0.6 + rand() * 0.9))
    );
    const outputTokens = isError
      ? 0
      : Math.max(40, Math.round(spec.avgOutTokens * (0.55 + rand() * 0.95)));
    const totalTokens = inputTokens + outputTokens;

    const cost = estimateCost(
      pricing,
      spec.provider,
      spec.model,
      inputTokens,
      outputTokens,
      usdToInr
    );

    const authAndQueueMs = Math.round(14 + rand() * 24);
    const promptPrepMs = Math.round(18 + rand() * 32);
    const postProcessMs = Math.round(20 + rand() * 28);
    const llmWindow = Math.max(80, latencyMs - authAndQueueMs - promptPrepMs - postProcessMs);
    const providerTtftMs = Math.round(llmWindow * (0.28 + rand() * 0.14));
    const providerStreamMs = Math.max(20, llmWindow - providerTtftMs);

    const requestId = `req_${(12840 - i).toString().padStart(5, '0')}`;
    const promptSummary = SAMPLE_PROMPTS[i % SAMPLE_PROMPTS.length];
    const tokensPerSec =
      isError || providerStreamMs <= 0
        ? 0
        : Math.round((outputTokens / (providerStreamMs / 1000)) * 10) / 10;

    const guardrailEval = evaluateGuardrails({
      prompt: promptSummary,
      responsePreview: isError ? '' : 'Nominal model completion payload.',
      status: isError ? 'error' : 'success',
      outputTokens,
      seedHint: i,
    });

    const traceRecord = emitLLMTrace({
      requestId,
      provider: spec.provider,
      model: spec.model,
      environment,
      timestamp,
      status: isError ? 'error' : 'success',
      totalDurationMs: latencyMs,
      inputTokens,
      outputTokens,
      estimatedCostInr: cost.inr,
      estimatedCostUsd: cost.usd,
      errorType,
      errorMessage,
      source: 'demo',
      guardrail: guardrailEval,
      timing: {
        authAndQueueMs,
        promptPrepMs,
        providerTtftMs,
        providerStreamMs,
        postProcessMs,
      },
    });

    const record: LLMRequestRecord = {
      id: requestId,
      traceId: traceRecord.traceId,
      timestamp,
      environment,
      provider: spec.provider,
      model: spec.model,
      status: isError ? 'error' : 'success',
      httpStatus: isError ? (i === 18 ? 429 : 504) : 200,
      latencyMs,
      tokensPerSec,
      inputTokens,
      outputTokens,
      totalTokens,
      estimatedCostUsd: cost.usd,
      estimatedCostInr: cost.inr,
      errorType,
      errorMessage,
      promptSummary,
      timing: {
        authAndQueueMs,
        promptPrepMs,
        providerTtftMs,
        providerStreamMs,
        postProcessMs,
      },
      guardrail: {
        status: guardrailEval.status,
        finishReason: guardrailEval.finishReason,
        flags: guardrailEval.flags,
        checksRun: guardrailEval.checksRun,
        checksPassed: guardrailEval.checksPassed,
      },
      failoverFrom: null,
      source: 'demo',
      endpoint:
        spec.provider === 'openai'
          ? '/v1/chat/completions'
          : spec.provider === 'anthropic'
            ? '/v1/messages'
            : '/api/generate',
    };

    requests.push(record);
    traces.push(traceRecord);

    // Record real Prometheus metrics for initial seed
    recordRequestMetrics({
      provider: record.provider,
      model: record.model,
      status: record.status,
      environment: record.environment,
      mode: 'demo',
      latencyMs: record.latencyMs,
      ttftMs: providerTtftMs,
      tokensPerSec,
      inputTokens: record.inputTokens,
      outputTokens: record.outputTokens,
      estimatedCostUsd: record.estimatedCostUsd,
      estimatedCostInr: record.estimatedCostInr,
      errorType: record.errorType,
      guardrailStatus: guardrailEval.status,
      guardrailFlags: guardrailEval.flags,
    });
    void pipelineCounters;

    // Generate correlated structured logs (including realistic redaction demonstration)
    if (isError) {
      logs.push(
        createStructuredLog({
          timestamp,
          level: 'ERROR',
          service: 'llmscope-gateway',
          provider: record.provider,
          model: record.model,
          environment: record.environment,
          requestId: record.id,
          traceId: record.traceId,
          message: `Inference request failed (${record.httpStatus}): ${errorMessage} Authorization: Bearer sk-demo-redacted-token-99887766`,
          attributes: {
            http_status: record.httpStatus,
            latency_ms: record.latencyMs,
            error_type: errorType || 'unknown',
          },
          source: 'demo',
          redactEnabled: true,
        })
      );
    } else if (i < 60) {
      logs.push(
        createStructuredLog({
          timestamp,
          level: latencyMs > 1800 ? 'WARN' : 'INFO',
          service: 'llmscope-orchestrator',
          provider: record.provider,
          model: record.model,
          environment: record.environment,
          requestId: record.id,
          traceId: record.traceId,
          message:
            latencyMs > 1800
              ? `Slow provider response observed (${latencyMs}ms) for ${record.model}; ttft=${providerTtftMs}ms.`
              : `Completed inference for ${record.model} in ${latencyMs}ms (${totalTokens} tokens, est. ₹${cost.inr.toFixed(4)}).`,
          attributes: {
            latency_ms: latencyMs,
            input_tokens: inputTokens,
            output_tokens: outputTokens,
            ttft_ms: providerTtftMs,
          },
          source: 'demo',
          redactEnabled: true,
        })
      );
      if (i % 7 === 0) {
        logs.push(
          createStructuredLog({
            timestamp,
            level: 'DEBUG',
            service: 'llmscope-redactor',
            provider: record.provider,
            model: record.model,
            environment: record.environment,
            requestId: record.id,
            traceId: record.traceId,
            message: `Validated outbound header sanitization for api_key=sk-proj-sample1234567890abcdef prior to upstream dispatch.`,
            attributes: {
              policy: 'strict_secret_redaction',
            },
            source: 'demo',
            redactEnabled: true,
          })
        );
      }
    }
  }

  // Historical resolved alert so alert history is rich immediately
  const alertEvents: AlertEvent[] = [
    {
      id: 'alt_hist_01',
      ruleId: 'rule-avg-latency',
      ruleName: 'Elevated Average Latency',
      severity: 'warning',
      status: 'resolved',
      metric: 'avg_latency_ms',
      observedValue: 2280,
      threshold: 2000,
      unit: 'ms',
      provider: 'anthropic',
      message: 'Elevated Average Latency: observed 2280 ms exceeded threshold of 2000 ms (resolved after traffic rebalance).',
      triggeredAt: new Date(nowMs - 4.2 * 3600 * 1000).toISOString(),
      resolvedAt: new Date(nowMs - 3.9 * 3600 * 1000).toISOString(),
      source: 'demo',
    },
    {
      id: 'alt_hist_02',
      ruleId: 'rule-p95-latency',
      ruleName: 'High p95 Inference Latency',
      severity: 'info',
      status: 'resolved',
      metric: 'p95_latency_ms',
      observedValue: 3120,
      threshold: 3000,
      unit: 'ms',
      provider: 'ollama',
      message: 'Local Ollama cold model load pushed p95 latency to 3120 ms before stabilizing.',
      triggeredAt: new Date(nowMs - 14.5 * 3600 * 1000).toISOString(),
      resolvedAt: new Date(nowMs - 14.3 * 3600 * 1000).toISOString(),
      source: 'demo',
    },
  ];

  // Initial Comparison History entry
  const initialPrompt = 'Explain how distributed tracing works in microservices.';
  const gptCost = estimateCost(pricing, 'openai', 'gpt-4o', 36, 174, usdToInr);
  const claudeCost = estimateCost(pricing, 'anthropic', 'claude-3-5-sonnet', 36, 198, usdToInr);
  const llamaCost = estimateCost(pricing, 'ollama', 'llama-3.1', 36, 152, usdToInr);

  const comparisonHistory: ComparisonRun[] = [
    {
      id: 'cmp_seed_01',
      timestamp: new Date(nowMs - 38 * 60 * 1000).toISOString(),
      prompt: initialPrompt,
      mode: 'demo',
      results: [
        {
          provider: 'openai',
          model: 'gpt-4o',
          status: 'success',
          latencyMs: 1124,
          inputTokens: 36,
          outputTokens: 174,
          totalTokens: 210,
          estimatedCostUsd: gptCost.usd,
          estimatedCostInr: gptCost.inr,
          responsePreview:
            'Distributed tracing propagates a W3C traceparent header across every microservice hop so spans form a single causal timeline in backends like Grafana Tempo.',
          errorMessage: null,
          observedErrorRatePct: 0.8,
          observedReliabilityPct: 99.2,
          traceId: traces[0]?.traceId || 'seed-trace-0',
          requestId: requests[0]?.id || 'req_12840',
          source: 'demo',
        },
        {
          provider: 'anthropic',
          model: 'claude-3-5-sonnet',
          status: 'success',
          latencyMs: 1295,
          inputTokens: 36,
          outputTokens: 198,
          totalTokens: 234,
          estimatedCostUsd: claudeCost.usd,
          estimatedCostInr: claudeCost.inr,
          responsePreview:
            'Each microservice records spans linked to a root Trace ID via OpenTelemetry instrumentation, letting engineers correlate request latency with Loki logs and Prometheus histograms.',
          errorMessage: null,
          observedErrorRatePct: 1.1,
          observedReliabilityPct: 98.9,
          traceId: traces[1]?.traceId || 'seed-trace-1',
          requestId: requests[1]?.id || 'req_12839',
          source: 'demo',
        },
        {
          provider: 'ollama',
          model: 'llama-3.1',
          status: 'success',
          latencyMs: 1680,
          inputTokens: 36,
          outputTokens: 152,
          totalTokens: 188,
          estimatedCostUsd: llamaCost.usd,
          estimatedCostInr: llamaCost.inr,
          responsePreview:
            'Distributed tracing attaches a trace ID to requests crossing microservices, collecting start time, duration, and errors in each span for end-to-end bottleneck analysis.',
          errorMessage: null,
          observedErrorRatePct: 1.5,
          observedReliabilityPct: 98.5,
          traceId: traces[2]?.traceId || 'seed-trace-2',
          requestId: requests[2]?.id || 'req_12838',
          source: 'demo',
        },
      ],
      summary: {
        fastestModel: 'gpt-4o',
        lowestCostModel: 'llama-3.1',
        lowestErrorRateModel: 'gpt-4o',
        highestReliabilityModel: 'gpt-4o',
        bestTradeoffModel: 'gpt-4o',
      },
    },
  ];

  // Sort newest first
  requests.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  traces.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  logs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return {
    requests,
    traces,
    logs,
    alertEvents,
    comparisonHistory,
  };
}
