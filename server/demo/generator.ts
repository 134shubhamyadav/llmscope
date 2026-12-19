import crypto from 'node:crypto';
import type {
  Environment,
  GuardrailSummary,
  LLMRequestRecord,
  ProviderId,
} from '../../src/types/telemetry.js';
import { PricingRegistry } from '../pricing/registry.js';

interface ModelProfile {
  provider: ProviderId;
  model: string;
  weight: number;
  baseLatencyMs: number;
  latencyJitterMs: number;
  baseInTokens: number;
  baseOutTokens: number;
  errorRate: number;
  endpoint: string;
}

const MODEL_PROFILES: ModelProfile[] = [
  {
    provider: 'openai',
    model: 'gpt-4o',
    weight: 0.24,
    baseLatencyMs: 1180,
    latencyJitterMs: 360,
    baseInTokens: 420,
    baseOutTokens: 290,
    errorRate: 0.014,
    endpoint: '/v1/chat/completions',
  },
  {
    provider: 'openai',
    model: 'gpt-4o-mini',
    weight: 0.24,
    baseLatencyMs: 560,
    latencyJitterMs: 180,
    baseInTokens: 320,
    baseOutTokens: 210,
    errorRate: 0.008,
    endpoint: '/v1/chat/completions',
  },
  {
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    weight: 0.2,
    baseLatencyMs: 320,
    latencyJitterMs: 120,
    baseInTokens: 460,
    baseOutTokens: 310,
    errorRate: 0.018,
    endpoint: '/openai/v1/chat/completions',
  },
  {
    provider: 'openrouter',
    model: 'openai/gpt-4o-mini',
    weight: 0.16,
    baseLatencyMs: 840,
    latencyJitterMs: 260,
    baseInTokens: 380,
    baseOutTokens: 240,
    errorRate: 0.02,
    endpoint: '/api/v1/chat/completions',
  },
  {
    provider: 'ollama',
    model: 'llama3.1',
    weight: 0.16,
    baseLatencyMs: 710,
    latencyJitterMs: 210,
    baseInTokens: 340,
    baseOutTokens: 220,
    errorRate: 0.009,
    endpoint: '/api/chat',
  },
];

const SAMPLE_PROMPT_SUMMARIES = [
  'Summarize microservices distributed tracing architecture for SRE onboarding',
  'Classify customer support ticket priority and extract JSON fields',
  'Explain Prometheus PromQL histogram_quantile for p95 latency alerts',
  'Draft SQL query optimization notes for high-cardinality observability tables',
  'Analyze deployment rollout logs for gateway retry anomalies',
  'Generate unit test edge cases for OpenTelemetry span context propagation',
  'Compare token streaming TTFT behavior across Groq LPU and OpenAI GPT-4o',
  'Convert structured incident timeline into postmortem action items',
];

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickProfile(): ModelProfile {
  const r = Math.random();
  let acc = 0;
  for (const p of MODEL_PROFILES) {
    acc += p.weight;
    if (r <= acc) return p;
  }
  return MODEL_PROFILES[0];
}

export function generateDemoDataset(
  pricing: PricingRegistry,
  usdToInrRate: number,
  count = 160
): LLMRequestRecord[] {
  const now = Date.now();
  const windowMs = 24 * 60 * 60 * 1000;
  const records: LLMRequestRecord[] = [];

  for (let i = 0; i < count; i++) {
    const profile = pickProfile();
    const ageMs = Math.round(Math.pow(i / count, 1.35) * windowMs) + randInt(0, 45_000);
    const timestamp = new Date(now - ageMs).toISOString();
    const envRoll = Math.random();
    const environment: Environment =
      envRoll < 0.7 ? 'production' : envRoll < 0.88 ? 'staging' : 'development';

    const isError = Math.random() < profile.errorRate;
    const isSlow = !isError && Math.random() < 0.05;
    const latencyMs = isError
      ? randInt(2900, 5200)
      : isSlow
        ? randInt(2600, 3900)
        : Math.max(
            140,
            Math.round(profile.baseLatencyMs + (Math.random() - 0.45) * profile.latencyJitterMs * 2)
          );

    const inputTokens = Math.max(60, profile.baseInTokens + randInt(-140, 260));
    const outputTokens = isError ? 0 : Math.max(45, profile.baseOutTokens + randInt(-90, 240));
    const totalTokens = inputTokens + outputTokens;

    const cost = pricing.calculateCost(
      profile.model,
      inputTokens,
      outputTokens,
      usdToInrRate,
      profile.provider
    );

    const authAndQueueMs = randInt(5, 18);
    const promptPrepMs = randInt(6, 22);
    const providerSelectionMs = randInt(3, 10);
    const postProcessMs = randInt(4, 15);
    const guardrailMs = randInt(6, 18);
    const providerTotal = Math.max(
      40,
      latencyMs - authAndQueueMs - promptPrepMs - providerSelectionMs - postProcessMs - guardrailMs
    );
    const providerTtftMs = Math.round(providerTotal * (isError ? 0.92 : 0.28));
    const providerStreamMs = Math.max(10, providerTotal - providerTtftMs);
    const tokensPerSec =
      isError || outputTokens === 0
        ? 0
        : Math.round((outputTokens / Math.max(0.08, providerStreamMs / 1000)) * 10) / 10;

    const isGuardrailFlagged = !isError && Math.random() < 0.03;
    const guardrail: GuardrailSummary = isError
      ? {
          status: 'flagged',
          finishReason: 'timeout',
          flags: ['upstream_timeout'],
          checksRun: 4,
          checksPassed: 3,
        }
      : isGuardrailFlagged
        ? {
            status: 'flagged',
            finishReason: 'content_filter',
            flags: [Math.random() < 0.5 ? 'pii_redacted' : 'json_schema_drift'],
            checksRun: 4,
            checksPassed: 3,
          }
        : {
            status: 'pass',
            finishReason: 'stop',
            flags: [],
            checksRun: 4,
            checksPassed: 4,
          };

    const errorChoices = [
      {
        httpStatus: 429,
        type: 'rate_limit',
        msg: `${profile.provider.toUpperCase()} rate limit exceeded (HTTP 429) — retry backoff triggered.`,
      },
      {
        httpStatus: 504,
        type: 'provider_timeout',
        msg: `${profile.provider.toUpperCase()} upstream gateway timeout after ${latencyMs}ms.`,
      },
      {
        httpStatus: 503,
        type: 'provider_http_error',
        msg: `${profile.provider.toUpperCase()} upstream temporarily overloaded (HTTP 503).`,
      },
    ];
    const pickedErr = errorChoices[randInt(0, errorChoices.length - 1)];

    records.push({
      id: `req_${crypto.randomBytes(4).toString('hex')}`,
      traceId: crypto.randomBytes(16).toString('hex'),
      timestamp,
      environment,
      provider: profile.provider,
      model: profile.model,
      status: isError ? 'error' : 'success',
      httpStatus: isError ? pickedErr.httpStatus : 200,
      latencyMs,
      tokensPerSec,
      inputTokens,
      outputTokens,
      totalTokens,
      usageSource: 'estimated',
      retryCount: isError ? 1 : 0,
      streaming: Math.random() < 0.35,
      estimatedCostUsd: cost.usd,
      estimatedCostInr: cost.inr,
      errorType: isError ? pickedErr.type : null,
      errorMessage: isError ? pickedErr.msg : null,
      promptSummary: SAMPLE_PROMPT_SUMMARIES[i % SAMPLE_PROMPT_SUMMARIES.length],
      timing: {
        authAndQueueMs,
        promptPrepMs,
        providerSelectionMs,
        providerTtftMs,
        providerStreamMs,
        postProcessMs,
        guardrailMs,
      },
      guardrail,
      failoverFrom: null,
      source: 'demo',
      endpoint: profile.endpoint,
    });
  }

  return records.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

/**
 * Generates a simulated incident burst targeting OpenRouter (504 upstream gateway timeout spike).
 */
export function generateIncidentBurst(
  pricing: PricingRegistry,
  usdToInrRate: number,
  environment: Environment
): LLMRequestRecord[] {
  const now = Date.now();
  const burst: LLMRequestRecord[] = [];

  for (let i = 0; i < 8; i++) {
    const isError = i < 6;
    const latencyMs = isError ? randInt(4400, 6800) : randInt(3200, 4100);
    const inputTokens = randInt(540, 1180);
    const outputTokens = isError ? 0 : randInt(160, 420);
    const cost = pricing.calculateCost(
      'openai/gpt-4o-mini',
      inputTokens,
      outputTokens,
      usdToInrRate,
      'openrouter'
    );

    const authAndQueueMs = randInt(10, 24);
    const promptPrepMs = randInt(12, 26);
    const providerSelectionMs = randInt(4, 12);
    const postProcessMs = randInt(6, 14);
    const guardrailMs = randInt(8, 16);
    const providerTotal = Math.max(
      100,
      latencyMs - authAndQueueMs - promptPrepMs - providerSelectionMs - postProcessMs - guardrailMs
    );
    const providerTtftMs = Math.round(providerTotal * (isError ? 0.94 : 0.45));
    const providerStreamMs = Math.max(15, providerTotal - providerTtftMs);
    const tokensPerSec =
      isError || outputTokens === 0
        ? 0
        : Math.round((outputTokens / Math.max(0.1, providerStreamMs / 1000)) * 10) / 10;

    burst.push({
      id: `req_inc_${crypto.randomBytes(3).toString('hex')}`,
      traceId: crypto.randomBytes(16).toString('hex'),
      timestamp: new Date(now - i * 3200).toISOString(),
      environment,
      provider: 'openrouter',
      model: 'openai/gpt-4o-mini',
      status: isError ? 'error' : 'success',
      httpStatus: isError ? 504 : 200,
      latencyMs,
      tokensPerSec,
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      usageSource: 'estimated',
      retryCount: isError ? 2 : 1,
      streaming: false,
      estimatedCostUsd: cost.usd,
      estimatedCostInr: cost.inr,
      errorType: isError ? 'provider_timeout' : null,
      errorMessage: isError
        ? `OpenRouter upstream timeout after ${latencyMs}ms (HTTP 504 · simulated incident)`
        : null,
      promptSummary:
        'Production RAG synthesis pipeline — multi-document retrieval context (incident wave)',
      timing: {
        authAndQueueMs,
        promptPrepMs,
        providerSelectionMs,
        providerTtftMs,
        providerStreamMs,
        postProcessMs,
        guardrailMs,
      },
      guardrail: isError
        ? {
            status: 'flagged',
            finishReason: 'timeout',
            flags: ['upstream_timeout'],
            checksRun: 4,
            checksPassed: 3,
          }
        : {
            status: 'pass',
            finishReason: 'stop',
            flags: [],
            checksRun: 4,
            checksPassed: 4,
          },
      failoverFrom: null,
      source: 'demo',
      endpoint: '/api/v1/chat/completions',
    });
  }

  return burst;
}
