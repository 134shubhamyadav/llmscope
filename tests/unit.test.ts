import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  runModelInference,
  discoverProviderModels,
  testProviderConnection,
} from '../server/providers/adapters.js';
import { PricingRegistry } from '../server/pricing/registry.js';
import {
  redactText,
  sanitizeAttributes,
  validateServiceUrl,
} from '../server/security/redactor.js';
import {
  buildDefaultAlertRules,
  evaluateAlertRules,
} from '../server/alerts/evaluator.js';
import {
  recordRequestMetrics,
  recordTrack4Signals,
  renderPrometheusMetrics,
  setBudgetUtilizationMetric,
} from '../server/observability/metrics.js';
import { emitLLMTrace } from '../server/observability/tracing.js';
import type { LLMRequestRecord } from '../src/types/telemetry.js';

const originalFetch = globalThis.fetch;
const savedEnv = {
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  GROQ_API_KEY: process.env.GROQ_API_KEY,
  OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
  OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL,
};

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

function makeMockRequest(overrides: Partial<LLMRequestRecord> = {}): LLMRequestRecord {
  return {
    id: 'req_test1234',
    traceId: 'a'.repeat(32),
    timestamp: new Date().toISOString(),
    environment: 'development',
    provider: 'openai',
    model: 'gpt-4o-mini',
    status: 'success',
    httpStatus: 200,
    latencyMs: 620,
    tokensPerSec: 85,
    inputTokens: 120,
    outputTokens: 80,
    totalTokens: 200,
    usageSource: 'reported',
    retryCount: 0,
    streaming: false,
    estimatedCostUsd: 0.000066,
    estimatedCostInr: 0.0055,
    errorType: null,
    errorMessage: null,
    promptSummary: 'Prompt metadata (len=32, redactions=0)',
    timing: {
      authAndQueueMs: 5,
      promptPrepMs: 8,
      providerSelectionMs: 2,
      providerTtftMs: 180,
      providerStreamMs: 410,
      postProcessMs: 10,
      guardrailMs: 5,
    },
    guardrail: {
      status: 'pass',
      finishReason: 'stop',
      flags: [],
      checksRun: 4,
      checksPassed: 4,
    },
    failoverFrom: null,
    source: 'live',
    endpoint: '/api/inference',
    ...overrides,
  };
}

describe('Provider Adapters (OpenAI, Groq, OpenRouter, Ollama)', () => {
  it('returns explicit unconfigured error in LIVE mode without silent fallback', async () => {
    delete process.env.OPENAI_API_KEY;
    const res = await runModelInference({
      provider: 'openai',
      model: 'gpt-4o-mini',
      prompt: 'Hello world',
      demoMode: false,
    });
    assert.equal(res.status, 'error');
    assert.equal(res.errorType, 'unconfigured');
    assert.equal(res.httpStatus, 503);
    assert.equal(res.source, 'live');
  });

  it('calls OpenAI live endpoint and preserves reported token usage', async () => {
    process.env.OPENAI_API_KEY = 'sk-test-openai-key-1234567890';
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Distributed tracing links spans across services.' } }],
          usage: { prompt_tokens: 42, completion_tokens: 18, total_tokens: 60 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const res = await runModelInference({
      provider: 'openai',
      model: 'gpt-4o-mini',
      prompt: 'Explain distributed tracing.',
      demoMode: false,
    });

    assert.equal(res.status, 'success');
    assert.equal(res.source, 'live');
    assert.equal(res.usageSource, 'reported');
    assert.equal(res.inputTokens, 42);
    assert.equal(res.outputTokens, 18);
    assert.equal(res.retryCount, 0);
  });

  it('estimates tokens when provider omits usage metadata', async () => {
    process.env.GROQ_API_KEY = 'gsk_test_groq_key_1234567890';
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Groq fast inference response without usage block.' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const res = await runModelInference({
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      prompt: 'Short test prompt.',
      demoMode: false,
    });

    assert.equal(res.status, 'success');
    assert.equal(res.usageSource, 'estimated');
    assert.ok(res.inputTokens > 0);
    assert.ok(res.outputTokens > 0);
  });

  it('does not retry OpenRouter 401 auth_error', async () => {
    process.env.OPENROUTER_API_KEY = 'sk-or-v1-invalid-key-1234567890';
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const res = await runModelInference({
      provider: 'openrouter',
      model: 'openai/gpt-4o-mini',
      prompt: 'Test auth failure',
      demoMode: false,
    });

    assert.equal(calls, 1);
    assert.equal(res.status, 'error');
    assert.equal(res.errorType, 'auth_error');
    assert.equal(res.httpStatus, 401);
  });

  it('retries transient 429 rate_limit and succeeds on retry', async () => {
    process.env.GROQ_API_KEY = 'gsk_test_groq_retry_1234567890';
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      if (calls === 1) {
        return new Response(JSON.stringify({ error: { message: 'Rate limit exceeded' } }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Recovered after retry.' } }],
          usage: { prompt_tokens: 10, completion_tokens: 6, total_tokens: 16 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const res = await runModelInference({
      provider: 'groq',
      model: 'llama-3.1-8b-instant',
      prompt: 'Retry test',
      demoMode: false,
    });

    assert.equal(calls, 2);
    assert.equal(res.status, 'success');
    assert.equal(res.retryCount, 1);
  });

  it('normalizes malformed JSON provider responses', async () => {
    process.env.OPENAI_API_KEY = 'sk-test-openai-malformed-1234567890';
    globalThis.fetch = (async () =>
      new Response('<html>not json</html>', { status: 200 })) as typeof fetch;

    const res = await runModelInference({
      provider: 'openai',
      model: 'gpt-4o-mini',
      prompt: 'Malformed test',
      demoMode: false,
    });

    assert.equal(res.status, 'error');
    assert.equal(res.errorType, 'malformed_response');
  });

  it('discovers models and tests connection for Ollama', async () => {
    process.env.OLLAMA_BASE_URL = 'http://localhost:11434';
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          models: [{ name: 'llama3.1:latest' }, { name: 'mistral:latest' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const testRes = await testProviderConnection('ollama');
    assert.equal(testRes.ok, true);
    assert.equal(testRes.status, 'connected');

    const discovered = await discoverProviderModels('ollama');
    assert.equal(discovered.configured, true);
    assert.equal(discovered.models.length, 2);
    assert.equal(discovered.models[0].id, 'llama3.1:latest');
  });
});

describe('PricingRegistry & Cost Calculations', () => {
  it('computes USD and INR costs accurately and allows runtime rate overrides', () => {
    const registry = new PricingRegistry();
    const gptCost = registry.calculateCost('gpt-4o-mini', 1_000_000, 1_000_000, 84, 'openai');
    assert.equal(gptCost.usd, 0.75);
    assert.equal(gptCost.inr, 63);

    const localCost = registry.calculateCost('llama3.1', 500_000, 250_000, 84, 'ollama');
    assert.equal(localCost.usd, 0);
    assert.equal(localCost.inr, 0);

    const updated = registry.upsert({
      modelId: 'gpt-4o-mini',
      inputPer1MUsd: 1.0,
      outputPer1MUsd: 2.0,
      verified: true,
    });
    assert.equal(updated.verified, true);
    const recalculated = registry.calculateCost('gpt-4o-mini', 1_000_000, 1_000_000, 84, 'openai');
    assert.equal(recalculated.usd, 3.0);
  });
});

describe('Security Redaction & URL Validation', () => {
  it('redacts OpenAI, Groq, OpenRouter keys, Bearer tokens, JWTs, and emails', () => {
    const raw =
      'Authorization: Bearer sk-1234567890abcdefghijklmnop groq=gsk_abcdefghijklmnopqrstuvwxyz1234 openrouter=sk-or-v1-abcdef1234567890abcdef1234567890 user=alice@example.com';
    const result = redactText(raw, true);
    assert.ok(!result.sanitized.includes('sk-1234567890'));
    assert.ok(!result.sanitized.includes('gsk_abcdef'));
    assert.ok(!result.sanitized.includes('sk-or-v1-abcdef'));
    assert.ok(!result.sanitized.includes('alice@example.com'));
    assert.ok(result.redactedFields.length >= 3);

    const sanitized = sanitizeAttributes({
      api_key: 'super-secret-value',
      safe_model: 'gpt-4o-mini',
    });
    assert.equal(sanitized.attributes.api_key, '[REDACTED]');
    assert.equal(sanitized.attributes.safe_model, 'gpt-4o-mini');
  });

  it('redacts Indian PAN IDs and phone numbers without mangling hex trace IDs', () => {
    const traceId = '9f8e7d6c5b4a39281726354453627180';
    const raw = `Customer phone +91 9876543210 PAN ABCDE1234F alt=9123456789 trace=${traceId}`;
    const result = redactText(raw, true);
    assert.ok(!result.sanitized.includes('9876543210'));
    assert.ok(!result.sanitized.includes('9123456789'));
    assert.ok(!result.sanitized.includes('ABCDE1234F'));
    assert.ok(result.sanitized.includes('[REDACTED_PHONE]'));
    assert.ok(result.sanitized.includes('[REDACTED_PAN]'));
    assert.ok(result.sanitized.includes(traceId));
  });

  it('redacts Indian PAN IDs and phone numbers without mangling hex trace IDs', () => {
    const traceId = '9f8e7d6c5b4a39281726354453627180';
    const raw = `Customer phone +91 9876543210 PAN ABCDE1234F alt=9123456789 trace=${traceId}`;
    const result = redactText(raw, true);
    assert.ok(!result.sanitized.includes('9876543210'));
    assert.ok(!result.sanitized.includes('9123456789'));
    assert.ok(!result.sanitized.includes('ABCDE1234F'));
    assert.ok(result.sanitized.includes('[REDACTED_PHONE]'));
    assert.ok(result.sanitized.includes('[REDACTED_PAN]'));
    assert.ok(result.sanitized.includes(traceId));
  });

  it('validates service URLs and blocks metadata IPs and non-HTTP protocols', () => {
    assert.equal(validateServiceUrl('http://localhost:11434').valid, true);
    assert.equal(validateServiceUrl('https://otlp.example.com/v1/traces').valid, true);
    assert.equal(validateServiceUrl('file:///etc/passwd').valid, false);
    assert.equal(validateServiceUrl('http://169.254.169.254/latest/meta-data').valid, false);
  });
});

describe('Alert Evaluator Lifecycle', () => {
  it('fires on breach, updates without duplicating, and resolves on recovery', () => {
    const rules = buildDefaultAlertRules();
    const errorRequests = Array.from({ length: 10 }, (_, idx) =>
      makeMockRequest({
        id: `req_err_${idx}`,
        status: 'error',
        httpStatus: 504,
        errorType: 'provider_timeout',
        latencyMs: 4200,
        guardrail: {
          status: 'flagged',
          finishReason: 'timeout',
          flags: ['timeout'],
          checksRun: 4,
          checksPassed: 3,
        },
      })
    );

    const firstEval = evaluateAlertRules({
      rules,
      existingEvents: [],
      requests: errorRequests,
      providers: [],
      incidentActive: true,
      source: 'demo',
    });
    assert.ok(firstEval.newlyTriggered.length >= 2);
    const firingBefore = firstEval.events.filter((e) => e.status === 'firing').length;

    // Repeated evaluation during ongoing breach should NOT duplicate firing alerts
    const secondEval = evaluateAlertRules({
      rules,
      existingEvents: firstEval.events,
      requests: errorRequests,
      providers: [],
      incidentActive: true,
      source: 'demo',
    });
    assert.equal(secondEval.newlyTriggered.length, 0);
    assert.equal(
      secondEval.events.filter((e) => e.status === 'firing').length,
      firingBefore
    );

    // Recovery should resolve firing alerts
    const healthyRequests = Array.from({ length: 10 }, (_, idx) =>
      makeMockRequest({ id: `req_ok_${idx}`, status: 'success', latencyMs: 320 })
    );
    const recoveredEval = evaluateAlertRules({
      rules,
      existingEvents: secondEval.events,
      requests: healthyRequests,
      providers: [],
      incidentActive: false,
      source: 'demo',
    });
    assert.equal(
      recoveredEval.events.filter((e) => e.status === 'firing').length,
      0
    );
    assert.ok(recoveredEval.newlyResolved.length >= 2);
  });
});

describe('Prometheus Metrics & 8-Span OpenTelemetry Trace Tree', () => {
  it('exports low-cardinality Prometheus metrics without request_id or trace_id labels', async () => {
    const req = makeMockRequest({
      retryCount: 1,
      status: 'error',
      httpStatus: 429,
      errorType: 'rate_limit',
    });
    recordRequestMetrics(req);
    recordRequestMetrics(
      makeMockRequest({
        model: 'gpt-4o-mini-canary',
        httpStatus: 200,
        status: 'success',
        guardrail: {
          status: 'flagged',
          finishReason: 'stop',
          flags: ['json_schema_invalid'],
          checksRun: 4,
          checksPassed: 3,
        },
      })
    );
    recordTrack4Signals({
      ragCollection: 'support_kb',
      ragTopScore: 0.32,
      ragEmpty: true,
      mcpToolName: 'order_lookup',
      mcpStatus: 'error',
      mcpRetries: 2,
      mcpRetryReason: 'timeout',
    });
    setBudgetUtilizationMetric(0.42);
    const output = await renderPrometheusMetrics();

    assert.ok(output.includes('llm_requests_total'));
    assert.ok(output.includes('llm_request_retries_total'));
    assert.ok(output.includes('llm_rate_limits_total'));
    assert.ok(output.includes('llm_budget_utilization_ratio'));
    assert.ok(output.includes('llm_estimated_cost_inr_total'));
    assert.ok(output.includes('llm_silent_failures_total'));
    assert.ok(output.includes('llm_prompt_schema_valid_total'));
    assert.ok(output.includes('rag_retrieval_score'));
    assert.ok(output.includes('rag_empty_retrievals_total'));
    assert.ok(output.includes('mcp_tool_retries_total'));
    assert.ok(!output.includes('request_id='));
    assert.ok(!output.includes('trace_id='));
  });

  it('emits an 8-span OpenTelemetry trace tree with linked parentSpanId', () => {
    const req = makeMockRequest();
    const traceRecord = emitLLMTrace(req);

    assert.equal(traceRecord.spanCount, 8);
    assert.equal(traceRecord.spans.length, 8);
    assert.equal(traceRecord.spans[0].name, 'Incoming Request');
    assert.equal(traceRecord.spans[0].parentSpanId, null);

    const rootSpanId = traceRecord.spans[0].spanId;
    const expectedChildren = [
      'Authentication and Validation',
      'Prompt Processing',
      'Provider Selection',
      'LLM Provider Request',
      'Response Processing',
      'Guardrail Evaluation',
      'Final Response',
    ];
    for (let i = 1; i < traceRecord.spans.length; i++) {
      assert.equal(traceRecord.spans[i].name, expectedChildren[i - 1]);
      assert.equal(traceRecord.spans[i].parentSpanId, rootSpanId);
    }
    assert.equal(
      traceRecord.spans[0].attributes['traceparent'],
      `00-${traceRecord.traceId}-${rootSpanId}-01`
    );
    assert.equal(traceRecord.spans[0].attributes['gen_ai.prompt.version'], 'v1');
    assert.equal(traceRecord.spans[0].attributes['llm.silent_failure'], 'false');
  });
});
