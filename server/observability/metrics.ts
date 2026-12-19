import client from 'prom-client';
import type { LLMRequestRecord, ProviderId } from '../../src/types/telemetry.js';

/**
 * Prometheus Metrics Registry for LLMScope
 * Strictly enforces LOW-CARDINALITY labels only:
 * (provider, model, environment, status, error_type, reason, check_type, from_provider, to_provider).
 * Never attaches request_id, trace_id, user_id, prompt text, or API keys as labels.
 */
export const metricsRegistry = new client.Registry();

metricsRegistry.setDefaultLabels({
  service: 'llmscope-backend',
});

client.collectDefaultMetrics({
  register: metricsRegistry,
  prefix: 'llmscope_nodejs_',
});

export const llmRequestsTotal = new client.Counter({
  name: 'llm_requests_total',
  help: 'Total number of LLM inference requests processed by LLMScope',
  labelNames: ['provider', 'model', 'environment', 'status'] as const,
  registers: [metricsRegistry],
});

export const llmRequestDurationSeconds = new client.Histogram({
  name: 'llm_request_duration_seconds',
  help: 'End-to-end latency of LLM inference requests in seconds',
  labelNames: ['provider', 'model', 'environment'] as const,
  buckets: [0.1, 0.25, 0.5, 0.75, 1.0, 1.5, 2.5, 4.0, 6.0, 10.0, 20.0],
  registers: [metricsRegistry],
});

export const llmTokensTotal = new client.Counter({
  name: 'llm_tokens_total',
  help: 'Total input and output tokens consumed by LLM models',
  labelNames: ['provider', 'model', 'type'] as const,
  registers: [metricsRegistry],
});

export const llmEstimatedCostUsdTotal = new client.Counter({
  name: 'llm_estimated_cost_usd_total',
  help: 'Cumulative estimated LLM inference cost in USD (based on configurable pricing)',
  labelNames: ['provider', 'model'] as const,
  registers: [metricsRegistry],
});

export const llmErrorsTotal = new client.Counter({
  name: 'llm_errors_total',
  help: 'Total failed LLM API requests by normalized error classification',
  labelNames: ['provider', 'model', 'error_type'] as const,
  registers: [metricsRegistry],
});

export const llmRequestRetriesTotal = new client.Counter({
  name: 'llm_request_retries_total',
  help: 'Total automatic retry attempts executed for transient upstream provider errors',
  labelNames: ['provider', 'model', 'reason'] as const,
  registers: [metricsRegistry],
});

export const llmRateLimitsTotal = new client.Counter({
  name: 'llm_rate_limits_total',
  help: 'Total HTTP 429 rate-limit responses observed from upstream providers',
  labelNames: ['provider', 'model'] as const,
  registers: [metricsRegistry],
});

export const llmTimeoutsTotal = new client.Counter({
  name: 'llm_timeouts_total',
  help: 'Total upstream provider timeout errors (HTTP 408/504 or AbortTimeout)',
  labelNames: ['provider', 'model'] as const,
  registers: [metricsRegistry],
});

export const llmActiveAlertsGauge = new client.Gauge({
  name: 'llm_active_alerts',
  help: 'Number of currently firing LLMScope alert rules',
  registers: [metricsRegistry],
});

export const llmProviderHealthGauge = new client.Gauge({
  name: 'llm_provider_health',
  help: 'Provider health indicator (1 = connected/demo, 0.5 = degraded, 0 = error/unreachable/unconfigured)',
  labelNames: ['provider'] as const,
  registers: [metricsRegistry],
});

export const llmTtftSeconds = new client.Histogram({
  name: 'llm_time_to_first_token_seconds',
  help: 'Time to First Token (TTFT) for LLM streaming & gateway inference in seconds',
  labelNames: ['provider', 'model'] as const,
  buckets: [0.05, 0.1, 0.25, 0.5, 0.8, 1.2, 2.0, 4.0, 8.0],
  registers: [metricsRegistry],
});

export const llmTokensPerSecondHistogram = new client.Histogram({
  name: 'llm_tokens_per_second',
  help: 'Observed output token generation speed (tokens/sec)',
  labelNames: ['provider', 'model'] as const,
  buckets: [10, 25, 45, 70, 100, 150, 250, 400],
  registers: [metricsRegistry],
});

export const llmGuardrailViolationsTotal = new client.Counter({
  name: 'llm_guardrail_violations_total',
  help: 'Total LLM safety, PII, hallucination, or prompt-injection guardrail violations caught',
  labelNames: ['provider', 'model', 'check_type'] as const,
  registers: [metricsRegistry],
});

export const llmFailoverReroutesTotal = new client.Counter({
  name: 'llm_failover_reroutes_total',
  help: 'Total requests automatically rerouted by the LLMScope circuit-breaker failover policy',
  labelNames: ['from_provider', 'to_provider'] as const,
  registers: [metricsRegistry],
});

export const llmWastedTokensTotal = new client.Counter({
  name: 'llm_wasted_tokens_total',
  help: 'Total tokens consumed by failed, timed-out, or guardrail-rejected requests',
  labelNames: ['provider', 'model'] as const,
  registers: [metricsRegistry],
});

export const llmBudgetUtilizationRatio = new client.Gauge({
  name: 'llm_budget_utilization_ratio',
  help: 'Current hourly FinOps budget utilization ratio (0.0 to 2.0+)',
  registers: [metricsRegistry],
});

/**
 * Track 4 Bounded-Cardinality Metrics:
 * Only allowed labels: provider, model, prompt_version (v1|v2), reason, status, collection, tool_name.
 * NEVER attach user_id, session_id, prompt, trace_id, or request_id as metric labels.
 */
export const llmEstimatedCostInrTotal = new client.Counter({
  name: 'llm_estimated_cost_inr_total',
  help: 'Cumulative estimated LLM inference cost in INR (paired with USD for FinOps tracking)',
  labelNames: ['provider', 'model', 'prompt_version'] as const,
  registers: [metricsRegistry],
});

export const llmSilentFailuresTotal = new client.Counter({
  name: 'llm_silent_failures_total',
  help: 'Total HTTP 200 responses failing semantic, JSON schema, or guardrail quality checks',
  labelNames: ['provider', 'model', 'prompt_version', 'reason'] as const,
  registers: [metricsRegistry],
});

export const llmPromptSchemaValidTotal = new client.Counter({
  name: 'llm_prompt_schema_valid_total',
  help: 'Count of responses evaluated for schema validity grouped by prompt_version (v1 vs v2)',
  labelNames: ['prompt_version', 'status'] as const,
  registers: [metricsRegistry],
});

export const ragRetrievalScore = new client.Histogram({
  name: 'rag_retrieval_score',
  help: 'Top-k similarity score distribution for RAG retrieval spans',
  labelNames: ['collection'] as const,
  buckets: [0.1, 0.25, 0.4, 0.5, 0.65, 0.8, 0.9, 1.0],
  registers: [metricsRegistry],
});

export const ragEmptyRetrievalsTotal = new client.Counter({
  name: 'rag_empty_retrievals_total',
  help: 'Total RAG queries returning zero usable context documents',
  labelNames: ['collection'] as const,
  registers: [metricsRegistry],
});

export const mcpToolCallsTotal = new client.Counter({
  name: 'mcp_tool_calls_total',
  help: 'Total outbound MCP HTTP tool calls executed by AI agents',
  labelNames: ['tool_name', 'status'] as const,
  registers: [metricsRegistry],
});

export const mcpToolRetriesTotal = new client.Counter({
  name: 'mcp_tool_retries_total',
  help: 'Total outbound MCP HTTP tool call retry attempts',
  labelNames: ['tool_name', 'reason'] as const,
  registers: [metricsRegistry],
});

export interface Track4TelemetryInput {
  promptVersion?: 'v1' | 'v2';
  ragCollection?: string;
  ragTopScore?: number;
  ragEmpty?: boolean;
  mcpToolName?: string;
  mcpStatus?: 'ok' | 'error';
  mcpRetries?: number;
  mcpRetryReason?: string;
}

export function recordRequestMetrics(req: LLMRequestRecord): void {
  llmRequestsTotal.inc({
    provider: req.provider,
    model: req.model,
    environment: req.environment,
    status: req.status,
  });

  llmRequestDurationSeconds.observe(
    {
      provider: req.provider,
      model: req.model,
      environment: req.environment,
    },
    req.latencyMs / 1000
  );

  if (req.timing.providerTtftMs > 0) {
    llmTtftSeconds.observe(
      { provider: req.provider, model: req.model },
      req.timing.providerTtftMs / 1000
    );
  }

  if (req.tokensPerSec > 0) {
    llmTokensPerSecondHistogram.observe(
      { provider: req.provider, model: req.model },
      req.tokensPerSec
    );
  }

  if (req.inputTokens > 0) {
    llmTokensTotal.inc(
      { provider: req.provider, model: req.model, type: 'input' },
      req.inputTokens
    );
  }
  if (req.outputTokens > 0) {
    llmTokensTotal.inc(
      { provider: req.provider, model: req.model, type: 'output' },
      req.outputTokens
    );
  }
  if (req.estimatedCostUsd > 0) {
    llmEstimatedCostUsdTotal.inc(
      { provider: req.provider, model: req.model },
      req.estimatedCostUsd
    );
  }
  if (req.retryCount > 0) {
    llmRequestRetriesTotal.inc(
      {
        provider: req.provider,
        model: req.model,
        reason: req.errorType || 'transient_retry',
      },
      req.retryCount
    );
  }
  if (req.status === 'error') {
    const errType = req.errorType || 'unknown_error';
    llmErrorsTotal.inc({
      provider: req.provider,
      model: req.model,
      error_type: errType,
    });
    if (errType === 'rate_limit' || req.httpStatus === 429) {
      llmRateLimitsTotal.inc({ provider: req.provider, model: req.model });
    }
    if (errType === 'provider_timeout' || req.httpStatus === 504 || req.httpStatus === 408) {
      llmTimeoutsTotal.inc({ provider: req.provider, model: req.model });
    }
    if (req.totalTokens > 0) {
      llmWastedTokensTotal.inc({ provider: req.provider, model: req.model }, req.totalTokens);
    }
  }
  if (req.guardrail.status === 'flagged') {
    for (const flag of req.guardrail.flags) {
      llmGuardrailViolationsTotal.inc({
        provider: req.provider,
        model: req.model,
        check_type: flag,
      });
    }
    if (req.status === 'success' && req.totalTokens > 0) {
      llmWastedTokensTotal.inc({ provider: req.provider, model: req.model }, req.totalTokens);
    }
  }
  if (req.failoverFrom) {
    llmFailoverReroutesTotal.inc({
      from_provider: req.failoverFrom,
      to_provider: req.provider,
    });
  }

  // Track 4: emit INR cost + v1/v2 schema validity + silent HTTP 200 failures
  const promptVersion: 'v1' | 'v2' = req.model.includes('canary') ? 'v2' : 'v1';
  if (req.estimatedCostInr > 0) {
    llmEstimatedCostInrTotal.inc(
      { provider: req.provider, model: req.model, prompt_version: promptVersion },
      req.estimatedCostInr
    );
  }
  if (req.httpStatus === 200) {
    const isSilentFailure =
      req.guardrail.status === 'flagged' ||
      req.errorType === 'malformed_response';
    llmPromptSchemaValidTotal.inc({
      prompt_version: promptVersion,
      status: isSilentFailure ? 'invalid' : 'valid',
    });
    if (isSilentFailure) {
      llmSilentFailuresTotal.inc({
        provider: req.provider,
        model: req.model,
        prompt_version: promptVersion,
        reason: req.guardrail.flags[0] || req.errorType || 'semantic_failure',
      });
    }
  }
}

export function recordTrack4Signals(input: Track4TelemetryInput): void {
  if (typeof input.ragTopScore === 'number') {
    const collection = input.ragCollection || 'support_kb';
    ragRetrievalScore.observe({ collection }, Math.max(0, Math.min(1, input.ragTopScore)));
    if (input.ragEmpty) {
      ragEmptyRetrievalsTotal.inc({ collection });
    }
  }
  if (input.mcpToolName) {
    mcpToolCallsTotal.inc({
      tool_name: input.mcpToolName,
      status: input.mcpStatus || 'ok',
    });
    if (input.mcpRetries && input.mcpRetries > 0) {
      mcpToolRetriesTotal.inc(
        {
          tool_name: input.mcpToolName,
          reason: input.mcpRetryReason || 'transient_error',
        },
        input.mcpRetries
      );
    }
  }
}

export function setProviderHealthMetric(provider: ProviderId, value: number): void {
  llmProviderHealthGauge.set({ provider }, value);
}

export function setBudgetUtilizationMetric(ratio: number): void {
  llmBudgetUtilizationRatio.set(Math.max(0, Math.round(ratio * 1000) / 1000));
}

export async function renderPrometheusMetrics(): Promise<string> {
  return metricsRegistry.metrics();
}
