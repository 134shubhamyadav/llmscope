import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';
import type { Environment, ProviderId, TelemetrySource } from '../../src/types/telemetry.ts';

/**
 * Prometheus Metrics Instrumentation for LLMScope.
 *
 * Cardinality discipline:
 * Labels are strictly bounded (provider, model, status, environment, mode, error_type, currency).
 * High-cardinality identifiers (request_id, trace_id, user_id) are NEVER placed in Prometheus labels;
 * they belong in distributed traces and structured Loki logs.
 */

export const metricsRegistry = new Registry();

metricsRegistry.setDefaultLabels({
  service: process.env.OTEL_SERVICE_NAME || 'llmscope-backend',
});

collectDefaultMetrics({
  register: metricsRegistry,
  prefix: 'llmscope_node_',
});

export const llmRequestsTotal = new Counter({
  name: 'llm_requests_total',
  help: 'Total number of LLM inference requests processed by LLMScope',
  labelNames: ['provider', 'model', 'status', 'environment', 'mode'] as const,
  registers: [metricsRegistry],
});

export const llmRequestDurationSeconds = new Histogram({
  name: 'llm_request_duration_seconds',
  help: 'Histogram of LLM request end-to-end latency in seconds',
  labelNames: ['provider', 'model', 'environment', 'mode'] as const,
  buckets: [0.1, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 5.0, 8.0, 12.0],
  registers: [metricsRegistry],
});

export const llmInputTokensTotal = new Counter({
  name: 'llm_input_tokens_total',
  help: 'Cumulative input tokens sent to LLM providers',
  labelNames: ['provider', 'model', 'environment', 'mode'] as const,
  registers: [metricsRegistry],
});

export const llmOutputTokensTotal = new Counter({
  name: 'llm_output_tokens_total',
  help: 'Cumulative output tokens received from LLM providers',
  labelNames: ['provider', 'model', 'environment', 'mode'] as const,
  registers: [metricsRegistry],
});

export const llmEstimatedCostTotal = new Counter({
  name: 'llm_estimated_cost_total',
  help: 'Cumulative estimated inference cost across LLM models (illustrative unless verified)',
  labelNames: ['provider', 'model', 'currency', 'environment', 'mode'] as const,
  registers: [metricsRegistry],
});

export const llmRequestErrorsTotal = new Counter({
  name: 'llm_request_errors_total',
  help: 'Total failed LLM requests categorized by low-cardinality error_type',
  labelNames: ['provider', 'model', 'error_type', 'environment', 'mode'] as const,
  registers: [metricsRegistry],
});

export const llmTimeToFirstTokenSeconds = new Histogram({
  name: 'llm_time_to_first_token_seconds',
  help: 'Time to first token (TTFT) for streaming LLM responses in seconds',
  labelNames: ['provider', 'model', 'environment', 'mode'] as const,
  buckets: [0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1.0, 1.5, 2.5, 5.0],
  registers: [metricsRegistry],
});

export const llmOutputTokensPerSecond = new Histogram({
  name: 'llm_output_tokens_per_second',
  help: 'Token generation throughput (output tokens per second) per model',
  labelNames: ['provider', 'model', 'environment', 'mode'] as const,
  buckets: [10, 25, 40, 60, 80, 100, 140, 200],
  registers: [metricsRegistry],
});

export const llmGuardrailTriggersTotal = new Counter({
  name: 'llm_guardrail_triggers_total',
  help: 'Total AI guardrail checks evaluated by outcome and flag category',
  labelNames: ['provider', 'model', 'check_type', 'outcome', 'environment', 'mode'] as const,
  registers: [metricsRegistry],
});

export const llmWastedTokensTotal = new Counter({
  name: 'llm_wasted_tokens_total',
  help: 'Input tokens consumed on failed or timed-out LLM requests',
  labelNames: ['provider', 'model', 'environment', 'mode'] as const,
  registers: [metricsRegistry],
});

export const llmFailoverEventsTotal = new Counter({
  name: 'llm_failover_events_total',
  help: 'Total automatic circuit-breaker failover reroutes between LLM providers',
  labelNames: ['from_provider', 'to_provider', 'to_model', 'environment', 'mode'] as const,
  registers: [metricsRegistry],
});

export const llmPromptVersionOutcomesTotal = new Counter({
  name: 'llm_prompt_version_outcomes_total',
  help: 'HTTP 200 semantic/schema validation outcomes per prompt version (detects silent drift)',
  labelNames: ['prompt_version', 'outcome', 'environment'] as const,
  registers: [metricsRegistry],
});

export const llmPromptSchemaValidityRatio = new Gauge({
  name: 'llm_prompt_schema_validity_ratio',
  help: 'Current JSON schema validity ratio (0-1) per prompt version',
  labelNames: ['prompt_version'] as const,
  registers: [metricsRegistry],
});

export const llmCostPerValidResponseInr = new Gauge({
  name: 'llm_cost_per_valid_response_inr',
  help: 'Estimated cost in INR per valid schema-compliant response by prompt version',
  labelNames: ['prompt_version'] as const,
  registers: [metricsRegistry],
});

export const llmFinopsPolicyActionsTotal = new Counter({
  name: 'llm_finops_policy_actions_total',
  help: 'Automatic FinOps kill-switch and model downgrade actions triggered by budget or runaway loops',
  labelNames: ['action', 'from_model', 'to_model', 'reason'] as const,
  registers: [metricsRegistry],
});

export const llmFinopsHourlyBurnInr = new Gauge({
  name: 'llm_finops_hourly_burn_inr',
  help: 'Current estimated hourly LLM spend burn rate in INR',
  registers: [metricsRegistry],
});

export const llmFinopsBudgetCapInr = new Gauge({
  name: 'llm_finops_budget_cap_inr',
  help: 'Configured hourly FinOps budget cap in INR before automatic downgrade',
  registers: [metricsRegistry],
});

export const llmFinopsPreventedSpendInrTotal = new Counter({
  name: 'llm_finops_prevented_spend_inr_total',
  help: 'Cumulative estimated INR saved by automatic FinOps model downgrades and local Ollama rerouting',
  registers: [metricsRegistry],
});

export const pipelineCounters = {
  prometheusObservations: 0,
  otelSpansEmitted: 0,
  guardrailsEvaluated: 0,
  guardrailsFlagged: 0,
  logsRedacted: 0,
  failoverReroutes: 0,
};

export interface RecordMetricInput {
  provider: ProviderId;
  model: string;
  status: 'success' | 'error';
  environment: Environment;
  mode: TelemetrySource;
  latencyMs: number;
  ttftMs?: number;
  tokensPerSec?: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  estimatedCostInr: number;
  errorType?: string | null;
  guardrailStatus?: 'pass' | 'flagged';
  guardrailFlags?: string[];
  failoverFrom?: ProviderId | null;
}

export function recordRequestMetrics(input: RecordMetricInput): void {
  const baseLabels = {
    provider: input.provider,
    model: input.model,
    environment: input.environment,
    mode: input.mode,
  };

  llmRequestsTotal.inc({ ...baseLabels, status: input.status }, 1);
  llmRequestDurationSeconds.observe(baseLabels, Math.max(0.001, input.latencyMs / 1000));
  pipelineCounters.prometheusObservations += 2;

  if (typeof input.ttftMs === 'number' && input.ttftMs > 0) {
    llmTimeToFirstTokenSeconds.observe(baseLabels, input.ttftMs / 1000);
    pipelineCounters.prometheusObservations += 1;
  }

  if (typeof input.tokensPerSec === 'number' && input.tokensPerSec > 0 && input.status === 'success') {
    llmOutputTokensPerSecond.observe(baseLabels, input.tokensPerSec);
    pipelineCounters.prometheusObservations += 1;
  }

  if (input.inputTokens > 0) {
    llmInputTokensTotal.inc(baseLabels, input.inputTokens);
  }
  if (input.outputTokens > 0) {
    llmOutputTokensTotal.inc(baseLabels, input.outputTokens);
  }
  if (input.estimatedCostUsd > 0) {
    llmEstimatedCostTotal.inc({ ...baseLabels, currency: 'USD' }, input.estimatedCostUsd);
  }
  if (input.estimatedCostInr > 0) {
    llmEstimatedCostTotal.inc({ ...baseLabels, currency: 'INR' }, input.estimatedCostInr);
  }
  if (input.status === 'error') {
    llmRequestErrorsTotal.inc(
      { ...baseLabels, error_type: input.errorType || 'unknown_error' },
      1
    );
    if (input.inputTokens > 0) {
      llmWastedTokensTotal.inc(baseLabels, input.inputTokens);
    }
  }

  if (input.guardrailStatus) {
    pipelineCounters.guardrailsEvaluated += 1;
    if (input.guardrailStatus === 'flagged') {
      pipelineCounters.guardrailsFlagged += 1;
      for (const flag of input.guardrailFlags || ['flagged']) {
        llmGuardrailTriggersTotal.inc(
          { ...baseLabels, check_type: flag, outcome: 'flagged' },
          1
        );
      }
    } else {
      llmGuardrailTriggersTotal.inc(
        { ...baseLabels, check_type: 'all_checks', outcome: 'pass' },
        1
      );
    }
  }

  if (input.failoverFrom) {
    pipelineCounters.failoverReroutes += 1;
    llmFailoverEventsTotal.inc(
      {
        from_provider: input.failoverFrom,
        to_provider: input.provider,
        to_model: input.model,
        environment: input.environment,
        mode: input.mode,
      },
      1
    );
  }
}

export function recordCanaryMetrics(params: {
  stableValidity: number;
  canaryValidity: number;
  stableCpvrInr: number;
  canaryCpvrInr: number;
  promptVersion?: 'v1.2-stable' | 'v1.3-canary';
  outcome?: 'valid' | 'schema_invalid' | 'verbosity_bloat' | 'refusal';
  environment?: Environment;
}): void {
  llmPromptSchemaValidityRatio.set({ prompt_version: 'v1.2-stable' }, params.stableValidity);
  llmPromptSchemaValidityRatio.set({ prompt_version: 'v1.3-canary' }, params.canaryValidity);
  llmCostPerValidResponseInr.set({ prompt_version: 'v1.2-stable' }, params.stableCpvrInr);
  llmCostPerValidResponseInr.set({ prompt_version: 'v1.3-canary' }, params.canaryCpvrInr);
  if (params.promptVersion && params.outcome) {
    llmPromptVersionOutcomesTotal.inc(
      {
        prompt_version: params.promptVersion,
        outcome: params.outcome,
        environment: params.environment || 'production',
      },
      1
    );
    pipelineCounters.prometheusObservations += 1;
  }
}

export function recordFinopsMetrics(params: {
  hourlyBurnInr: number;
  budgetCapInr: number;
  action?: string;
  fromModel?: string;
  toModel?: string;
  reason?: string;
  savedInr?: number;
}): void {
  llmFinopsHourlyBurnInr.set(params.hourlyBurnInr);
  llmFinopsBudgetCapInr.set(params.budgetCapInr);
  if (params.action && params.fromModel && params.toModel && params.reason) {
    llmFinopsPolicyActionsTotal.inc(
      {
        action: params.action,
        from_model: params.fromModel,
        to_model: params.toModel,
        reason: params.reason,
      },
      1
    );
    pipelineCounters.prometheusObservations += 1;
  }
  if (params.savedInr && params.savedInr > 0) {
    llmFinopsPreventedSpendInrTotal.inc(params.savedInr);
  }
}

export function resetCustomMetrics(): void {
  llmRequestsTotal.reset();
  llmRequestDurationSeconds.reset();
  llmInputTokensTotal.reset();
  llmOutputTokensTotal.reset();
  llmEstimatedCostTotal.reset();
  llmRequestErrorsTotal.reset();
  llmTimeToFirstTokenSeconds.reset();
  llmOutputTokensPerSecond.reset();
  llmGuardrailTriggersTotal.reset();
  llmWastedTokensTotal.reset();
  llmFailoverEventsTotal.reset();
  llmPromptVersionOutcomesTotal.reset();
  llmFinopsPolicyActionsTotal.reset();
  llmFinopsPreventedSpendInrTotal.reset();
  pipelineCounters.prometheusObservations = 0;
  pipelineCounters.otelSpansEmitted = 0;
  pipelineCounters.guardrailsEvaluated = 0;
  pipelineCounters.guardrailsFlagged = 0;
  pipelineCounters.logsRedacted = 0;
  pipelineCounters.failoverReroutes = 0;
}
