import type {
  AutomatedRcaReport,
  FinOpsKillSwitchState,
  LLMRequestRecord,
  LogEntry,
  OverviewResponse,
  PromptCanaryState,
  TraceRecord,
} from '../../src/types/telemetry.ts';
import { recordCanaryMetrics, recordFinopsMetrics } from '../observability/metrics.ts';

export function createInitialCanaryState(): PromptCanaryState {
  const now = Date.now();
  const history = Array.from({ length: 8 }).map((_, idx) => {
    const t = new Date(now - (7 - idx) * 6 * 60_000);
    return {
      timestamp: t.toISOString(),
      label: t.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }),
      http200Pct: 99.1 + ((idx % 3) * 0.1),
      schemaValidPct: 98.2 + ((idx % 2) * 0.3),
      cpvrInr: 0.032,
      avgOutputTokens: 210 + (idx % 4) * 6,
    };
  });

  recordCanaryMetrics({
    stableValidity: 0.984,
    canaryValidity: 0.984,
    stableCpvrInr: 0.032,
    canaryCpvrInr: 0.032,
  });

  return {
    activeProductionVersion: 'v1.2-stable',
    canarySplitPct: 0,
    silentDriftDetected: false,
    driftSeverity: 'none',
    driftReasons: [],
    lastActionAt: null,
    lastActionSummary: '100% traffic serving v1.2-stable (strict JSON schema + concise output).',
    versions: {
      stable: {
        version: 'v1.2-stable',
        label: 'v1.2-stable (Baseline)',
        trafficSharePct: 100,
        requests: 9420,
        http200Pct: 99.2,
        jsonSchemaValidPct: 98.4,
        avgOutputTokens: 215,
        refusalRatePct: 0.6,
        costPerValidResponseInr: 0.032,
        avgLatencyMs: 920,
        systemPromptSummary:
          'Return strict RFC-8259 JSON with keys {intent, summary, confidence}. Max 180 tokens.',
      },
      canary: {
        version: 'v1.3-canary',
        label: 'v1.3-canary (Expanded CoT)',
        trafficSharePct: 0,
        requests: 0,
        http200Pct: 99.4,
        jsonSchemaValidPct: 98.0,
        avgOutputTokens: 220,
        refusalRatePct: 0.7,
        costPerValidResponseInr: 0.033,
        avgLatencyMs: 950,
        systemPromptSummary:
          'Explain reasoning step-by-step before outputting JSON payload. Include markdown citations.',
      },
    },
    history,
  };
}

export function createInitialFinOpsState(): FinOpsKillSwitchState {
  recordFinopsMetrics({
    hourlyBurnInr: 17.2,
    budgetCapInr: 120,
  });

  return {
    hourlyBudgetCapInr: 120,
    currentHourlyBurnInr: 17.2,
    projectedDailyBurnInr: 412.8,
    budgetUtilizationPct: 14.3,
    autoDowngradeEnabled: true,
    runawayLoopActive: false,
    runawayAgentName: null,
    duplicatePromptStreak: 0,
    activeTier: 'nominal',
    activeRoutingLabel: 'Nominal · GPT-4o / Claude 3.5 / Local Llama',
    preventedSpendInr: 0,
    downgradedRequests: 0,
    recentEvents: [],
  };
}

export function generateDeterministicRca(params: {
  overview: OverviewResponse;
  requests: LLMRequestRecord[];
  traces: TraceRecord[];
  logs: LogEntry[];
  canary: PromptCanaryState;
  finops: FinOpsKillSwitchState;
}): AutomatedRcaReport {
  const { overview, requests, traces, logs, canary, finops } = params;
  const nowIso = new Date().toISOString();
  const rcaId = `rca_${Date.now().toString(36)}`;

  let incidentType: AutomatedRcaReport['incidentType'] = 'nominal_health';
  let severity: AutomatedRcaReport['severity'] = 'healthy';
  let title = 'Baseline AI Telemetry Health Audit (No Active Incident)';

  if (overview.incidentActive) {
    incidentType = 'provider_outage';
    severity = 'critical';
    title = 'RCA: Anthropic Upstream 504 Timeout & Tail Latency Degradation';
  } else if (finops.runawayLoopActive || finops.activeTier === 'tier2_local_zero_killswitch') {
    incidentType = 'runaway_agent_burn';
    severity = finops.activeTier === 'tier2_local_zero_killswitch' ? 'warning' : 'critical';
    title = `RCA: Runaway Agent Token Burn (${finops.runawayAgentName || 'autonomous-agent'})`;
  } else if (canary.silentDriftDetected) {
    incidentType = 'silent_prompt_drift';
    severity = 'critical';
    title = 'RCA: Silent HTTP-200 Schema & Verbosity Drift on Prompt v1.3-canary';
  }

  // Analyze spans across recent traces to find dominant bottleneck span deterministically
  const targetTraces =
    incidentType === 'provider_outage'
      ? traces.filter((t) => t.status === 'ERROR').slice(0, 15)
      : traces.slice(0, 25);
  const analysisPool = targetTraces.length > 0 ? targetTraces : traces.slice(0, 15);

  const spanTotals = new Map<string, { sum: number; count: number }>();
  let totalTraceDur = 0;
  let gatewayOverheadSum = 0;

  for (const t of analysisPool) {
    totalTraceDur += Math.max(1, t.totalDurationMs);
    for (const s of t.spans) {
      if (s.name === 'User Request' || s.name === 'Final Response') continue;
      const cur = spanTotals.get(s.name) || { sum: 0, count: 0 };
      cur.sum += s.durationMs;
      cur.count += 1;
      spanTotals.set(s.name, cur);
      if (s.name === 'Application Processing' || s.name === 'Response Processing') {
        gatewayOverheadSum += s.durationMs;
      }
    }
  }

  let bottleneckName = 'LLM Provider Request';
  let bottleneckAvg = 1040;
  let bottleneckShare = 84.2;

  if (spanTotals.size > 0 && totalTraceDur > 0) {
    let bestSum = -1;
    for (const [name, agg] of spanTotals.entries()) {
      if (agg.sum > bestSum) {
        bestSum = agg.sum;
        bottleneckName = name;
        bottleneckAvg = Math.round(agg.sum / Math.max(1, agg.count));
        bottleneckShare = Math.min(98.5, Math.round((agg.sum / totalTraceDur) * 1000) / 10);
      }
    }
  }

  const gatewayOverheadPct =
    totalTraceDur > 0
      ? Math.min(25, Math.round((gatewayOverheadSum / totalTraceDur) * 1000) / 10)
      : 4.8;

  const affectedProvider =
    incidentType === 'provider_outage'
      ? 'anthropic'
      : incidentType === 'runaway_agent_burn'
        ? 'openai'
        : incidentType === 'silent_prompt_drift'
          ? 'openai'
          : 'multi-provider';
  const affectedModel =
    incidentType === 'provider_outage'
      ? 'claude-3-5-sonnet'
      : incidentType === 'runaway_agent_burn'
        ? 'gpt-4o'
        : incidentType === 'silent_prompt_drift'
          ? 'gpt-4o (v1.3-canary)'
          : 'all active models';

  const latestBucket = overview.timeSeries[overview.timeSeries.length - 1];
  const p95LatencyMs = latestBucket?.p95Ms || Math.round(overview.kpis.avgLatencySec * 1450);

  const correlatedTraces = analysisPool.slice(0, 4).map((t) => ({
    traceId: t.traceId,
    requestId: t.requestId,
    model: t.model,
    status: t.status,
    durationMs: t.totalDurationMs,
    reason:
      t.status === 'ERROR'
        ? 'Upstream 504 timeout inside LLM Provider Request span'
        : t.failoverFrom
          ? `Circuit breaker rerouted from ${t.failoverFrom}`
          : 'Captured nominal/canary span waterfall',
  }));

  const correlatedLogs = logs
    .filter((l) =>
      incidentType === 'nominal_health'
        ? true
        : l.level === 'ERROR' || l.level === 'WARN'
    )
    .slice(0, 5)
    .map((l) => ({
      timestamp: l.timestamp,
      level: l.level,
      service: l.service,
      message: l.message,
    }));

  let executiveSummary = '';
  let remediationSteps: string[] = [];
  let promqlQueries: Array<{ title: string; query: string }> = [];

  if (incidentType === 'provider_outage') {
    executiveSummary = `OpenTelemetry span analysis isolated ${bottleneckShare}% of total request latency to "${bottleneckName}" on Anthropic (claude-3-5-sonnet), while LLMScope gateway overhead remained ${gatewayOverheadPct}%. Upstream HTTP 504 timeouts drove error rate to ${overview.kpis.errorRatePct}% and wasted ${overview.aiSlis.wastedTokens.toLocaleString()} input tokens (est. ₹${overview.aiSlis.wastedCostInr.toFixed(2)}).`;
    remediationSteps = [
      'Engage Circuit Breaker Auto-Failover to local Ollama (llama-3.1, ₹0) or OpenAI gpt-4o-mini to eliminate 504 user impact.',
      'Enforce strict upstream timeout budget (3.5s) with bounded jittered retries to cap wasted input tokens.',
      'Verify upstream recovery in Grafana Tempo before closing the circuit breaker.',
    ];
    promqlQueries = [
      {
        title: 'Anthropic p95 Latency Spike (seconds)',
        query:
          'histogram_quantile(0.95, sum by (le, model) (rate(llm_request_duration_seconds_bucket{provider="anthropic"}[5m])))',
      },
      {
        title: 'Failed-Call Wasted Input Tokens (1h)',
        query: 'sum by (provider, model) (increase(llm_wasted_tokens_total[1h]))',
      },
    ];
  } else if (incidentType === 'silent_prompt_drift') {
    executiveSummary = `Traditional HTTP monitoring remained green (${canary.versions.canary.http200Pct}% HTTP 200 OK), but LLMScope semantic telemetry caught severe silent degradation after rolling out v1.3-canary: JSON schema validity dropped from ${canary.versions.stable.jsonSchemaValidPct}% to ${canary.versions.canary.jsonSchemaValidPct}%, output verbosity jumped ${Math.round(((canary.versions.canary.avgOutputTokens - canary.versions.stable.avgOutputTokens) / Math.max(1, canary.versions.stable.avgOutputTokens)) * 100)}%, and Cost per Valid Response spiked from ₹${canary.versions.stable.costPerValidResponseInr.toFixed(3)} to ₹${canary.versions.canary.costPerValidResponseInr.toFixed(3)}.`;
    remediationSteps = [
      'Execute 1-Click Rollback from v1.3-canary back to v1.2-stable immediately.',
      'Add a deterministic JSON schema & max_tokens gate to CI before promoting prompt changes.',
      'Keep alerting on llm_prompt_schema_validity_ratio < 0.90 rather than HTTP status alone.',
    ];
    promqlQueries = [
      {
        title: 'Prompt JSON Schema Validity Ratio by Version',
        query: 'llm_prompt_schema_validity_ratio',
      },
      {
        title: 'Cost per Valid Response (INR) Drift',
        query: 'llm_cost_per_valid_response_inr',
      },
    ];
  } else if (incidentType === 'runaway_agent_burn') {
    executiveSummary = `FinOps loop detector identified runaway retry behavior from "${finops.runawayAgentName || 'agent-checkout-reconciler'}" (${finops.duplicatePromptStreak} consecutive duplicate high-context prompts), pushing hourly burn rate to ₹${finops.currentHourlyBurnInr.toFixed(2)}/hr against the ₹${finops.hourlyBudgetCapInr}/hr cap (${finops.budgetUtilizationPct.toFixed(1)}%). Automated policy tier "${finops.activeRoutingLabel}" prevented an estimated ₹${finops.preventedSpendInr.toFixed(2)} in unnecessary spend.`;
    remediationSteps = [
      'Keep FinOps Kill-Switch engaged (downgraded to local ₹0 Llama 3.1) until agent loop bug is patched.',
      'Add prompt-hash deduplication and max-iterations=5 guard inside the agent orchestrator.',
      'Review llm_finops_policy_actions_total in Grafana to audit budget-triggered downgrades.',
    ];
    promqlQueries = [
      {
        title: 'Current Hourly Spend Burn vs Budget Cap (INR)',
        query: 'llm_finops_hourly_burn_inr / clamp_min(llm_finops_budget_cap_inr, 1)',
      },
      {
        title: 'Automatic FinOps Kill-Switch Actions & Savings',
        query: 'sum by (action, to_model) (increase(llm_finops_policy_actions_total[1h]))',
      },
    ];
  } else {
    executiveSummary = `All monitored AI providers are operating within SLA. OpenTelemetry span breakdown shows "${bottleneckName}" accounts for ${bottleneckShare}% of latency (avg ${bottleneckAvg}ms), with LLMScope proxy overhead at ${gatewayOverheadPct}%. Prompt v1.2-stable schema validity is ${canary.versions.stable.jsonSchemaValidPct}% and FinOps hourly burn is ₹${finops.currentHourlyBurnInr.toFixed(2)}/hr (${finops.budgetUtilizationPct.toFixed(1)}% of budget cap).`;
    remediationSteps = [
      'Continue monitoring TTFT p95 and guardrail pass rate in Grafana Overview.',
      'Test resilience proactively using Simulate Outage, Prompt Canary Drift, or Runaway Agent Loop.',
    ];
    promqlQueries = [
      {
        title: 'End-to-End Request Rate by Provider',
        query: 'sum by (provider, status) (rate(llm_requests_total[5m]))',
      },
      {
        title: 'Streaming Time-to-First-Token (TTFT) p95',
        query:
          'histogram_quantile(0.95, sum by (le, model) (rate(llm_time_to_first_token_seconds_bucket[5m])))',
      },
    ];
  }

  const schemaValidityPct =
    canary.canarySplitPct > 0
      ? canary.versions.canary.jsonSchemaValidPct
      : canary.versions.stable.jsonSchemaValidPct;

  const preventedSpendInr =
    Math.round(
      ((overview.failoverState?.estimatedSavingsInr || 0) + finops.preventedSpendInr) * 100
    ) / 100;

  const affectedRequestsCount =
    incidentType === 'provider_outage'
      ? requests.filter((r) => r.status === 'error').length
      : incidentType === 'runaway_agent_burn'
        ? Math.max(finops.downgradedRequests, finops.duplicatePromptStreak)
        : incidentType === 'silent_prompt_drift'
          ? canary.versions.canary.requests
          : requests.length;

  const markdown = [
    `# ${title}`,
    `- **Report ID:** \`${rcaId}\``,
    `- **Generated At:** ${nowIso}`,
    `- **Severity:** ${severity.toUpperCase()}`,
    `- **Engine:** LLMScope Deterministic Trace-to-Postmortem (₹0 / No Paid LLM Required)`,
    ``,
    `## Executive Summary`,
    executiveSummary,
    ``,
    `## OpenTelemetry Root-Cause Span Breakdown`,
    `- **Dominant Bottleneck Span:** \`${bottleneckName}\` (${bottleneckShare}% of trace duration, avg ${bottleneckAvg}ms)`,
    `- **Gateway / Proxy Overhead:** ${gatewayOverheadPct}%`,
    `- **Primary Scope:** \`${affectedProvider}\` / \`${affectedModel}\``,
    ``,
    `## Quantified Reliability & FinOps Impact`,
    `| Metric | Observed Value |`,
    `| --- | --- |`,
    `| Error Rate | ${overview.kpis.errorRatePct.toFixed(2)}% |`,
    `| p95 Latency | ${p95LatencyMs} ms |`,
    `| JSON Schema Validity | ${schemaValidityPct.toFixed(1)}% |`,
    `| Failed-Call Wasted Tokens | ${overview.aiSlis.wastedTokens.toLocaleString()} |`,
    `| Estimated Waste | ₹${overview.aiSlis.wastedCostInr.toFixed(2)} |`,
    `| Prevented Spend (Failover + FinOps) | ₹${preventedSpendInr.toFixed(2)} |`,
    ``,
    `## Correlated OpenTelemetry Traces`,
    ...correlatedTraces.map(
      (t) => `- \`${t.traceId}\` (${t.model}, ${t.status}, ${t.durationMs}ms) — ${t.reason}`
    ),
    ``,
    `## Verification PromQL Queries (Grafana)`,
    ...promqlQueries.flatMap((q) => [`### ${q.title}`, '```promql', q.query, '```']),
    ``,
    `## Recommended Remediation`,
    ...remediationSteps.map((s, i) => `${i + 1}. ${s}`),
  ].join('\n');

  return {
    id: rcaId,
    generatedAt: nowIso,
    title,
    severity,
    incidentType,
    executiveSummary,
    rootCauseSpan: {
      spanName: bottleneckName,
      shareOfDurationPct: bottleneckShare,
      avgDurationMs: bottleneckAvg,
      gatewayOverheadPct,
      affectedProvider,
      affectedModel,
    },
    impactMetrics: {
      errorRatePct: overview.kpis.errorRatePct,
      p95LatencyMs,
      wastedTokens: overview.aiSlis.wastedTokens,
      wastedCostInr: overview.aiSlis.wastedCostInr,
      preventedSpendInr,
      schemaValidityPct,
      affectedRequestsCount,
    },
    correlatedTraces,
    correlatedLogs,
    promqlQueries,
    remediationSteps,
    markdown,
  };
}
